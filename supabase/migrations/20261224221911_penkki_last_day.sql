-- Penkistä Nousee: kaverin viimeisin penkkitreenin päivä kaverilistassa.
--
--   * profiles.vis_last_day: me tai friends. Näkyy kavereille myös nykyisiltä tileiltä (Jukan päätös 25.12.2026)
--   * kaverille annetaan vain päivä, ei treenin muita tietoja
--   * valinta ei koske yhteistreenejä (profiles.joint), joissa kerrotaan vain kavereiden määrä

alter table penkki.profiles
  add column vis_last_day text not null default 'friends' check (vis_last_day in ('me', 'friends'));

-- Viimeisin päivä, jolta käyttäjällä on penkkitreeni. Päivä tulee laitteelta sellaisenaan, joten virheellinen tai
-- tuleva päivä ohitetaan. Huolto ja aerobinen eivät ole penkkitreenejä.
create function penkki.last_day(p_user uuid) returns text
language sql stable set search_path = ''
as $$
  select max(w.data ->> 'date') from penkki.workouts w
  where w.user_id = p_user and w.data is not null and not w.data ? 'kind'
    and w.data ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$'
    and w.data ->> 'date' <= to_char(now() at time zone 'Europe/Helsinki', 'YYYY-MM-DD');
$$;
revoke execute on function penkki.last_day(uuid) from public, anon, authenticated;

-- Uusi parametri p_vis_last_day. Vanha sovellusversio ei lähetä sitä: valinta pysyy ennallaan, ja uuden tilin päivä jää
-- piiloon, koska valintaa ei ole näytetty.
drop function public.penkki_save_profile(text, text, text, text, text, text, text, boolean);
create function public.penkki_save_profile(
  p_nickname text, p_city text, p_vis_nickname text, p_vis_lift text, p_vis_max text, p_vis_city text,
  p_vis_records text default null, p_joint boolean default null, p_vis_last_day text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into penkki.profiles as p (user_id, nickname, city, vis_nickname, vis_lift, vis_max, vis_city, vis_records, joint, vis_last_day)
  values (auth.uid(), btrim(p_nickname), nullif(btrim(p_city), ''), p_vis_nickname, p_vis_lift, p_vis_max, p_vis_city, p_vis_records,
    coalesce(p_joint, true), coalesce(p_vis_last_day, 'me'))
  on conflict (user_id) do update set
    nickname = excluded.nickname,
    city = excluded.city,
    vis_nickname = excluded.vis_nickname,
    vis_lift = excluded.vis_lift,
    vis_max = excluded.vis_max,
    vis_city = excluded.vis_city,
    vis_records = coalesce(p_vis_records, p.vis_records),
    joint = coalesce(p_joint, p.joint),
    vis_last_day = coalesce(p_vis_last_day, p.vis_last_day),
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

drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text,
  confirmed_lift numeric, declined_lift numeric, ask_chosen boolean, ask_open boolean, vis_records text,
  confirm_count integer, awards jsonb, joint boolean, friends_today integer, vis_last_day text)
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
    ) else 0 end,
    p.vis_last_day
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

-- last_day: kaverin viimeisin treenipäivä, jos hän näyttää sen.
drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric, declined_lift numeric,
  asks_me boolean, is_asked boolean, growth numeric, growth_before numeric, cheer text, cheered_me text,
  badges text[], record_date date, record_gain numeric, confirm_count integer, can_confirm boolean, last_day text)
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
      select 1 from penkki.confirmations c where c.user_id = p.user_id and c.confirmed_by = me.user_id and c.kg = p.lift),
    case when p.vis_last_day <> 'me' then penkki.last_day(p.user_id) end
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

revoke execute on function
  public.penkki_save_profile(text, text, text, text, text, text, text, boolean, text),
  public.penkki_my_profile(),
  public.penkki_friends()
from public, anon, authenticated;
grant execute on function
  public.penkki_save_profile(text, text, text, text, text, text, text, boolean, text),
  public.penkki_my_profile(),
  public.penkki_friends()
to authenticated;
