-- Penkistä Nousee: arvioitu maksimi ja merkit kaikkien käyttäjien Hall of Fameen (Jukan päätös 25.12.2026).
--
--   * merkeille uusi valinta "Kaikki": vis_records on me, friends tai all. Kenenkään valinta ei muutu siihen itsestään
--   * arviolle "Kaikki" on ollut valittavissa, mutta sovellus on kertonut sen näkyvän vain kavereille.
--     Siksi vanhat valinnat palautetaan kavereille, ja käyttäjä valitsee uudelleen, kun tietää mihin arvio tulee
--   * ennätyksen päivä ja parannus näkyvät edelleen vain kavereille

alter table penkki.profiles drop constraint profiles_vis_records_check;
alter table penkki.profiles add constraint profiles_vis_records_check check (vis_records in ('me', 'friends', 'all'));

update penkki.profiles set vis_max = 'friends' where vis_max = 'all';

-- Sama kuin ennen, mutta myös valinta all tallentaa merkit ja ennätyksen.
create or replace function public.penkki_save_records(p_badges text[], p_date date, p_gain numeric) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set
    badges = array(
      select b from unnest(p_badges) with ordinality as x (b, n)
      where vis_records <> 'me' and (vis_lift <> 'me' or vis_max <> 'me')
        and b ~ '^[a-z0-9]{1,20}$' and b !~ '^body'
        and (vis_max <> 'me' or b !~ '^(kg|growth|challenge)')
        and (vis_lift <> 'me' or b !~ '^confirmed')
      order by n),
    record_date = case when vis_records <> 'me' and vis_lift <> 'me' then p_date end,
    record_gain = case when vis_records <> 'me' and vis_lift <> 'me' then p_gain end
  where user_id = (select auth.uid());
$$;

-- max ja badges ovat mukana vain, jos nostaja on valinnut niille "Kaikki".
-- Paino-, kehitys- ja haastemerkeistä voisi päätellä arvion, joten ne jäävät pois, jos arvio ei näy kaikille.
drop function public.penkki_hall_of_fame();
create function public.penkki_hall_of_fame()
returns table (nickname text, lift numeric, is_me boolean, max numeric, badges text[])
language sql stable security definer set search_path = ''
as $$
  select case when p.vis_nickname = 'all' then p.nickname end, p.confirmed_lift, p.user_id = (select auth.uid()),
    case when p.vis_max = 'all' then p.max end,
    case when p.vis_records = 'all' then array(
      select b from unnest(p.badges) with ordinality as x (b, n)
      where p.vis_max = 'all' or b !~ '^(kg|growth|challenge)'
      order by n) else '{}' end
  from penkki.profiles p
  where p.vis_lift = 'all' and p.confirmed_lift is not null
  order by p.confirmed_lift desc, p.confirmed_at
  limit 50;
$$;
revoke execute on function public.penkki_hall_of_fame() from public, anon, authenticated;
grant execute on function public.penkki_hall_of_fame() to authenticated;
