-- Testaa ilmoitusten valinnan ja lähetysjonon. Kaikki perutaan lopuksi (rollback), eikä mitään lähetetä.
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_push.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b', 'c']) w;

create function pg_temp.uid(who text) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000' || who)::uuid $$;
create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(who), 'role', 'authenticated')::text, true);
$$;
create function pg_temp.device(who text, p_name text default 'x') returns void language plpgsql as $$
begin
  perform pg_temp.login(who);
  perform public.penkki_save_push('https://web.push.apple.com/' || who || p_name, repeat('p', 87), repeat('a', 22));
end;
$$;
create function pg_temp.train(who text, p_date text) returns void language plpgsql as $$
begin
  perform pg_temp.login(who);
  perform public.penkki_sync_workouts(pg_temp.uid(who), 0, jsonb_build_array(jsonb_build_object('id', 't' || p_date, 'date', p_date)), '{}', '{}');
end;
$$;
create function pg_temp.at(p_time text) returns timestamptz language sql as $$ select p_time::timestamp at time zone 'Europe/Helsinki' $$;
-- Tämän päivän ilmoitusten avaimet, kun kaikkien päivän ilmoitukset valitaan uudelleen.
create function pg_temp.daily(who text, p_day date) returns text language plpgsql as $$
begin
  perform penkki.queue_daily(p_day);
  return (select string_agg(key, ', ') from penkki.pushes where user_id = pg_temp.uid(who) and done_at is null);
end;
$$;
create function pg_temp.sent() returns void language sql as $$ update penkki.pushes set done_at = now() where done_at is null $$;

do $$
declare
  kutsu uuid;
  noon constant timestamptz := pg_temp.at(((now() at time zone 'Europe/Helsinki')::date + 1) || ' 12:00');   -- luontihetken jälkeen, alle 24 h tai vähän yli
  n integer;
  r record;
