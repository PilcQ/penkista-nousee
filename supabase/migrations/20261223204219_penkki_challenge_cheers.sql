-- Penkistä Nousee: kuukauden kaverihaaste ja tsempit kaverin ennätykselle.
--
--   * haasteessa näkyy vain kehitys prosentteina, ja vain kavereille, jotka saavat nähdä teoreettisen maksimin
--   * palvelin säilyttää kuluvan ja edellisen kuukauden kehityksen, vanhemmat korvautuvat
--   * tsempin voi antaa kaverin näkyvälle raskaimmalle nostolle, yhden kerrallaan, ja sen voi perua
--   * tsempin näkevät vain antaja ja saaja, ja se on voimassa, kunnes nosto muuttuu

alter table penkki.profiles
  add column growth_month date,       -- kuukausi, jota growth koskee (kuukauden 1. päivä)
  add column growth numeric(4, 1) check (growth between 0 and 30),
  add column growth_before numeric(4, 1) check (growth_before between 0 and 30);   -- edellinen kuukausi

create table penkki.cheers (
  user_id uuid not null,       -- nostaja
  cheered_by uuid not null,
  kg numeric not null,
  emoji text not null check (emoji in ('🔥', '💪', '👏')),
  created_at timestamptz not null default now(),
  -- Rivi poistuu, kun kaveruus tai jommankumman tili poistetaan.
  user_a uuid not null generated always as (least(user_id, cheered_by)) stored,
  user_b uuid not null generated always as (greatest(user_id, cheered_by)) stored,
  primary key (user_id, cheered_by),
  foreign key (user_a, user_b) references penkki.friendships (user_a, user_b) on delete cascade
);
create index cheers_friendship_idx on penkki.cheers (user_a, user_b);
alter table penkki.cheers enable row level security;

create function penkki.this_month() returns date
language sql stable set search_path = ''
as $$
  select date_trunc('month', now() at time zone 'Europe/Helsinki')::date;
$$;

-- Kuukausi tulee laitteelta. Kuukauden heitto sallitaan aikavyöhykkeiden ja kuun vaihteen takia, muut ohitetaan.
create function public.penkki_save_growth(p_month date, p_growth numeric, p_before numeric) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set
    growth_month = p_month,
    growth = case when vis_max = 'me' then null else p_growth end,
    growth_before = case when vis_max = 'me' then null else p_before end
  where user_id = (select auth.uid())
    and p_month in (penkki.this_month(), (penkki.this_month() - interval '1 month')::date, (penkki.this_month() + interval '1 month')::date);
$$;

-- Sama kuin ennen, mutta myös haasteen kehitys poistuu, kun teoreettinen maksimi piilotetaan.
create or replace function public.penkki_save_profile(
  p_nickname text, p_city text, p_vis_nickname text, p_vis_lift text, p_vis_max text, p_vis_city text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into penkki.profiles as p (user_id, nickname, city, vis_nickname, vis_lift, vis_max, vis_city)
  values (auth.uid(), btrim(p_nickname), nullif(btrim(p_city), ''), p_vis_nickname, p_vis_lift, p_vis_max, p_vis_city)
  on conflict (user_id) do update set
    nickname = excluded.nickname,
    city = excluded.city,
    vis_nickname = excluded.vis_nickname,
    vis_lift = excluded.vis_lift,
    vis_max = excluded.vis_max,
    vis_city = excluded.vis_city,
    -- Vain itselle näkyvää tulosta ei pidetä palvelimella.
    lift = case when excluded.vis_lift = 'me' then null else p.lift end,
    max = case when excluded.vis_max = 'me' then null else p.max end,
    growth = case when excluded.vis_max = 'me' then null else p.growth end,
    growth_before = case when excluded.vis_max = 'me' then null else p.growth_before end;
end;
$$;

-- p_emoji null peruu tsempin. Palauttaa ok tai changed (nosto ehti muuttua tai ei ole näkyvissä).
create function public.penkki_cheer(p_id uuid, p_kg numeric, p_emoji text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if p_emoji is null then
    delete from penkki.cheers c where c.user_id = p_id and c.cheered_by = me;
    return 'ok';
  end if;
  insert into penkki.cheers as c (user_id, cheered_by, kg, emoji)
  select p.user_id, me, p.lift, p_emoji
  from penkki.profiles p
  join penkki.friendships f on f.user_a = least(me, p_id) and f.user_b = greatest(me, p_id)
  where p.user_id = p_id and p.lift = p_kg and p.vis_lift <> 'me'
  on conflict (user_id, cheered_by) do update set kg = excluded.kg, emoji = excluded.emoji, created_at = now();
  return case when found then 'ok' else 'changed' end;
end;
$$;

-- Paluuarvoon lisätään sarakkeita, joten funktio luodaan uudelleen.
-- cheer: käyttäjän tsemppi kaverin nykyiselle nostolle. cheered_me: kaverin tsemppi käyttäjän nykyiselle nostolle.
drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric, declined_lift numeric,
  asks_me boolean, is_asked boolean, growth numeric, growth_before numeric, cheer text, cheered_me text)
language sql stable security definer set search_path = ''
as $$
  select p.user_id,
    case when p.vis_nickname <> 'me' then p.nickname end,
    case when p.vis_city <> 'me' then p.city end,
    case when p.vis_lift <> 'me' then p.lift end,
    case when p.vis_max <> 'me' then p.max end,
    case when p.vis_lift <> 'me' then p.confirmed_lift end,
    case when p.vis_lift <> 'me' and d.kg = p.lift then p.lift end,
    p.vis_lift <> 'me' and p.lift is not null and p.confirmed_lift is distinct from p.lift
      and penkki.is_asked(p.user_id, (select auth.uid()), p.ask_chosen),
    exists (select 1 from penkki.asked a where a.user_id = (select auth.uid()) and a.friend_id = p.user_id),
    case when p.vis_max <> 'me' and p.growth_month = m.month then p.growth end,
    case when p.vis_max <> 'me' then
      case p.growth_month when m.month then p.growth_before when (m.month - interval '1 month')::date then p.growth end end,
    case when p.vis_lift <> 'me' and given.kg = p.lift then given.emoji end,
    case when got.kg = me.lift then got.emoji end
  from penkki.friendships f
  cross join (select penkki.this_month() as month) m
  join penkki.profiles me on me.user_id = (select auth.uid())
  join penkki.profiles p on p.user_id = case when f.user_a = me.user_id then f.user_b else f.user_a end
  left join penkki.declines d on d.user_id = p.user_id and d.declined_by = me.user_id
  left join penkki.cheers given on given.user_id = p.user_id and given.cheered_by = me.user_id
  left join penkki.cheers got on got.user_id = me.user_id and got.cheered_by = p.user_id
  where (select auth.uid()) in (f.user_a, f.user_b);
$$;

revoke execute on function
  public.penkki_save_growth(date, numeric, numeric),
  public.penkki_cheer(uuid, numeric, text),
  public.penkki_friends()
from public, anon, authenticated;
grant execute on function
  public.penkki_save_growth(date, numeric, numeric),
  public.penkki_cheer(uuid, numeric, text),
  public.penkki_friends()
to authenticated;
