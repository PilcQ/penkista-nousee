-- Testaa noston vahvistamatta jättämisen. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_declines.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous) values
  ('00000000-0000-4000-8000-00000000000a', false, false),
  ('00000000-0000-4000-8000-00000000000b', false, false),
  ('00000000-0000-4000-8000-00000000000c', false, false);

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  linkki uuid;
begin
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'all', 'friends', 'me');
  perform public.penkki_save_stats(100, 110);
  select token into linkki from public.penkki_invite();
  assert public.penkki_decline_lift(a, 100) = 'changed', 'omasta nostosta ei voi kieltäytyä';

  perform pg_temp.login('c');
  perform public.penkki_save_profile('Cee', null, 'all', 'all', 'friends', 'me');
  assert public.penkki_decline_lift(a, 100) = 'changed', 'vieras ei voi kieltäytyä';
  perform public.penkki_accept_invite(linkki);

  perform pg_temp.login('b');
  perform public.penkki_save_profile('Bea', null, 'all', 'friends', 'friends', 'me');
  perform public.penkki_accept_invite(linkki);
  assert public.penkki_decline_lift(a, 95) = 'changed', 'muuttunut paino ei kelpaa';
  assert public.penkki_decline_lift(a, 100) = 'ok', 'kaveri kieltäytyy';
  assert (select declined_lift from public.penkki_friends()) = 100, 'oma valinta näkyy';

  perform pg_temp.login('c');
  assert (select declined_lift is null from public.penkki_friends()), 'toisen valintaa ei kerrota';
  assert not exists (select 1 from public.penkki_hall_of_fame() where lift = 100), 'ei kaikkien listalle';

  perform pg_temp.login('a');
  assert (select declined_lift from public.penkki_my_profile()) = 100, 'nostaja näkee, ettei nostoa vahvistettu';
  perform public.penkki_save_stats(110, 120);
  assert (select declined_lift is null from public.penkki_my_profile()), 'uusi nosto alkaa alusta';

  perform pg_temp.login('b');
  assert (select declined_lift is null from public.penkki_friends()), 'uutta nostoa kysytään uudelleen';
  assert public.penkki_decline_lift(a, 110) = 'ok', 'uudesta voi kieltäytyä';
  assert public.penkki_decline_lift(a, 110, true) = 'ok', 'valinnan voi perua';
  assert (select declined_lift is null from public.penkki_friends()), 'peruttu valinta poistuu';
  perform public.penkki_decline_lift(a, 110);

  perform pg_temp.login('c');
  assert public.penkki_confirm_lift(a, 110) = 'ok', 'toinen kaveri voi vahvistaa';
  perform pg_temp.login('a');
  assert (select declined_lift is null and confirmed_lift = 110 from public.penkki_my_profile()), 'vahvistus voittaa';

  perform pg_temp.login('b');
  assert public.penkki_decline_lift(a, 110) = 'changed', 'vahvistetusta ei voi kieltäytyä';
  perform pg_temp.login('a');
  perform public.penkki_save_stats(120, 130);
  perform pg_temp.login('b');
  perform public.penkki_decline_lift(a, 120);
  assert public.penkki_confirm_lift(a, 120) = 'ok', 'mielen voi muuttaa';
  assert (select declined_lift is null from public.penkki_friends()), 'vahvistus poistaa oman kieltäytymisen';

  perform pg_temp.login('a');
  perform public.penkki_save_stats(130, 140);
  perform pg_temp.login('b');
  perform public.penkki_decline_lift(a, 130);
  perform public.penkki_remove_friend(a);
  perform pg_temp.login('a');
  assert (select declined_lift is null from public.penkki_my_profile()), 'kaveruuden poisto poistaa valinnan';

  perform public.penkki_save_stats(250, 416.7);
  perform pg_temp.login('c');
  assert (select lift is null and max is null from public.penkki_friends()), 'mahdoton tulos ei näy kaverille';
  assert public.penkki_confirm_lift(a, 250) = 'changed', 'mahdotonta ei voi vahvistaa';
  perform pg_temp.login('a');
  perform public.penkki_save_stats(200, 390);
  perform pg_temp.login('c');
  assert (select lift from public.penkki_friends()) = 200, 'mahdollinen tulos näkyy';
end $$;

set local role anon;
do $$
begin
  begin
    perform public.penkki_decline_lift('00000000-0000-4000-8000-00000000000a', 100);
    assert false, 'kirjautumaton ei voi kieltäytyä';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