begin
  -- Oletukset ja laitteet
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Aada', null, 'friends', 'friends', 'friends', 'me', 'friends');
  assert (select kinds from public.penkki_push_settings()) = '{year,break,friends,day}', 'kaikki ovat valmiiksi päällä';
  perform pg_temp.login('b');
  perform public.penkki_save_profile('Bert', null, 'friends', 'friends', 'friends', 'me', 'friends');
  select token into kutsu from public.penkki_invite();
  perform pg_temp.login('a');
  perform public.penkki_accept_invite(kutsu);
  begin
    perform public.penkki_save_push('https://example.com/x', repeat('p', 87), repeat('a', 22));
    raise exception using errcode = 'P0004', message = 'tuntematon osoite ei saa kelvata';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.penkki_save_push_kinds('{year,muu}');
    raise exception using errcode = 'P0004', message = 'tuntematon valinta ei saa kelvata';
  exception when check_violation then null;
  end;

  -- Ilman laitetta ei jonoteta mitään
  perform pg_temp.train('a', '2030-01-01');   -- tuleva päivä ohitetaan
  perform public.penkki_save_stats(100, 110);
  assert not exists (select 1 from penkki.pushes), 'ei laitetta, ei ilmoitusta';

  -- Pyyntö lähtee 2 minuutin kuluttua, kerran samasta nostosta
  perform pg_temp.device('b');
  perform pg_temp.device('b', 'y');
  perform pg_temp.login('a');
  perform public.penkki_save_stats(102.5, 112);
  perform public.penkki_save_stats(102.5, 113);
  assert (select count(*) from penkki.pushes) = 1, 'sama nosto ilmoitetaan kerran';
  update penkki.pushes set created_at = noon - interval '1 minute';
  assert not exists (select 1 from penkki.claim_pushes(noon)), 'odottaa 2 minuuttia';
  update penkki.pushes set created_at = noon - interval '3 minutes';
  assert not exists (select 1 from penkki.claim_pushes(noon + interval '10 hours')), 'yöllä ei lähetetä';
  select count(*) into n from penkki.claim_pushes(noon) where title = 'Aada pyytää vahvistusta' and body like '%102,5 kg%' and url = '#kaverit';
  assert n = 2, 'pyyntö molemmille laitteille';
  assert not exists (select 1 from penkki.claim_pushes(noon)), 'samaa ei oteta kahdesti';
  assert (select count(*) from penkki.claim_pushes(noon + interval '6 minutes')) = 2, 'kesken jäänyt yritetään uudelleen';
  perform penkki.claim_pushes(noon + interval '12 minutes');
  assert not exists (select 1 from penkki.claim_pushes(noon + interval '18 minutes')), 'enintään kolme yritystä';
  perform pg_temp.sent();

  -- Korjattu nosto ja vahvistettu nosto eivät ilmoita
  perform public.penkki_save_stats(150, 150);
  perform public.penkki_save_stats(105, 115);
  update penkki.pushes set created_at = noon - interval '3 minutes' where done_at is null;
  select count(*), min(body) as body into r from penkki.claim_pushes(noon);
  assert r.count = 2 and r.body like '%105 kg%', 'vain korjattu nosto';
  perform pg_temp.sent();
  perform public.penkki_save_stats(107.5, 117);
  perform pg_temp.login('b');
  perform public.penkki_confirm_lift(pg_temp.uid('a'), 107.5);
  update penkki.pushes set created_at = noon - interval '3 minutes' where done_at is null;
  assert not exists (select 1 from penkki.claim_pushes(noon)), 'jo vahvistettu nosto';
  assert not exists (select 1 from penkki.pushes where done_at is null), 'turha pyyntö poistuu';

  -- Tsemppi ja sen peruminen
  perform pg_temp.device('a');
  perform pg_temp.login('b');
  perform public.penkki_cheer(pg_temp.uid('a'), 107.5, '🔥');
  perform public.penkki_cheer(pg_temp.uid('a'), 107.5, null);
  update penkki.pushes set created_at = noon - interval '3 minutes' where done_at is null;
  assert not exists (select 1 from penkki.claim_pushes(noon)), 'peruttu tsemppi ei ilmoita';
  perform public.penkki_cheer(pg_temp.uid('a'), 107.5, '💪');
  perform public.penkki_save_profile('Bert', null, 'me', 'friends', 'friends', 'me', 'friends');
  update penkki.pushes set created_at = noon - interval '3 minutes' where done_at is null;
  assert (select title from penkki.claim_pushes(noon)) = 'Kaverisi tsemppaa ennätystäsi: 💪 Vahva!', 'piilotettu lempinimi ei näy';
  perform pg_temp.sent();
  perform public.penkki_cheer(pg_temp.uid('a'), 107.5, '👏');
  assert not exists (select 1 from penkki.pushes where done_at is null), 'vaihdettu tsemppi ei ilmoita uudelleen';

  -- Pois valittu
  perform public.penkki_save_push_kinds('{year}');
  perform pg_temp.login('a');
  perform public.penkki_save_stats(110, 120);
  assert not exists (select 1 from penkki.pushes where done_at is null), 'kaverien viestit pois päältä';

  -- Valittu vahvistaja saa pyynnön, vaikka nosto on vanha
  perform pg_temp.login('b');
  perform public.penkki_save_push_kinds('{year,break,friends}');
  perform pg_temp.login('a');
  perform public.penkki_ask_friends(array[pg_temp.uid('b')]);
  assert (select key from penkki.pushes where done_at is null) = 'ask:' || pg_temp.uid('a') || ':110', 'pyyntö valitulle';
  perform pg_temp.sent();
end $$;

do $$
begin
  assert (select array_agg(day_from || ' ' || day_to order by day_from) from penkki.badge_days(2027) where name in ('Pääsiäismuna', 'Juhannusnosto'))
    = array['2027-03-26 2027-03-30', '2027-06-24 2027-06-26'], 'pääsiäinen ja juhannus 2027';
  assert (select day_from from penkki.badge_days(2030) where name = 'Pääsiäismuna') = '2030-04-19', 'pääsiäinen 2030';
  assert (select day_from || ' ' || day_to from penkki.badge_days(2027) where name = 'Ensi kerralla nousee') = '2027-10-13 2027-10-13', 'epäonnistumisen päivä';
  assert (select day_from || ' ' || day_to from penkki.badge_days(2027) where name = 'Ykkösnosto') = '2027-11-11 2027-11-11', 'sinkkujen päivä';
  assert (select count(*) from penkki.badge_days(2027)) = 14, 'merkkipäivien määrä';
end $$;

-- Päivän ilmoitukset. Treenipäivien raja on oikea tämä päivä, joten päivät lasketaan siitä taaksepäin.
delete from penkki.pushes;
do $$
declare
  today constant date := (now() at time zone 'Europe/Helsinki')::date;
  last constant date := today - 30;
