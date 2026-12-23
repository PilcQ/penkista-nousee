-- Penkistä Nousee: nostaja voi valita, keiltä kavereilta vahvistusta pyydetään.
--
--   * jos ketään ei ole valittu, pyyntö näkyy kaikille kavereille kuten ennenkin
--   * valinta on voimassa, kunnes nostaja muuttaa sitä, myös seuraaville nostoille
--   * vain pyynnön saanut kaveri voi vahvistaa tai jättää vahvistamatta
--   * jos valittu kaveri poistuu, pyyntö ei laajene itsestään kaikille (ask_chosen pysyy päällä)

alter table penkki.profiles add column ask_chosen boolean not null default false;

create table penkki.asked (
  user_id uuid not null,       -- nostaja
  friend_id uuid not null,
  -- Rivi poistuu, kun kaveruus tai jommankumman tili poistetaan.
  user_a uuid not null generated always as (least(user_id, friend_id)) stored,
  user_b uuid not null generated always as (greatest(user_id, friend_id)) stored,
  primary key (user_id, friend_id),
  foreign key (user_a, user_b) references penkki.friendships (user_a, user_b) on delete cascade
);
create index asked_friendship_idx on penkki.asked (user_a, user_b);
alter table penkki.asked enable row level security;

-- Korvaa aiemman valinnan. Tyhjä lista = pyydetään kaikilta. Muut kuin kaverit ohitetaan.
create function public.penkki_ask_friends(p_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  update penkki.profiles set ask_chosen = cardinality(p_ids) > 0 where user_id = me;
  delete from penkki.asked a where a.user_id = me and a.friend_id <> all (p_ids);
  insert into penkki.asked (user_id, friend_id)
  select me, i.id
  from (select distinct unnest(p_ids) as id) i
  join penkki.friendships f on f.user_a = least(me, i.id) and f.user_b = greatest(me, i.id)
  on conflict do nothing;
end;
$$;

-- Onko kaveri niiden joukossa, joilta nostaja pyytää vahvistusta. Kaveruus tarkistetaan erikseen.
create function penkki.is_asked(p_user uuid, p_friend uuid, p_ask_chosen boolean) returns boolean
language sql stable set search_path = ''
as $$
  select not p_ask_chosen or exists (select 1 from penkki.asked a where a.user_id = p_user and a.friend_id = p_friend);
$$;

create or replace function public.penkki_confirm_lift(p_id uuid, p_kg numeric) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  update penkki.profiles p set confirmed_lift = p.lift, confirmed_at = now(), confirmed_by = me
  where p.user_id = p_id and p.lift = p_kg and p.vis_lift <> 'me'
    and p.confirmed_lift is distinct from p.lift
    and penkki.is_asked(p.user_id, me, p.ask_chosen)
    and exists (
      select 1 from penkki.friendships f
      where f.user_a = least(me, p_id) and f.user_b = greatest(me, p_id)
    );
  if not found then return 'changed'; end if;
  delete from penkki.declines d where d.user_id = p_id and d.declined_by = me;
  return 'ok';
end;
$$;

create or replace function public.penkki_decline_lift(p_id uuid, p_kg numeric, p_undo boolean default false) returns text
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
    and penkki.is_asked(p.user_id, me, p.ask_chosen)
  on conflict (user_id, declined_by) do update set kg = excluded.kg, created_at = now();
  return case when found then 'ok' else 'changed' end;
end;
$$;

-- Paluuarvoihin lisätään sarakkeita, joten funktiot luodaan uudelleen.
-- ask_open: onko valituissa vielä joku, joka ei ole jättänyt nykyistä nostoa vahvistamatta.
drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text,
  confirmed_lift numeric, declined_lift numeric, ask_chosen boolean, ask_open boolean)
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
    )
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

-- asks_me: pyytääkö kaveri vahvistusta käyttäjältä. is_asked: onko käyttäjä valinnut kaverin vahvistajaksi.
drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric, declined_lift numeric,
  asks_me boolean, is_asked boolean)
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
    exists (select 1 from penkki.asked a where a.user_id = (select auth.uid()) and a.friend_id = p.user_id)
  from penkki.friendships f
  join penkki.profiles p on p.user_id = case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end
  left join penkki.declines d on d.user_id = p.user_id and d.declined_by = (select auth.uid())
  where (select auth.uid()) in (f.user_a, f.user_b);
$$;

revoke execute on function
  public.penkki_ask_friends(uuid[]),
  public.penkki_my_profile(),
  public.penkki_friends()
from public, anon, authenticated;
grant execute on function
  public.penkki_ask_friends(uuid[]),
  public.penkki_my_profile(),
  public.penkki_friends()
to authenticated;
