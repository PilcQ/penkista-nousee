-- Testaa vahvistuspyynnön rajaamisen valituille kavereille. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_asked_friends.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous) values
  ('00000000-0000-4000-8000-00000000000a', false, false),
  ('00000000-0000-4000-8000-00000000000b', false, false),
  ('00000000-0000-4000-8000-00000000000c', false, false),
  ('00000000-0000-4000-8000-00000000000d', false, false);

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  b constant uuid := '00000000-0000-4000-8000-00000000000b';
  c constant uuid := '00000000-0000-4000-8000-00000000000c';
  d constant uuid := '00000000-0000-4000-8000-00000000000d';
  linkki uuid;
begin
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_save_stats(100, 110);
  select token into linkki from public.penkki_invite();
  perform pg_temp.login('b');
  perform public.penkki_save_profile('Bea', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_accept_invite(linkki);
  assert (select asks_me from public.penkki_friends()), 'ilman valintaa pyydetään kaikilta';
  perform pg_temp.login('c');
  perform public.penkki_save_profile('Cee', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_accept_invite(linkki);
  assert (select asks_me from public.penkki_friends()), 'ilman valintaa pyydetään kaikilta';

  perform pg_temp.login('a');
  assert (select not ask_chosen and ask_open from public.penkki_my_profile()), 'oletus on kaikki';
  perform public.penkki_ask_friends(array[b, d]);
  assert (select ask_chosen and ask_open from public.penkki_my_profile()), 'valinta tallentuu';
  assert (select array_agg(id) from public.penkki_friends() where is_asked) = array[b], 'vieras ohitetaan';

  perform pg_temp.login('c');
  assert (select not asks_me and lift = 100 from public.penkki_friends()), 'muu kaveri näkee tuloksen ilman pyyntöä';
  assert public.penkki_confirm_lift(a, 100) = 'changed', 'muu kaveri ei voi vahvistaa';
  assert public.penkki_decline_lift(a, 100) = 'changed', 'muu kaveri ei voi kieltäytyä';

  perform pg_temp.login('b');
  assert (select asks_me and not is_asked from public.penkki_friends()), 'valittu näkee pyynnön';
  assert public.penkki_decline_lift(a, 100) = 'ok', 'valittu voi kieltäytyä';
  perform pg_temp.login('a');
  assert (select ask_chosen and not ask_open from public.penkki_my_profile()), 'kukaan valittu ei ole vastaamassa';
  perform public.penkki_ask_friends(array[b, c]);
  assert (select ask_open from public.penkki_my_profile()), 'uusi valittu voi vastata';
  perform public.penkki_ask_friends(array[c]);
  perform pg_temp.login('c');
  assert public.penkki_confirm_lift(a, 100) = 'ok', 'uusi valittu vahvistaa';
  assert (select not asks_me from public.penkki_friends()), 'vahvistettua ei pyydetä';

  -- valinta jää voimaan uudelle nostolle, ja valitun poistuminen ei avaa pyyntöä kaikille
  perform pg_temp.login('a');
  perform public.penkki_save_stats(110, 120);
  perform pg_temp.login('b');
  assert (select not asks_me from public.penkki_friends()), 'valinta jää voimaan';
  perform pg_temp.login('c');
  perform public.penkki_remove_friend(a);
  perform pg_temp.login('b');
  assert (select not asks_me from public.penkki_friends()), 'pyyntö ei laajene itsestään';
  perform pg_temp.login('a');
  assert (select ask_chosen and not ask_open from public.penkki_my_profile()), 'nostaja saa valita uudelleen';
  perform public.penkki_ask_friends('{}');
  assert (select not ask_chosen and ask_open from public.penkki_my_profile()), 'tyhjä valinta on kaikki';
  perform pg_temp.login('b');
  assert public.penkki_confirm_lift(a, 110) = 'ok', 'kaikki voivat taas vahvistaa';
end $$;

set local role anon;
do $$
begin
  begin
    perform public.penkki_ask_friends('{}');
    assert false, 'kirjautumaton ei voi valita';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
