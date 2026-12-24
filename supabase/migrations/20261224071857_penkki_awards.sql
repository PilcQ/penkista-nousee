-- Penkistä Nousee: merkit kavereista, vahvistuksista ja kaverihaasteen voitosta, ja usean kaverin vahvistus samalle nostolle.
--
--   * merkistä tallennetaan vain nimi, montako kertaa se on saatu ja viimeisin päivä. Kiloja tai kaverin nimeä ei tallenneta
--   * merkki säilyy, vaikka kaveri myöhemmin poistuu tai nosto muuttuu
--   * saman noston voi vahvistaa usea kaveri. Muut näkevät vahvistajien määrän, eivät nimiä
--   * vanha sovellusversio toimii edelleen: asks_me on yhä tosi vain, kun kukaan ei ole vahvistanut nostoa

create table penkki.awards (
  user_id uuid not null references penkki.profiles (user_id) on delete cascade,
  badge text not null check (badge in ('friends1', 'friends5', 'friends10', 'confirmed', 'confirmer', 'challenge')),
  times integer not null default 1 check (times > 0),
  earned_on date not null default (now() at time zone 'Europe/Helsinki')::date,   -- viimeisin kerta
  primary key (user_id, badge)
);
alter table penkki.awards enable row level security;

-- Kaverin viimeisin vahvistus nostajalle. Se koskee nykyistä nostoa, jos kg on sama kuin profiles.lift.
create table penkki.confirmations (
  user_id uuid not null references penkki.profiles (user_id) on delete cascade,       -- nostaja
  confirmed_by uuid not null references penkki.profiles (user_id) on delete cascade,
  kg numeric not null,
  created_at timestamptz not null default now(),
  primary key (user_id, confirmed_by)
);
create index confirmations_confirmed_by_idx on penkki.confirmations (confirmed_by);
alter table penkki.confirmations enable row level security;

create function penkki.add_award(p_user uuid, p_badge text) returns void
language sql set search_path = ''
as $$
  insert into penkki.awards as a (user_id, badge) values (p_user, p_badge)
  on conflict (user_id, badge) do update set times = a.times + 1, earned_on = excluded.earned_on;
$$;

/* ---------- Tähän mennessä ansaitut ---------- */

insert into penkki.confirmations (user_id, confirmed_by, kg, created_at)
select p.user_id, p.confirmed_by, p.confirmed_lift, coalesce(p.confirmed_at, now())
from penkki.profiles p
where p.confirmed_lift is not null and p.confirmed_by is not null;

insert into penkki.awards (user_id, badge, earned_on)
select p.user_id, 'confirmed', (coalesce(p.confirmed_at, now()) at time zone 'Europe/Helsinki')::date
from penkki.profiles p
where p.confirmed_lift is not null;

insert into penkki.awards (user_id, badge, times, earned_on)
select c.confirmed_by, 'confirmer', count(*), (max(c.created_at) at time zone 'Europe/Helsinki')::date
from penkki.confirmations c
group by c.confirmed_by;

insert into penkki.awards (user_id, badge, earned_on)
select x.user_id, 'friends' || x.n, (x.created_at at time zone 'Europe/Helsinki')::date
from (
  select u.user_id, f.created_at, row_number() over (partition by u.user_id order by f.created_at) as n
  from penkki.friendships f
  cross join lateral (values (f.user_a), (f.user_b)) as u (user_id)
) x
where x.n in (1, 5, 10);

/* ---------- Kaverit ---------- */

create function penkki.award_friends() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Lukitus laittaa samaan aikaan syntyvät kaveruudet jonoon, jotta yksikään ei jää laskuista.
  perform 1 from penkki.profiles p where p.user_id in (new.user_a, new.user_b) order by p.user_id for no key update;
  insert into penkki.awards (user_id, badge)
  select c.user_id, 'friends' || n.target
  from (
    select u.user_id, (select count(*) from penkki.friendships f where u.user_id in (f.user_a, f.user_b)) as friends
    from (values (new.user_a), (new.user_b)) as u (user_id)
  ) c
  join (values (1), (5), (10)) as n (target) on c.friends >= n.target
  on conflict do nothing;
  return null;
end;
$$;
create trigger award_friends after insert on penkki.friendships
  for each row execute function penkki.award_friends();

/* ---------- Vahvistukset ---------- */

