-- Testaa, ettei tilin poisto poista MukiMuistin mukeja. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa ovat myös MukiMuistin migraatiot: psql -v ON_ERROR_STOP=1 -f tests/penkki_delete_account.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous) values
  ('00000000-0000-4000-8000-00000000000a', false, false),
  ('00000000-0000-4000-8000-00000000000b', false, false);
insert into auth.sessions (id, user_id) values
  (gen_random_uuid(), '00000000-0000-4000-8000-00000000000a'),
  (gen_random_uuid(), '00000000-0000-4000-8000-00000000000b');
insert into mukimuisti.accounts (user_id, seq) values ('00000000-0000-4000-8000-00000000000a', 1);
insert into mukimuisti.mugs (user_id, id, data, at, seq) values ('00000000-0000-4000-8000-00000000000a', 'm1', '{"name":"Muki"}', 1, 1);
insert into penkki.profiles (user_id, nickname) values
  ('00000000-0000-4000-8000-00000000000a', 'Antti'), ('00000000-0000-4000-8000-00000000000b', 'Bertta');
insert into penkki.friendships (user_a, user_b) values ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b');

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
do $$
begin
  perform pg_temp.login('a');
  perform public.penkki_sync_workouts('00000000-0000-4000-8000-00000000000a', 0, '[{"id":"t1"}]', '{}', '{}');
  perform public.penkki_delete_account();
end $$;

reset role;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  b constant uuid := '00000000-0000-4000-8000-00000000000b';
begin
  assert not exists (select 1 from penkki.profiles where user_id = a), 'profiili poistuu';
  assert not exists (select 1 from penkki.workouts where user_id = a), 'treenit poistuvat';
  assert not exists (select 1 from penkki.friendships where user_a = a), 'kaverit poistuvat';
  assert exists (select 1 from auth.users where id = a), 'yhteinen kirjautumistili säilyy';
  assert exists (select 1 from mukimuisti.mugs where user_id = a and data is not null), 'mukit säilyvät';
  assert not exists (select 1 from auth.sessions where user_id = a), 'muut laitteet kirjautuvat ulos';
  assert exists (select 1 from penkki.profiles where user_id = b), 'toinen käyttäjä säilyy';
  assert exists (select 1 from auth.sessions where user_id = b), 'toisen istunto säilyy';
end $$;

set local role authenticated;
do $$
begin
  perform pg_temp.login('b');
  perform public.penkki_delete_account();
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-00000000000b'), 'pelkkä Penkistä Nousee -tili poistuu kokonaan';
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
