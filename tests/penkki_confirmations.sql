-- Testaa nostojen vahvistuksen ja kaikkien käyttäjien listan. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_confirmations.sql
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
  assert public.penkki_confirm_lift(a, 100) = 'changed', 'omaa nostoa ei voi vahvistaa';

  perform pg_temp.login('c');
  perform public.penkki_save_profile('Cee', null, 'all', 'all', 'friends', 'me');
  assert public.penkki_confirm_lift(a, 100) = 'changed', 'vieras ei voi vahvistaa';

  perform pg_temp.login('b');
  perform public.penkki_save_profile('Bea', null, 'all', 'friends', 'friends', 'me');
  perform public.penkki_accept_invite(linkki);
  assert not exists (select 1 from public.penkki_hall_of_fame() where lift = 100), 'vahvistamaton ei näy kaikille';
  assert (select confirmed_lift is null from public.penkki_friends()), 'kaveri näkee, ettei nostoa ole vahvistettu';
  assert public.penkki_confirm_lift(a, 95) = 'changed', 'muuttunutta painoa ei vahvisteta';
  assert public.penkki_confirm_lift(a, 100) = 'ok', 'kaveri vahvistaa';
  assert (select confirmed_lift from public.penkki_friends()) = 100, 'kaveri näkee vahvistuksen';

  perform pg_temp.login('c');
  assert (select nickname is null and not is_me from public.penkki_hall_of_fame() where lift = 100), 'lempinimi piilossa kaikilta';

  perform pg_temp.login('a');
  assert (select confirmed_lift from public.penkki_my_profile()) = 100, 'oma vahvistus näkyy';
  assert (select is_me from public.penkki_hall_of_fame() where lift = 100), 'oma rivi tunnistetaan';
  perform public.penkki_save_stats(110, 120);
  assert exists (select 1 from public.penkki_hall_of_fame() where is_me and lift = 100), 'listalla pysyy vahvistettu paino';
  perform public.penkki_save_profile('Antti', null, 'all', 'friends', 'friends', 'me');
  assert not exists (select 1 from public.penkki_hall_of_fame() where is_me), 'vain kavereille jaettu ei näy kaikille';
  perform public.penkki_save_profile('Antti', null, 'all', 'all', 'friends', 'me');
  assert (select nickname from public.penkki_hall_of_fame() where is_me) = 'Antti', 'lempinimi näkyy luvalla';
  perform public.penkki_save_stats(90, 100);
  assert not exists (select 1 from public.penkki_hall_of_fame() where is_me), 'pienentynyt nosto menettää vahvistuksen';

  perform pg_temp.login('b');
  perform public.penkki_confirm_lift(a, 90);
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'all', 'me', 'friends', 'me');
  perform public.penkki_save_profile('Antti', null, 'all', 'all', 'friends', 'me');
  assert not exists (select 1 from public.penkki_hall_of_fame() where is_me), 'piilotus poistaa vahvistuksen';
end $$;

set local role anon;
do $$
begin
  begin
    perform public.penkki_hall_of_fame();
    assert false, 'kirjautumaton ei näe listaa';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