-- Sama kuin ennen, mutta myös kavereiden vahvistukset poistuvat.
create or replace function penkki.drop_stale_confirmation() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.lift is null or new.lift < new.confirmed_lift then
    new.confirmed_lift := null;
    new.confirmed_at := null;
    new.confirmed_by := null;
    delete from penkki.confirmations c where c.user_id = new.user_id;
  end if;
  return new;
end;
$$;

-- Palauttaa ok tai changed (ei kaveri, ei pyydetty, nosto piilotettu tai muuttunut, tai käyttäjä on jo vahvistanut sen).
create or replace function public.penkki_confirm_lift(p_id uuid, p_kg numeric) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  is_first boolean;
begin
  select p.confirmed_lift is distinct from p.lift into is_first
  from penkki.profiles p
  where p.user_id = p_id and p.lift = p_kg and p.vis_lift <> 'me'
    and penkki.is_asked(p.user_id, me, p.ask_chosen)
    and exists (
      select 1 from penkki.friendships f
      where f.user_a = least(me, p_id) and f.user_b = greatest(me, p_id)
    )
  for no key update;
  if not found then return 'changed'; end if;

  insert into penkki.confirmations as c (user_id, confirmed_by, kg) values (p_id, me, p_kg)
  on conflict (user_id, confirmed_by) do update set kg = excluded.kg, created_at = now() where c.kg <> excluded.kg;
  if not found then return 'changed'; end if;

  if is_first then
    update penkki.profiles p set confirmed_lift = p.lift, confirmed_at = now(), confirmed_by = me where p.user_id = p_id;
    perform penkki.add_award(p_id, 'confirmed');
  end if;
  perform penkki.add_award(me, 'confirmer');
  delete from penkki.declines d where d.user_id = p_id and d.declined_by = me;
  return 'ok';
end;
$$;

/* ---------- Kaverihaaste ---------- */

/* Sama kuin ennen, mutta edellisen kuukauden voittaja saa merkin, kun hänen sovelluksensa lähettää tuloksensa
   uuden kuukauden puolella. Voittaja on se, jota kukaan kaveri ei ohita, kuten sovelluksen haastekortissa (challenge.js).
   Merkin saa kerran kuukaudessa, eikä sitä oteta pois, vaikka kaveri kirjaisi vanhan treenin myöhemmin. */
create or replace function public.penkki_save_growth(p_month date, p_growth numeric, p_before numeric) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  this_month constant date := penkki.this_month();
  last_month constant date := (this_month - interval '1 month')::date;
  best numeric;   -- kavereiden paras edelliseltä kuukaudelta, null jos kukaan ei ollut mukana
begin
  update penkki.profiles set
    growth_month = p_month,
    growth = case when vis_max = 'me' then null else p_growth end,
    growth_before = case when vis_max = 'me' then null else p_before end
  where user_id = me
    and p_month in (this_month, last_month, (this_month + interval '1 month')::date);
  if not found or p_month <> this_month or p_before is null or p_before = 0 then return; end if;

  select max(case p.growth_month when this_month then p.growth_before when last_month then p.growth end) into best
  from penkki.friendships f
  join penkki.profiles p on p.user_id = case when f.user_a = me then f.user_b else f.user_a end
  where me in (f.user_a, f.user_b) and p.vis_max <> 'me';

  if p_before >= best
    and exists (select 1 from penkki.profiles p where p.user_id = me and p.vis_max <> 'me')
    and not exists (select 1 from penkki.awards a where a.user_id = me and a.badge = 'challenge' and a.earned_on >= this_month)
  then
    perform penkki.add_award(me, 'challenge');
  end if;
end;
$$;

/* ---------- Merkkien näyttäminen kavereille ----------
   Sama kuin ennen, mutta haastemerkki vaatii näkyvän teoreettisen maksimin ja vahvistetun tuloksen merkki näkyvän noston.
   Monesti saatu merkki on listalla myös muodossa growth10x3. */
create or replace function public.penkki_save_records(p_badges text[], p_date date, p_gain numeric) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set
    badges = array(
      select b from unnest(p_badges) with ordinality as x (b, n)
      where vis_records = 'friends' and (vis_lift <> 'me' or vis_max <> 'me')
        and b ~ '^[a-z0-9]{1,20}$' and b !~ '^body'
        and (vis_max <> 'me' or b !~ '^(kg|growth|challenge)')
        and (vis_lift <> 'me' or b !~ '^confirmed')
      order by n),
    record_date = case when vis_records = 'friends' and vis_lift <> 'me' then p_date end,
    record_gain = case when vis_records = 'friends' and vis_lift <> 'me' then p_gain end
  where user_id = (select auth.uid());
