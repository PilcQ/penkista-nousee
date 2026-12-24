-- Penkistä Nousee: merkit päivistä, joina käyttäjä ja hänen kaverinsa ovat kaikki treenanneet.
--
--   * käyttäjä saa tietää vain, montako kaveria treenasi, ei nimiä. Sijaintia ei kysytä eikä tallenneta
--   * päivästä tallennetaan vain porukan suurin koko, joten siitä tulee yksi merkki. Merkki säilyy, vaikka kaveri tai treeni poistuu
--   * treeni on kirjattava samana tai seuraavana päivänä. Ilman verkkoa kirjattu saa tulla tilille viikon sisällä
--   * profiles.joint on valmiiksi päällä. Kun sen ottaa pois, käyttäjää ei lasketa muiden porukkaan, eikä hän saa näitä merkkejä

alter table penkki.profiles add column joint boolean not null default true;

create table penkki.joint_days (
  user_id uuid not null references penkki.profiles (user_id) on delete cascade,
  day date not null,
  size integer not null check (size >= 2),   -- käyttäjä itse mukaan lukien
  primary key (user_id, day)
);
alter table penkki.joint_days enable row level security;
revoke all on penkki.joint_days from public, anon, authenticated;

create index workouts_user_id_date_idx on penkki.workouts (user_id, (data ->> 'date')) where data is not null;

-- Onko käyttäjällä päivältä penkkitreeni, joka on kirjattu samana tai seuraavana päivänä.
-- Treeni tulee laitteelta sellaisenaan, joten virheellinen arvo ei saa aiheuttaa virhettä kaverin haussa.
create function penkki.trained_on(p_user uuid, p_day date) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from penkki.workouts w
    where w.user_id = p_user and w.data is not null and w.data ->> 'date' = to_char(p_day, 'YYYY-MM-DD')
      and not w.data ? 'kind'   -- huolto ja aerobinen eivät ole penkkitreenejä
      and case when jsonb_typeof(w.data -> 'createdAt') = 'number' then
        (w.data ->> 'createdAt')::numeric >= extract(epoch from p_day::timestamp at time zone 'Europe/Helsinki') * 1000
        and (w.data ->> 'createdAt')::numeric < extract(epoch from (p_day + 2)::timestamp at time zone 'Europe/Helsinki') * 1000
      else false end
  );
$$;

create function penkki.friend_ids(p_user uuid) returns table (id uuid)
language sql stable set search_path = ''
as $$
  select f.user_b from penkki.friendships f where f.user_a = p_user
  union all
  select f.user_a from penkki.friendships f where f.user_b = p_user;
$$;

-- Laskee päivän porukan käyttäjälle ja hänen samana päivänä treenanneille kavereilleen.
create function penkki.update_joint_day(p_user uuid, p_day date) returns void
language plpgsql set search_path = ''
as $$
begin
  -- Lukitus laittaa samaan aikaan tallentavat kaverit jonoon, jotta kumpikin tulee lasketuksi.
  perform 1 from penkki.profiles p
  where p.user_id = p_user or p.user_id in (select f.id from penkki.friend_ids(p_user) f)
  order by p.user_id for no key update;

  insert into penkki.joint_days as j (user_id, day, size)
  select g.user_id, p_day, g.size
  from (
    select p.user_id, (
      select 1 + count(*) from penkki.friend_ids(p.user_id) f
      join penkki.profiles q on q.user_id = f.id
      where q.joint and penkki.trained_on(q.user_id, p_day)
    ) as size
    from penkki.profiles p
    where (p.user_id = p_user or p.user_id in (select f.id from penkki.friend_ids(p_user) f))
      and p.joint and penkki.trained_on(p.user_id, p_day)
  ) g
  where g.size >= 2
  on conflict (user_id, day) do update set size = excluded.size where excluded.size > j.size;
end;
$$;

create function penkki.joint_after_workout() returns trigger
language plpgsql set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'Europe/Helsinki')::date;
  workout_day date;
begin
  select today - n into workout_day from generate_series(0, 7) n
  where to_char(today - n, 'YYYY-MM-DD') = new.data ->> 'date';
  if workout_day is not null and penkki.trained_on(new.user_id, workout_day) then
    perform penkki.update_joint_day(new.user_id, workout_day);
  end if;
  return null;
