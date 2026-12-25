-- Testaa arvion ja merkit kaikkien käyttäjien Hall of Famessa. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_hof_details.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b', 'c']) w;

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
-- Tallentaa a:n valinnat ja lähettää tulokset uudelleen kuten sovellus.
create function pg_temp.share(p_max text, p_records text) returns void language plpgsql as $$
begin
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'all', 'all', p_max, 'me', p_records);
  perform public.penkki_save_stats(200, 210);
  perform public.penkki_save_records(array['kg100', 'growth10x3', 'body', 'streak4', 'challenge', 'confirmed'], '2026-12-01', 2.5);
end;
$$;

set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  linkki uuid;
  r record;
begin
  perform pg_temp.share('friends', 'friends');
  select token into linkki from public.penkki_invite();
  perform pg_temp.login('b');
  perform public.penkki_save_profile('Bea', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_accept_invite(linkki);
  assert public.penkki_confirm_lift(a, 200) = 'ok', 'kaveri vahvistaa';

  perform pg_temp.login('c');
  perform public.penkki_save_profile('Cee', null, 'friends', 'friends', 'friends', 'me');
  select * into strict r from public.penkki_hall_of_fame() where lift = 200;
  assert r.max is null and r.badges = '{}', 'kavereille jaettu ei näy kaikille';

  perform pg_temp.share('all', 'friends');
  perform pg_temp.login('c');
  select * into strict r from public.penkki_hall_of_fame() where lift = 200;
  assert r.max = 210 and r.badges = '{}', 'arvio näkyy ilman merkkejä';

  perform pg_temp.share('all', 'all');
  perform pg_temp.login('c');
  select * into strict r from public.penkki_hall_of_fame() where lift = 200;
  assert r.badges = array['kg100', 'growth10x3', 'streak4', 'challenge', 'confirmed'], 'merkit näkyvät ilman oman painon merkkiä';

  perform pg_temp.share('friends', 'all');
  perform pg_temp.login('c');
  select * into strict r from public.penkki_hall_of_fame() where lift = 200;
  assert r.max is null and r.badges = array['streak4', 'confirmed'], 'merkit eivät paljasta arviota, joka näkyy vain kavereille';
  perform pg_temp.login('b');
  select * into strict r from public.penkki_friends();
  assert r.max = 210 and 'kg100' = any (r.badges) and r.record_date = '2026-12-01', 'kaveri näkee kaiken, kun valinta on Kaikki';

  perform pg_temp.share('me', 'me');
  perform pg_temp.login('c');
  select * into strict r from public.penkki_hall_of_fame() where lift = 200;
  assert r.max is null and r.badges = '{}', 'piilotettu ei näy';

  perform pg_temp.login('a');
  begin
    perform public.penkki_save_profile('Antti', null, 'all', 'all', 'all', 'me', 'muu');
    raise exception using errcode = 'P0004', message = 'tuntematon valinta ei saa kelvata';
  exception when check_violation then null;
  end;
end $$;

set local role anon;
do $$
begin
  perform public.penkki_hall_of_fame();
  raise exception using errcode = 'P0004', message = 'kirjautumaton ei näe listaa';
exception when insufficient_privilege then null;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
