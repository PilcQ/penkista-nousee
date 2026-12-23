-- Testaa kaverikoodit. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_friend_codes.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous) values
  ('00000000-0000-4000-8000-00000000000a', false, false),
  ('00000000-0000-4000-8000-00000000000b', false, false);

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
do $$
declare koodi text;
begin
  perform pg_temp.login('a');
  assert (select count(*) from public.penkki_code()) = 0, 'koodi vaatii profiilin';
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me');
  select code into koodi from public.penkki_code();
  assert koodi ~ '^[A-HJKMNP-Z2-9]{6}$', 'koodin muoto';
  assert (select code from public.penkki_code()) = koodi, 'koodi pysyy samana';
  assert public.penkki_accept_code(koodi) = 'own', 'oma koodi';

  perform pg_temp.login('b');
  assert public.penkki_accept_code(koodi) = 'no_profile', 'lempinimi ensin';
  perform public.penkki_save_profile('Bea', null, 'friends', 'friends', 'friends', 'me');
  assert public.penkki_accept_code('000000') = 'expired', 'väärä koodi';
  assert public.penkki_accept_code(lower(left(koodi, 3) || ' ' || right(koodi, 3))) = 'ok', 'pienet kirjaimet ja väli käyvät';
  assert (select nickname from public.penkki_friends()) = 'Antti', 'kaveruus syntyi';

  perform pg_temp.login('a');
  perform public.penkki_remove_friend('00000000-0000-4000-8000-00000000000b');
  perform pg_temp.login('b');
  assert public.penkki_accept_code(koodi) = 'expired', 'poisto mitätöi koodin';

  for i in 3..10 loop perform public.penkki_accept_code('000000'); end loop;
  perform pg_temp.login('a');
  select code into koodi from public.penkki_code();
  perform pg_temp.login('b');
  assert public.penkki_accept_code(koodi) = 'too_many', 'arvailu estetään';
end $$;

reset role;
update penkki.profiles set code_fails_since = now() - interval '16 minutes';
do $$
begin
  perform pg_temp.login('b');
  assert public.penkki_accept_code('000000') = 'expired', 'esto päättyy 15 minuutissa';
  update penkki.codes set expires_at = now() - interval '1 minute';
  assert public.penkki_accept_code((select code from penkki.codes)) = 'expired', 'vanhentunut koodi';
end $$;

set local role anon;
do $$
begin
  begin
    perform public.penkki_accept_code('000000');
    assert false, 'kirjautumaton ei voi käyttää koodia';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
