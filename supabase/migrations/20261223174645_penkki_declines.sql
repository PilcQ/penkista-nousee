-- Penkistä Nousee: kaveri voi jättää noston vahvistamatta, eikä mahdotonta tulosta näytetä muille.
--
--   * vain kaveri voi kieltäytyä, ja vain siitä painosta, joka on juuri nyt raskain nosto
--   * uusi raskain nosto kysytään uudelleen, ja oman valinnan voi perua
--   * toinen kaveri voi silti vahvistaa saman noston
--   * nostaja näkee, että joku kaveri ei vahvistanut, muttei kuka
--   * tulosta ei tallenneta jaettavaksi, jos teoreettinen maksimi on yli 10 % maailmanennätystä suurempi

/* Raakapenkin suurin tulos on 355 kg (https://en.wikipedia.org/wiki/Progression_of_the_bench_press_world_record).
   Sovellus tarkentaa rajaa sukupuolen ja painon mukaan (unusual.js), mutta ne ovat yksityisiä eikä niitä käytetä täällä. */
create function penkki.max_limit() returns numeric
language sql immutable set search_path = ''
as $$ select 355 * 1.1 $$;

create or replace function public.penkki_save_stats(p_lift numeric, p_max numeric) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set
    lift = case when vis_lift = 'me' or p_max > penkki.max_limit() then null else p_lift end,
    max = case when vis_max = 'me' or p_max > penkki.max_limit() then null else p_max end
  where user_id = (select auth.uid());
$$;

-- Jo jaetut mahdottomat tulokset piilotetaan. Treenit säilyvät, ja sovellus lähettää parhaan mahdollisen tuloksen tilalle.
update penkki.profiles set lift = null, max = null where max > penkki.max_limit();

create table penkki.declines (
  user_id uuid not null,       -- nostaja
  declined_by uuid not null,
  kg numeric not null,
  created_at timestamptz not null default now(),
  -- Rivi poistuu, kun kaveruus tai jommankumman tili poistetaan.
  user_a uuid not null generated always as (least(user_id, declined_by)) stored,
  user_b uuid not null generated always as (greatest(user_id, declined_by)) stored,
  primary key (user_id, declined_by),
  foreign key (user_a, user_b) references penkki.friendships (user_a, user_b) on delete cascade
);
create index declines_friendship_idx on penkki.declines (user_a, user_b);
alter table penkki.declines enable row level security;

-- Palauttaa ok tai changed (ei kaveri, nosto piilotettu, jo vahvistettu tai paino muuttunut sillä välin).
create function public.penkki_decline_lift(p_id uuid, p_kg numeric, p_undo boolean default false) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if p_undo then
    delete from penkki.declines d where d.user_id = p_id and d.declined_by = me;
    return 'ok';
  end if;
  insert into penkki.declines as d (user_id, declined_by, kg)
  select p.user_id, me, p.lift
  from penkki.profiles p
  join penkki.friendships f on f.user_a = least(me, p_id) and f.user_b = greatest(me, p_id)
  where p.user_id = p_id and p.lift = p_kg and p.vis_lift <> 'me'
    and p.confirmed_lift is distinct from p.lift
  on conflict (user_id, declined_by) do update set kg = excluded.kg, created_at = now();
  return case when found then 'ok' else 'changed' end;
end;
$$;

-- Sama kuin ennen, mutta vahvistus poistaa oman aiemman kieltäytymisen.
create or replace function public.penkki_confirm_lift(p_id uuid, p_kg numeric) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  update penkki.profiles p set confirmed_lift = p.lift, confirmed_at = now(), confirmed_by = me
  where p.user_id = p_id and p.lift = p_kg and p.vis_lift <> 'me'
    and p.confirmed_lift is distinct from p.lift
    and exists (
      select 1 from penkki.friendships f
      where f.user_a = least(me, p_id) and f.user_b = greatest(me, p_id)
    );
  if not found then return 'changed'; end if;
  delete from penkki.declines d where d.user_id = p_id and d.declined_by = me;
  return 'ok';
end;
$$;

-- Paluuarvoon lisätään declined_lift, joten funktiot luodaan uudelleen.
-- Oma profiili: nykyinen nosto, jos joku kaveri ei vahvistanut sitä eikä kukaan ole vahvistanut.
drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text,
  confirmed_lift numeric, declined_lift numeric)
language sql stable security definer set search_path = ''
as $$
  select p.nickname, p.city, p.vis_nickname, p.vis_lift, p.vis_max, p.vis_city, p.confirmed_lift,
    case when p.confirmed_lift is distinct from p.lift
      and exists (select 1 from penkki.declines d where d.user_id = p.user_id and d.kg = p.lift) then p.lift end
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

-- Kaverit: kaverin nykyinen nosto, jos käyttäjä itse ei vahvistanut sitä. Muiden valintoja ei kerrota.
drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric, declined_lift numeric)
language sql stable security definer set search_path = ''
as $$
  select p.user_id,
    case when p.vis_nickname <> 'me' then p.nickname end,
    case when p.vis_city <> 'me' then p.city end,
    case when p.vis_lift <> 'me' then p.lift end,
    case when p.vis_max <> 'me' then p.max end,
    case when p.vis_lift <> 'me' then p.confirmed_lift end,
    case when p.vis_lift <> 'me' and d.kg = p.lift then p.lift end
  from penkki.friendships f
  join penkki.profiles p on p.user_id = case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end
  left join penkki.declines d on d.user_id = p.user_id and d.declined_by = (select auth.uid())
  where (select auth.uid()) in (f.user_a, f.user_b);
$$;

revoke execute on function
  public.penkki_decline_lift(uuid, numeric, boolean),
  public.penkki_my_profile(),
  public.penkki_friends()
from public, anon, authenticated;
grant execute on function
  public.penkki_decline_lift(uuid, numeric, boolean),
  public.penkki_my_profile(),
  public.penkki_friends()
to authenticated;
