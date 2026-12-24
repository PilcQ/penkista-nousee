-- Testaa kaverin viimeisimmän treenipäivän. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_last_day.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b', 'c']) w;

create function pg_temp.uid(who text) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000' || who)::uuid $$;
create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(who), 'role', 'authenticated')::text, true);
$$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Helsinki')::date $$;
-- Kirjaa treenin päivälle tänään - p_ago. p_late: montako päivää myöhemmin se tallennettiin laitteelle.
create function pg_temp.train(who text, p_id text, p_ago integer default 0, p_late integer default 0, p_more jsonb default '{}') returns void language plpgsql as $$
begin
  perform pg_temp.login(who);
  perform public.penkki_sync_workouts(pg_temp.uid(who), 0, jsonb_build_array(jsonb_build_object(
    'id', p_id, 'date', to_char(pg_temp.today() - p_ago, 'YYYY-MM-DD'),
    'createdAt', extract(epoch from (pg_temp.today() - p_ago + p_late + time '12:00') at time zone 'Europe/Helsinki') * 1000) || p_more), '{}', '{}');
end;
$$;
create function pg_temp.befriend(who text, other text) returns void language plpgsql as $$
declare kutsu uuid;
begin
  perform pg_temp.login(who);
  select token into kutsu from public.penkki_invite();
  perform pg_temp.login(other);
  assert public.penkki_accept_invite(kutsu) = 'ok', 'kaveruus';
end;
$$;

-- Kuinka monta päivää sitten who treenasi other-käyttäjän kaverilistan mukaan. null, jos päivää ei näy.
create function pg_temp.seen(other text, who text) returns integer language plpgsql as $$
begin
  perform pg_temp.login(other);
  return (select pg_temp.today() - last_day::date from public.penkki_friends() where id = pg_temp.uid(who));
end;
$$;

set local role authenticated;
do $$
begin
  perform pg_temp.login('a');
  perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'friends');
  assert (select vis_last_day from public.penkki_my_profile()) = 'friends', 'valinta tallentuu';
  perform pg_temp.login('b');
  perform public.penkki_save_profile('b', null, 'friends', 'friends', 'friends', 'me', 'friends');
  assert (select vis_last_day from public.penkki_my_profile()) = 'me', 'vanhalla sovellusversiolla tehty tili ei näytä päivää';
  perform pg_temp.login('c');
  perform public.penkki_save_profile('c', null, 'friends', 'friends', 'friends', 'me', 'friends', true, 'friends');
  perform pg_temp.befriend('a', 'b');

  assert pg_temp.seen('b', 'a') is null, 'ei vielä treenejä';
  perform pg_temp.train('a', 'a1', 9, 9);
  assert pg_temp.seen('b', 'a') = 9, 'jälkikäteen kirjattu treeni näkyy omalla päivällään, vaikka tulokset ovat piilossa';
  perform pg_temp.train('a', 'a2', 3);
  perform pg_temp.train('a', 'a3', 5);
  assert pg_temp.seen('b', 'a') = 3, 'viimeisin päivä, ei viimeksi kirjattu';

  perform pg_temp.train('a', 'a4', 1, 0, '{"kind": "care"}');
  perform pg_temp.train('a', 'a5', -1);
  perform pg_temp.train('a', 'a6', 0, 0, '{"date": "huomenna"}');
  perform pg_temp.train('a', 'a7', 0, 0, '{"date": {"x": 1}}');
  assert pg_temp.seen('b', 'a') = 3, 'huolto, tuleva päivä ja virheellinen päivä ohitetaan';

  perform pg_temp.login('a');
  perform public.penkki_sync_workouts(pg_temp.uid('a'), 0, '[]', array['a2'], '{}');
  assert pg_temp.seen('b', 'a') = 5, 'poistettu treeni ei näy';

  perform pg_temp.login('c');
  assert not exists (select 1 from public.penkki_friends()), 'muu kuin kaveri ei näe mitään';

  perform pg_temp.train('b', 'b1');
  assert pg_temp.seen('a', 'b') is null, 'piilotettu päivä ei näy';
  perform pg_temp.login('a');
  assert (select friends_today = 1 from public.penkki_my_profile()), 'yhteistreeneissä kerrotaan silti määrä';

  perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'me');
  assert pg_temp.seen('b', 'a') is null, 'valinnan voi ottaa pois';
  perform pg_temp.login('a');
  perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true);
  assert (select vis_last_day from public.penkki_my_profile()) = 'me', 'vanha sovellusversio ei muuta valintaa';

  begin
    perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'all');
    raise exception using errcode = 'P0004', message = 'tuntematon valinta ei saa kelvata';
  exception when check_violation then null;
  end;
  begin
    perform penkki.last_day(pg_temp.uid('b'));
    raise exception using errcode = 'P0004', message = 'apufunktiota ei saa päästä kutsumaan suoraan';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