$$;

/* ---------- Haut ----------
   Paluuarvoihin lisätään sarakkeita, joten funktiot luodaan uudelleen. */

-- confirm_count: montako kaveria on vahvistanut noston confirmed_lift. awards: { merkki: { count, date } }.
drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text,
  confirmed_lift numeric, declined_lift numeric, ask_chosen boolean, ask_open boolean, vis_records text,
  confirm_count integer, awards jsonb)
language sql stable security definer set search_path = ''
as $$
  select p.nickname, p.city, p.vis_nickname, p.vis_lift, p.vis_max, p.vis_city, p.confirmed_lift,
    case when p.confirmed_lift is distinct from p.lift
      and exists (select 1 from penkki.declines d where d.user_id = p.user_id and d.kg = p.lift) then p.lift end,
    p.ask_chosen,
    not p.ask_chosen or exists (
      select 1 from penkki.asked a
      where a.user_id = p.user_id and not exists (
        select 1 from penkki.declines d where d.user_id = a.user_id and d.declined_by = a.friend_id and d.kg = p.lift
      )
    ),
    p.vis_records,
    (select count(*)::integer from penkki.confirmations c where c.user_id = p.user_id and c.kg = p.confirmed_lift),
    (select coalesce(jsonb_object_agg(w.badge, jsonb_build_object('count', w.times, 'date', w.earned_on)), '{}')
      from penkki.awards w where w.user_id = p.user_id)
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

-- can_confirm: voiko käyttäjä vahvistaa nykyisen noston, myös silloin kun toinen kaveri on jo vahvistanut sen.
drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric, declined_lift numeric,
  asks_me boolean, is_asked boolean, growth numeric, growth_before numeric, cheer text, cheered_me text,
  badges text[], record_date date, record_gain numeric, confirm_count integer, can_confirm boolean)
language sql stable security definer set search_path = ''
as $$
  select p.user_id,
    case when p.vis_nickname <> 'me' then p.nickname end,
    case when p.vis_city <> 'me' then p.city end,
    case when p.vis_lift <> 'me' then p.lift end,
    case when p.vis_max <> 'me' then p.max end,
    case when p.vis_lift <> 'me' then p.confirmed_lift end,
    case when p.vis_lift <> 'me' and d.kg = p.lift then p.lift end,
    asked.yes and p.confirmed_lift is distinct from p.lift,
    exists (select 1 from penkki.asked a where a.user_id = (select auth.uid()) and a.friend_id = p.user_id),
    case when p.vis_max <> 'me' and p.growth_month = m.month then p.growth end,
    case when p.vis_max <> 'me' then
      case p.growth_month when m.month then p.growth_before when (m.month - interval '1 month')::date then p.growth end end,
    case when p.vis_lift <> 'me' and given.kg = p.lift then given.emoji end,
    case when got.kg = me.lift then got.emoji end,
    -- Piilotettuja ei ole tallennettu, joten nämä voi palauttaa sellaisinaan.
    p.badges, p.record_date, p.record_gain,
    case when p.vis_lift <> 'me' then
      (select count(*)::integer from penkki.confirmations c where c.user_id = p.user_id and c.kg = p.confirmed_lift) end,
    asked.yes and not exists (
      select 1 from penkki.confirmations c where c.user_id = p.user_id and c.confirmed_by = me.user_id and c.kg = p.lift)
  from penkki.friendships f
  cross join (select penkki.this_month() as month) m
  join penkki.profiles me on me.user_id = (select auth.uid())
  join penkki.profiles p on p.user_id = case when f.user_a = me.user_id then f.user_b else f.user_a end
  cross join lateral (
    select p.vis_lift <> 'me' and p.lift is not null and penkki.is_asked(p.user_id, me.user_id, p.ask_chosen) as yes
  ) asked
  left join penkki.declines d on d.user_id = p.user_id and d.declined_by = me.user_id
  left join penkki.cheers given on given.user_id = p.user_id and given.cheered_by = me.user_id
  left join penkki.cheers got on got.user_id = me.user_id and got.cheered_by = p.user_id
  where (select auth.uid()) in (f.user_a, f.user_b);
$$;

-- Korvatut funktiot (create or replace) säilyttävät oikeutensa.
revoke execute on function public.penkki_my_profile(), public.penkki_friends() from public, anon, authenticated;
grant execute on function public.penkki_my_profile(), public.penkki_friends() to authenticated;
