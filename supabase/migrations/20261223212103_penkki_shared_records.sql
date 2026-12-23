-- Penkistä Nousee: nostaja voi näyttää kavereille merkkinsä ja viimeisimmän ennätyksensä.
--
--   * uudella tilillä valinta on valmiiksi päällä. Vanhoilla tileillä vis_records on null, eikä mitään näy tai
--     tallennu ennen kuin käyttäjä on nähnyt sovelluksessa ilmoituksen ja kuitannut sen
--   * näkyy vain, jos myös penkkimaksimi tai teoreettinen maksimi näkyy kavereille
--   * ennätyksen päivä ja parannus näkyvät vain, jos myös penkkimaksimi näkyy kavereille
--   * paino- ja kehitysmerkit (kg40, growth10, …) näkyvät vain, jos myös teoreettinen maksimi näkyy kavereille
--   * oman painon merkkiä ei jaeta koskaan, koska siitä voisi päätellä painon

alter table penkki.profiles
  add column vis_records text check (vis_records in ('me', 'friends')),
  add column badges text[] not null default '{}' check (cardinality(badges) <= 50),
  add column record_date date,
  add column record_gain numeric check (record_gain > 0);   -- kg edelliseen ennätykseen, null jos ennätys on ensimmäinen

create function public.penkki_save_records(p_badges text[], p_date date, p_gain numeric) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set
    badges = array(
      select b from unnest(p_badges) with ordinality as x (b, n)
      where vis_records = 'friends' and (vis_lift <> 'me' or vis_max <> 'me')
        and b ~ '^[a-z0-9]{1,20}$' and b <> 'body' and (vis_max <> 'me' or b !~ '^(kg|growth)')
      order by n),
    record_date = case when vis_records = 'friends' and vis_lift <> 'me' then p_date end,
    record_gain = case when vis_records = 'friends' and vis_lift <> 'me' then p_gain end
  where user_id = (select auth.uid());
$$;

-- Uusi parametri p_vis_records. Vanha sovellusversio ei lähetä sitä, jolloin valinta pysyy ennallaan.
drop function public.penkki_save_profile(text, text, text, text, text, text);
create function public.penkki_save_profile(
  p_nickname text, p_city text, p_vis_nickname text, p_vis_lift text, p_vis_max text, p_vis_city text,
  p_vis_records text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into penkki.profiles as p (user_id, nickname, city, vis_nickname, vis_lift, vis_max, vis_city, vis_records)
  values (auth.uid(), btrim(p_nickname), nullif(btrim(p_city), ''), p_vis_nickname, p_vis_lift, p_vis_max, p_vis_city, p_vis_records)
  on conflict (user_id) do update set
    nickname = excluded.nickname,
    city = excluded.city,
    vis_nickname = excluded.vis_nickname,
    vis_lift = excluded.vis_lift,
    vis_max = excluded.vis_max,
    vis_city = excluded.vis_city,
    vis_records = coalesce(p_vis_records, p.vis_records),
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

-- Paluuarvoihin lisätään sarakkeita, joten funktiot luodaan uudelleen.
drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text,
  confirmed_lift numeric, declined_lift numeric, ask_chosen boolean, ask_open boolean, vis_records text)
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
    p.vis_records
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric, declined_lift numeric,
  asks_me boolean, is_asked boolean, growth numeric, growth_before numeric, cheer text, cheered_me text,
  badges text[], record_date date, record_gain numeric)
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
    case when got.kg = me.lift then got.emoji end,
    -- Piilotettuja ei ole tallennettu, joten nämä voi palauttaa sellaisinaan.
    p.badges, p.record_date, p.record_gain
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
  public.penkki_save_records(text[], date, numeric),
  public.penkki_save_profile(text, text, text, text, text, text, text),
  public.penkki_my_profile(),
  public.penkki_friends()
from public, anon, authenticated;
grant execute on function
  public.penkki_save_records(text[], date, numeric),
  public.penkki_save_profile(text, text, text, text, text, text, text),
  public.penkki_my_profile(),
  public.penkki_friends()
to authenticated;
