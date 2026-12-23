-- Testaa treenien synkronoinnin. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_workouts.sql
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
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  b constant uuid := '00000000-0000-4000-8000-00000000000b';
  r jsonb;
begin
  perform pg_temp.login('a');
  assert public.penkki_sync_workouts(a, 0, '[]', '{}', '{}') = '{"seq": 0, "rows": [], "profile": {}}', 'alussa tyhjä, ei vaadi lempinimeä';
  r := public.penkki_sync_workouts(a, 0, '[{"id":"t1","note":"eka"},{"id":"t2"}]', '{}', '{}');
  assert r ->> 'seq' = '1' and jsonb_array_length(r -> 'rows') = 2, 'lisäys kuitataan';
  r := public.penkki_sync_workouts(a, 0, '[]', '{}', '{}');
  assert r ->> 'seq' = '1' and jsonb_array_length(r -> 'rows') = 2, 'toinen laite saa treenit';
  assert public.penkki_sync_workouts(a, 1, '[]', '{}', '{}') -> 'rows' = '[]', 'vain uudet muutokset haetaan';
  r := public.penkki_sync_workouts(a, 1, '[{"id":"t1","note":"eka"}]', '{}', '{}');
  assert jsonb_array_length(r -> 'rows') = 1, 'sama treeni kuitataan mutta ei monistu';

  perform pg_temp.login('b');
  assert public.penkki_sync_workouts(b, 0, '[]', '{}', '{}') -> 'rows' = '[]', 'toisen treenit eivät näy';
  perform public.penkki_sync_workouts(b, 0, '[{"id":"t1","note":"bean"}]', '{t2}', '{}');
  begin
    perform public.penkki_sync_workouts(a, 0, '[]', '{}', '{}');
    assert false, 'väärälle tilille ei synkronoida';
  exception when insufficient_privilege then null; end;

  perform pg_temp.login('a');
  r := public.penkki_sync_workouts(a, 0, '[]', '{}', '{}');
  assert jsonb_path_exists(r, '$.rows[*] ? (@.id == "t1" && @.data.note == "eka")'), 'toinen käyttäjä ei muuta treeniä';
  assert jsonb_path_exists(r, '$.rows[*] ? (@.id == "t2" && @.data != null)'), 'toinen käyttäjä ei poista treeniä';

  r := public.penkki_sync_workouts(a, 2, '[]', '{t1}', '{}');
  assert r -> 'rows' = '[{"id": "t1", "data": null}]', 'poistosta jää vain tunniste';
  r := public.penkki_sync_workouts(a, 2, '[{"id":"t1","note":"eka"}]', '{}', '{}');
  assert r -> 'rows' = '[{"id": "t1", "data": null}]', 'poistettu ei palaa toiselta laitteelta';

  r := public.penkki_sync_workouts(a, 99, jsonb_build_array(jsonb_build_object('id', 'iso', 'note', repeat('x', 17000)), '{"id":"t3"}'::jsonb), '{}', '{}');
  assert r -> 'rows' = '[{"id": "t3", "data": {"id": "t3"}}]', 'liian suurta ei kuitata, muut tallentuvat';

  -- Omat tiedot: kentän uusin muutos voittaa.
  r := public.penkki_sync_workouts(a, 99, '[]', '{}', '{"name":{"value":"Antti","at":0},"bodyWeight":{"value":80,"at":10},"muu":{"value":1,"at":1}}') -> 'profile';
  assert r = '{"name": {"value": "Antti", "at": 0}, "bodyWeight": {"value": 80, "at": 10}}', 'tuntematonta kenttää ei tallenneta';
  r := public.penkki_sync_workouts(a, 99, '[]', '{}', '{"name":{"value":"Toinen","at":0},"bodyWeight":{"value":82,"at":20},"sex":{"value":"male","at":0}}') -> 'profile';
  assert r #>> '{name,value}' = 'Antti' and r #>> '{bodyWeight,value}' = '82' and r #>> '{sex,value}' = 'male', 'uusin voittaa, muut säilyvät';
  r := public.penkki_sync_workouts(a, 99, '[]', '{}', '{"name":{"value":"Tulevaisuus","at":9e15}}') -> 'profile';
  assert (r #>> '{name,at}')::numeric <= extract(epoch from now()) * 1000, 'edellä käyvä kello rajataan';
  perform pg_temp.login('b');
  assert public.penkki_sync_workouts(b, 99, '[]', '{}', '{}') -> 'profile' = '{}', 'toisen tiedot eivät näy';
  perform pg_temp.login('a');

  begin
    execute 'select 1 from penkki.workouts';
    assert false, 'tauluun ei pääse suoraan';
  exception when insufficient_privilege then null; end;
  perform public.penkki_delete_account();
end $$;

set local role anon;
do $$
begin
  begin
    perform public.penkki_sync_workouts(null, 0, '[]', '{}', '{}');
    assert false, 'kirjautumaton ei pääse treeneihin';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$
begin
  assert (select count(*) from penkki.workouts where user_id = '00000000-0000-4000-8000-00000000000a') = 0, 'treenit poistuvat tilin mukana';
  assert (select count(*) from penkki.workouts where user_id = '00000000-0000-4000-8000-00000000000b') = 2, 'muiden treenit säilyvät';
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
