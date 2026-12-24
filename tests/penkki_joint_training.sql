-- Testaa merkit yhteisistä treenipäivistä. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_joint_training.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b', 'c', 'd', 'e']) w;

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
create function pg_temp.joint(who text) returns text language plpgsql as $$
begin
  perform pg_temp.login(who);
  return (select concat_ws(' ', awards -> 'pair' ->> 'count', awards -> 'trio' ->> 'count', awards -> 'quad' ->> 'count')
    || '/' || friends_today from public.penkki_my_profile());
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

set local role authenticated;
do $$
declare w text;
begin
  foreach w in array array['a', 'b', 'c', 'd', 'e'] loop
    perform pg_temp.login(w);
    perform public.penkki_save_profile(w, null, 'friends', 'friends', 'friends', 'me', 'friends');
    assert (select joint from public.penkki_my_profile()), 'valinta on valmiiksi päällä';
  end loop;
  perform pg_temp.befriend('a', 'b');
  perform pg_temp.befriend('a', 'c');
  perform pg_temp.befriend('a', 'd');

  perform pg_temp.train('b', 'b1');
  assert pg_temp.joint('b') = '/0', 'yksin ei saa merkkiä';
  assert pg_temp.joint('a') = '/1', 'kaveri on treenannut tänään';
  assert pg_temp.joint('c') = '/0', 'kaverin kaveria ei lasketa';
  perform pg_temp.train('a', 'a1');
  assert pg_temp.joint('a') = '1/1' and pg_temp.joint('b') = '1/1', 'molemmat saavat merkin, myös ensimmäinen';
  perform pg_temp.train('a', 'a2');
  assert pg_temp.joint('a') = '1/1', 'toinen treeni samana päivänä ei tuo toista merkkiä';

  perform pg_temp.train('c', 'c1');
  assert (select awards -> 'trio' ->> 'count' = '1' and awards -> 'pair' is null from (select pg_temp.login('a')) x, public.penkki_my_profile()), 'päivästä tulee yksi merkki suurimman porukan mukaan';
  assert (select awards -> 'pair' ->> 'count' = '1' from (select pg_temp.login('c')) x, public.penkki_my_profile()), 'kolmannella on yksi treenannut kaveri';
  perform pg_temp.train('d', 'd1');
  assert (select awards -> 'quad' ->> 'count' = '1' and awards -> 'trio' is null from (select pg_temp.login('a')) x, public.penkki_my_profile()), 'neljä';

  -- merkki säilyy, kun kaveri tai treeni poistuu
  perform public.penkki_remove_friend(pg_temp.uid('d'));
  perform public.penkki_sync_workouts(pg_temp.uid('a'), 0, '[]', array['a1', 'a2'], '{}');
  assert (select awards -> 'quad' ->> 'count' = '1' and friends_today = 2 from public.penkki_my_profile()), 'merkki säilyy';

  -- eilinen: kirjattu seuraavana päivänä kelpaa, kahden päivän päästä ei
  perform pg_temp.train('a', 'a3', 2, 0);
  perform pg_temp.train('b', 'b3', 2, 2);
  assert pg_temp.joint('b') = '1/0', 'liian myöhään kirjattu ei kelpaa';
  perform pg_temp.train('b', 'b4', 2, 1);
  assert pg_temp.joint('b') = '2/0', 'seuraavana päivänä kirjattu kelpaa, ja numero kasvaa';

  -- ilman verkkoa kirjattu saa tulla viikon sisällä
  perform pg_temp.train('a', 'a5', 7);
  perform pg_temp.train('b', 'b5', 7);
  assert pg_temp.joint('b') = '3/0', 'viikon vanha kelpaa';
  perform pg_temp.train('a', 'a6', 8);
  perform pg_temp.train('b', 'b6', 8);
  assert pg_temp.joint('b') = '3/0', 'vanhempi ei';

  -- huolto ja virheelliset arvot
  perform pg_temp.train('a', 'a7', 3);
  perform pg_temp.train('b', 'b7', 3, 0, '{"kind": "care"}');
  perform pg_temp.train('b', 'b8', 3, 0, '{"createdAt": "eilen"}');
  perform pg_temp.train('b', 'b9', 3, 0, '{"createdAt": 1e300}');
  perform pg_temp.train('b', 'b10', 3, 0, '{"date": "2026-02-31"}');
  perform pg_temp.train('b', 'b11', 3, 0, '{"date": {"x": 1}, "createdAt": null}');
  assert pg_temp.joint('b') = '3/0', 'ne eivät tuo merkkiä eivätkä kaada tallennusta';

  -- valinta pois päältä
  perform pg_temp.login('b');
  perform public.penkki_save_profile('b', null, 'friends', 'friends', 'friends', 'me', 'friends', false);
  perform public.penkki_save_profile('b', null, 'friends', 'friends', 'friends', 'me');
  assert (select not joint from public.penkki_my_profile()), 'vanha sovellusversio ei muuta valintaa';
  perform pg_temp.train('b', 'b12', 3);
  assert pg_temp.joint('b') = '3/0', 'pois jäänyt ei saa uusia merkkejä, mutta vanhat säilyvät';
  assert pg_temp.joint('a') like '%/1', 'pois jäänyttä ei lasketa';

  -- kaveriksi vasta yhteisen treenin jälkeen
  perform pg_temp.train('e', 'e1');
  assert pg_temp.joint('e') = '/0', 'ei vielä kavereita';
  perform pg_temp.befriend('e', 'c');
  assert pg_temp.joint('e') = '1/1', 'yhteinen treeni samalta päivältä lasketaan';

  begin
    perform 1 from penkki.joint_days;
    raise exception using errcode = 'P0004', message = 'tauluun ei saa päästä suoraan';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.login('e');
  perform public.penkki_delete_account();
end $$;
reset role;
do $$ begin assert not exists (select 1 from penkki.joint_days where user_id = pg_temp.uid('e')), 'päivät poistuvat tilin mukana'; end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
