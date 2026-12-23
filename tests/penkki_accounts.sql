-- Testaa migraation supabase/migrations/*penkki_accounts.sql. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatio on: psql -v ON_ERROR_STOP=1 -f tests/penkki_accounts.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous) values
  ('00000000-0000-4000-8000-00000000000a', false, false),
  ('00000000-0000-4000-8000-00000000000b', false, false),
  ('00000000-0000-4000-8000-00000000000c', false, false);

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create temp table t (token uuid);
grant all on t to authenticated, anon;

set local role authenticated;
do $$
declare r record; n int;
begin
  perform pg_temp.login('a');
  assert (select count(*) from public.penkki_my_profile()) = 0, 'profiilia ei ole alussa';
  assert (select count(*) from public.penkki_invite()) = 0, 'kutsu vaatii profiilin';
  perform public.penkki_save_profile(' Antti ', ' Riihimäki ', 'friends', 'friends', 'me', 'me');
  perform public.penkki_save_stats(100, 116.7);
  insert into t select token from public.penkki_invite();
  assert (select token from public.penkki_invite()) = (select token from t), 'linkki pysyy samana';
  assert public.penkki_accept_invite((select token from t)) = 'own', 'oma linkki';

  perform pg_temp.login('b');
  assert public.penkki_accept_invite((select token from t)) = 'no_profile', 'lempinimi ensin';
  perform public.penkki_save_profile('Bea', '', 'me', 'all', 'friends', 'friends');
  perform public.penkki_save_stats(60, 70);
  assert (select count(*) from public.penkki_friends()) = 0, 'ei kavereita ennen kutsua';
  assert public.penkki_accept_invite((select token from t)) = 'ok', 'kutsu hyväksytään';
  assert public.penkki_accept_invite((select token from t)) = 'ok', 'toinen kerta ei haittaa';
  select * into r from public.penkki_friends();
  assert r.nickname = 'Antti' and r.lift = 100, 'sallitut tiedot näkyvät';
  assert r.max is null and r.city is null, 'piilotetut tiedot eivät näy';

  perform pg_temp.login('a');
  select * into r from public.penkki_friends();
  assert r.nickname is null and r.city is null and r.lift = 60 and r.max = 70, 'näkyvyys toiseen suuntaan';

  perform pg_temp.login('c');
  perform public.penkki_save_profile('Cee', null, 'friends', 'friends', 'friends', 'me');
  assert (select count(*) from public.penkki_friends()) = 0, 'ulkopuolinen ei näe ketään';
  perform public.penkki_remove_friend('00000000-0000-4000-8000-00000000000a');

  perform pg_temp.login('a');
  assert (select count(*) from public.penkki_friends()) = 1, 'ulkopuolinen ei voi poistaa kaveruutta';
  perform public.penkki_remove_friend('00000000-0000-4000-8000-00000000000b');
  assert (select count(*) from public.penkki_friends()) = 0, 'kaveri poistettu';

  perform pg_temp.login('b');
  assert public.penkki_accept_invite((select token from t)) = 'expired', 'poistettu ei palaa vanhalla linkillä';
  begin
    perform public.penkki_save_profile('  ', null, 'me', 'me', 'me', 'me');
    assert false, 'tyhjä lempinimi hylätään';
  exception when check_violation then null; end;
  begin
    perform public.penkki_save_profile('Bea', null, 'kaikki', 'me', 'me', 'me');
    assert false, 'tuntematon näkyvyys hylätään';
  exception when check_violation then null; end;
  begin
    execute 'select 1 from penkki.profiles';
    assert false, 'tauluihin ei pääse suoraan';
  exception when insufficient_privilege then null; end;

  perform pg_temp.login('a');
  update t set token = (select token from public.penkki_invite());
end $$;

set local role anon;
do $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  assert (select nickname from public.penkki_invite_info((select token from t))) = 'Antti', 'kutsusivu näyttää kutsujan';
  assert (select count(*) from public.penkki_invite_info(gen_random_uuid())) = 0, 'väärä linkki';
  begin
    perform public.penkki_friends();
    assert false, 'kirjautumaton ei pääse kavereihin';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$
begin
  assert (select max is null and lift = 100 from penkki.profiles where nickname = 'Antti'), 'yksityistä tulosta ei tallenneta';
  update penkki.invites set expires_at = now() - interval '1 day';
  assert (select count(*) from public.penkki_invite_info((select token from t))) = 0, 'vanhentunut linkki';
  perform pg_temp.login('a');
  assert (select token from public.penkki_invite()) <> (select token from t), 'vanhentunut linkki uusitaan';
  perform public.penkki_delete_account();
  assert (select count(*) from auth.users where id::text like '00000000-0000-4000-8000-%') = 2, 'vain oma tili poistuu';
  assert (select count(*) from penkki.profiles where nickname = 'Antti') = 0, 'profiili poistuu tilin mukana';
  assert (select count(*) from penkki.invites where user_id = '00000000-0000-4000-8000-00000000000a') = 0, 'linkki poistuu';
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