end;
$$;
create trigger joint_after_workout after insert on penkki.workouts
  for each row when (new.data is not null and not new.data ? 'kind')
  execute function penkki.joint_after_workout();

-- Kaverit voivat lisätä toisensa vasta yhteisen treenin jälkeen.
create function penkki.joint_after_friendship() returns trigger
language plpgsql set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'Europe/Helsinki')::date;
begin
  perform penkki.update_joint_day(new.user_a, today - 1);
  perform penkki.update_joint_day(new.user_a, today);
  return null;
end;
$$;
-- Nimi on aakkosissa ennen award_friends-triggeriä: tämä lukitsee useamman profiilin, joten sen pitää lukita ensin.
create trigger a_joint_after_friendship after insert on penkki.friendships
  for each row execute function penkki.joint_after_friendship();

revoke execute on function
  penkki.trained_on(uuid, date),
  penkki.friend_ids(uuid),
  penkki.update_joint_day(uuid, date),
  penkki.joint_after_workout(),
  penkki.joint_after_friendship()
from public, anon, authenticated;

/* ---------- Profiili ---------- */

-- Uusi parametri p_joint. Vanha sovellusversio ei lähetä sitä, jolloin valinta pysyy ennallaan.
drop function public.penkki_save_profile(text, text, text, text, text, text, text);
create function public.penkki_save_profile(
  p_nickname text, p_city text, p_vis_nickname text, p_vis_lift text, p_vis_max text, p_vis_city text,
  p_vis_records text default null, p_joint boolean default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into penkki.profiles as p (user_id, nickname, city, vis_nickname, vis_lift, vis_max, vis_city, vis_records, joint)
  values (auth.uid(), btrim(p_nickname), nullif(btrim(p_city), ''), p_vis_nickname, p_vis_lift, p_vis_max, p_vis_city, p_vis_records,
    coalesce(p_joint, true))
  on conflict (user_id) do update set
    nickname = excluded.nickname,
    city = excluded.city,
    vis_nickname = excluded.vis_nickname,
    vis_lift = excluded.vis_lift,
    vis_max = excluded.vis_max,
    vis_city = excluded.vis_city,
    vis_records = coalesce(p_vis_records, p.vis_records),
    joint = coalesce(p_joint, p.joint),
    -- Vain itselle näkyvää tulosta ei pidetä palvelimella. Merkit ja ennätyksen sovellus lähettää heti uudelleen.
    lift = case when excluded.vis_lift = 'me' then null else p.lift end,
    max = case when excluded.vis_max = 'me' then null else p.max end,
    growth = case when excluded.vis_max = 'me' then null else p.growth end,
    growth_before = case when excluded.vis_max = 'me' then null else p.growth_before end,
    badges = '{}',
    record_date = null,
    record_gain = null;
end;
$$;

-- awards sisältää myös yhteiset treenipäivät: pair, trio ja quad. friends_today: montako kaveria on treenannut tänään.
drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text,
  confirmed_lift numeric, declined_lift numeric, ask_chosen boolean, ask_open boolean, vis_records text,
  confirm_count integer, awards jsonb, joint boolean, friends_today integer)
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
    (select coalesce(jsonb_object_agg(x.badge, jsonb_build_object('count', x.times, 'date', x.earned_on)), '{}')
      from (
        select w.badge, w.times, w.earned_on from penkki.awards w where w.user_id = p.user_id
        union all
        select g.badge, count(*)::integer, max(g.day)
        from (
          select case j.size when 2 then 'pair' when 3 then 'trio' else 'quad' end as badge, j.day
          from penkki.joint_days j where j.user_id = p.user_id
        ) g
        group by g.badge
      ) x),
    p.joint,
    case when p.joint then (
      select count(*)::integer from penkki.friend_ids(p.user_id) f
      join penkki.profiles q on q.user_id = f.id
      where q.joint and penkki.trained_on(q.user_id, (now() at time zone 'Europe/Helsinki')::date)
    ) else 0 end
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

revoke execute on function
  public.penkki_save_profile(text, text, text, text, text, text, text, boolean),
  public.penkki_my_profile()
from public, anon, authenticated;
grant execute on function
  public.penkki_save_profile(text, text, text, text, text, text, text, boolean),
  public.penkki_my_profile()
to authenticated;