begin
  perform pg_temp.train('b', (last)::text);
  perform pg_temp.train('b', '2026-02-31');   -- virheellinen päivä ei kaada muita; se on aiempi kuin viimeisin
  perform pg_temp.login('b');
  perform public.penkki_save_push_kinds('{break}');
  assert pg_temp.daily('b', last + 7) is null, 'viikon jälkeen ei vielä';
  assert pg_temp.daily('b', last + 8) = 'break8:' || last, '8 päivää';
  perform pg_temp.sent();
  assert pg_temp.daily('b', last + 9) is null, 'samasta tauosta kerran';
  assert pg_temp.daily('b', last + 21) = 'break21:' || last, '21 päivää';
  perform pg_temp.sent();
  assert pg_temp.daily('b', last + 40) is null, 'sen jälkeen ei enää';
end $$;

-- Penkkivuosi ja merkkipäivät kiinteinä päivinä: viimeisin treeni asetetaan suoraan.
create or replace function penkki.last_day(p_user uuid) returns text language sql stable as $$ select current_setting('test.last_day') $$;
delete from penkki.pushes;
do $$
begin
  perform pg_temp.login('b');
  perform public.penkki_save_push_kinds('{year,break,day}');
  perform set_config('test.last_day', '2026-12-10', true);
  assert pg_temp.daily('b', '2026-12-26') = 'break8:2026-12-10', 'ennen Penkkivuotta';
  delete from penkki.pushes;
  assert pg_temp.daily('b', '2026-12-27') = 'year:2026', 'Penkkivuosi menee tauon edelle, vain yksi';
  assert (select title from penkki.pushes where user_id = pg_temp.uid('b')) = '🎆 Penkkivuosi 2026 on valmis';
  perform pg_temp.sent();
  assert pg_temp.daily('b', '2026-12-28') = 'break8:2026-12-10', 'tauko seuraavana päivänä';
  delete from penkki.pushes where kind = 'break';
  assert pg_temp.daily('b', '2026-12-29') like 'day:Uuden vuoden startti:2026-12-30', 'uusivuosi alkaa huomenna';
  assert (select body from penkki.pushes where kind = 'day' and user_id = pg_temp.uid('b')) = 'Treenaa viimeistään 3.1., niin saat merkin.';
  delete from penkki.pushes;
  perform set_config('test.last_day', '2027-03-30', true);
  assert pg_temp.daily('b', '2027-03-31') = 'day:Ei aprillipila:2027-04-01', 'teemapäivä huomenna';
  delete from penkki.pushes;
  perform set_config('test.last_day', '2027-03-31', true);
  assert pg_temp.daily('b', '2027-03-31') is null, 'tänään treenannut lepää huomenna';
  perform set_config('test.last_day', '2025-12-30', true);
  assert pg_temp.daily('b', '2026-12-27') is null, 'ei treenejä tänä vuonna';
  perform set_config('test.last_day', '2026-02-31', true);
  assert pg_temp.daily('b', '2026-12-27') is null, 'virheellinen päivä ohitetaan';

  -- Ajastus valitsee päivän ilmoitukset kerran, klo 10 alkaen
  perform set_config('test.last_day', '2026-12-10', true);
  update penkki.push_config set daily_on = null, vapid_public = 'x';
  perform penkki.push_tick(pg_temp.at('2026-12-27 09:59'));
  assert not exists (select 1 from penkki.pushes), 'ei ennen kymmentä';
  perform penkki.push_tick(pg_temp.at('2026-12-27 10:00'));
  assert (select daily_on from penkki.push_config) = '2026-12-27' and exists (select 1 from penkki.pushes where key = 'year:2026');
end $$;

set local role authenticated;
do $$
begin
  perform pg_temp.login('c');
  begin
    perform public.penkki_save_push('https://web.push.apple.com/c', repeat('p', 87), repeat('a', 22));
    raise exception using errcode = 'P0004', message = 'laite vaatii profiilin';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.login('a');
  perform public.penkki_save_push('https://web.push.apple.com/bx', repeat('p', 87), repeat('a', 22));   -- sama laite, uusi käyttäjä
  perform pg_temp.login('b');
  perform public.penkki_delete_push('https://web.push.apple.com/ax');   -- toisen laite
  begin
    perform penkki.claim_pushes();
    raise exception using errcode = 'P0004', message = 'jonoon ei saa päästä';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  assert (select array_agg(endpoint order by endpoint) from penkki.push_devices where user_id = pg_temp.uid('a'))
    = array['https://web.push.apple.com/ax', 'https://web.push.apple.com/bx'], 'laite siirtyy uudelle käyttäjälle, toisen laitetta ei voi poistaa';
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
