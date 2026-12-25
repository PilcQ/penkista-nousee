-- Testaa tuttujen haun, kaveripyynnöt, estot ja salin. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_friend_requests.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-0000000000' || lpad(w, 2, '0'))::uuid, false, false
from unnest(array['a', 'b', 'c', 'd'] || array(select n::text from generate_series(10, 21) n)) w;

create function pg_temp.uid(who text) returns uuid language sql as $$ select ('00000000-0000-4000-8000-0000000000' || lpad(who, 2, '0'))::uuid $$;
create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(who), 'role', 'authenticated')::text, true);
$$;
create function pg_temp.profile(who text, p_name text, p_city text, p_gym text, p_vis_gym text, p_findable boolean, p_vis_city text default 'friends')
returns void language plpgsql as $$
begin
  perform pg_temp.login(who);
  perform public.penkki_save_profile(p_name, p_city, 'all', 'friends', 'friends', p_vis_city, 'friends', true, 'friends', 'friends',
    p_gym, false, p_vis_gym, p_findable);
end;
$$;
create function pg_temp.requests(who text) returns jsonb language plpgsql as $$
begin
  perform pg_temp.login(who);
  return (select requests from public.penkki_my_profile());
end;
$$;
create function pg_temp.relation(who text, p_name text) returns text language plpgsql as $$
begin
  perform pg_temp.login(who);
  return (select relation from public.penkki_search(p_name) limit 1);
end;
$$;

set local role authenticated;
do $$
declare
  a constant uuid := pg_temp.uid('a');
  b constant uuid := pg_temp.uid('b');
  linkki uuid;
  r record;
  j jsonb;
  n integer;
begin
  -- Vanha sovellusversio: lupa jää kysymättä
  perform pg_temp.login('b');
  perform public.penkki_save_profile('Zelda Zorro', 'Oulu', 'all', 'friends', 'friends', 'friends');
  select * into r from public.penkki_my_profile();
  assert r.findable is null and r.gym is null and r.vis_gym = 'friends' and r.requests = '[]' and r.blocked = '[]', 'oletukset';
  assert (select count(*) from public.penkki_search('zelda')) = 0, 'itseä ei löydy';
  perform pg_temp.profile('a', 'Antti', 'Turku', ' Rauta  Sali ', 'friends', null);
  perform public.penkki_save_stats(95, 106.9);
  perform public.penkki_save_records(array['kg80', 'streak4'], '2026-12-01', 2.5);
  assert pg_temp.relation('a', 'zelda') is null, 'ilman lupaa ei löydy';
  assert public.penkki_send_request(b, 'gym') = 'unavailable', 'ilman lupaa ei voi pyytää';

  -- Haku
  perform pg_temp.login('b');
  perform public.penkki_set_findable(true);
  perform pg_temp.login('a');
  select * into strict r from public.penkki_search(' ZEL ');
  assert r.id = b and r.nickname = 'Zelda Zorro' and r.city is null and r.relation = 'none', 'löytyy alulla, kaupunki ei näy kaikille';
  assert (select count(*) from public.penkki_search('zorr')) = 1, 'löytyy toisen sanan alulla';
  assert (select count(*) from public.penkki_search('ze')) = 0, 'liian lyhyt';
  assert (select count(*) from public.penkki_search('elda')) = 0, 'ei sanan keskeltä';
  assert (select count(*) from public.penkki_search('   ')) = 0 and (select count(*) from public.penkki_search('%%%')) = 0, 'tyhjä ja jokerimerkit';

  -- Pyyntö: saaja näkee kavereille sallitut, ei salin nimeä
  assert public.penkki_send_request(b, 'gym') = 'ok', 'pyyntö lähtee';
  assert public.penkki_send_request(b) = 'ok', 'toinen painallus ei haittaa';
  assert pg_temp.relation('a', 'zelda') = 'sent', 'lähetetty näkyy';
  begin
    perform public.penkki_send_request(pg_temp.uid('a'), 'gym');
    assert public.penkki_send_request(a) = 'unavailable', 'itselle ei voi lähettää';
  end;
  j := pg_temp.requests('b') -> 0;
  assert j ->> 'nickname' = 'Antti' and j ->> 'greeting' = 'gym' and (j ->> 'lift')::numeric = 95
    and (j ->> 'max')::numeric = 106.9 and j -> 'badges' = '["kg80", "streak4"]', 'kavereille sallitut tiedot: ' || j;
  assert j -> 'same_gym' = 'false' and not j ?| array['gym', 'city', 'last_day', 'goal'], 'vapaita tekstejä ei näytetä';
  perform pg_temp.profile('b', 'Zelda Zorro', 'Oulu', 'rauta sali', 'me', true, 'all');
  assert pg_temp.requests('b') -> 0 -> 'same_gym' = 'true', 'sama sali kirjoitusasusta riippumatta';
  assert (select city from public.penkki_search('antti')) is null, 'antti ei ole löydettävissä';
  perform pg_temp.login('a');
  assert (select city from public.penkki_search('zelda')) = 'Oulu', 'kaikille näytettävä kaupunki';
  perform pg_temp.profile('a', 'Antti', 'Turku', 'Rauta Sali', 'me', null);
  assert pg_temp.requests('b') -> 0 -> 'same_gym' = 'false', 'vain itselle näkyvästä salista ei kerrota';

  -- Peruminen, hylkääminen ja uusi pyyntö
  perform pg_temp.login('a');
  perform public.penkki_cancel_request(b);
  assert pg_temp.requests('b') = '[]' and pg_temp.relation('a', 'zelda') = 'none', 'peruttu';
  perform public.penkki_send_request(b, 'known');
  perform pg_temp.login('b');
  assert public.penkki_answer_request(a, 'decline') = 'ok' and pg_temp.requests('b') = '[]', 'hylätty';
  assert public.penkki_answer_request(a, 'accept') = 'gone', 'hylättyä ei voi enää hyväksyä';
  assert pg_temp.relation('a', 'zelda') = 'sent', 'lähettäjä ei näe hylkäämistä';
  perform public.penkki_cancel_request(b);
  assert pg_temp.relation('a', 'zelda') = 'none', 'hylätyn voi näennäisesti perua';
  assert public.penkki_send_request(b, 'known') = 'ok' and pg_temp.relation('a', 'zelda') = 'sent', 'ja lähettää';
  assert pg_temp.requests('b') = '[]', 'mutta saaja ei näe sitä';

  -- Vastakkainen pyyntö tekee kaverit, ja pyynnöt häviävät
  perform pg_temp.profile('a', 'Antti', 'Turku', 'Rauta Sali', 'friends', true);
  perform pg_temp.login('b');
  assert public.penkki_send_request(a) = 'ok' and pg_temp.relation('a', 'zelda') = 'sent', 'hylännyt voi pyytää itse';
  assert jsonb_array_length(pg_temp.requests('a')) = 1;
  assert public.penkki_answer_request(b, 'accept') = 'ok' and pg_temp.requests('a') = '[]', 'hyväksytty';
  assert (select trains_home = false and gym is null from public.penkki_friends()), 'piilotettu sali ei näy kaverille';
  assert pg_temp.relation('a', 'zelda') = 'friend';
  perform pg_temp.login('b');
  assert (select gym from public.penkki_friends()) = 'Rauta Sali', 'sali näkyy kaverille';
  perform public.penkki_remove_friend(a);
  assert pg_temp.relation('b', 'antti') = 'none', 'poiston jälkeen puhdas pöytä';
  perform public.penkki_send_request(a);
  perform pg_temp.login('a');
  assert public.penkki_send_request(b) = 'friends', 'toinen oli jo pyytänyt';
  perform public.penkki_remove_friend(b);

  -- Esto
  select token into linkki from public.penkki_invite();
  perform public.penkki_send_request(b);
  perform pg_temp.login('b');
  assert public.penkki_answer_request(a, 'block') = 'ok';
  assert (select blocked -> 0 ->> 'nickname' from public.penkki_my_profile()) = 'Antti', 'oma esto näkyy';
  assert pg_temp.relation('b', 'antti') is null and pg_temp.relation('a', 'zelda') is null, 'eivät löydä toisiaan';
  assert public.penkki_send_request(b) = 'unavailable', 'estetty ei voi pyytää';
  assert (select blocked from public.penkki_my_profile()) = '[]', 'estettyä ei kerrota estetylle';
  perform pg_temp.login('b');
  perform set_config('test.linkki', (select token::text from public.penkki_invite()), true);
  perform set_config('test.koodi', (select code from public.penkki_code()), true);
  perform pg_temp.login('a');
  assert public.penkki_accept_invite(current_setting('test.linkki')::uuid) = 'expired', 'estetty ei pääse linkillä';
  assert public.penkki_accept_code(current_setting('test.koodi')) = 'expired', 'eikä koodilla';
  perform pg_temp.login('b');
  assert public.penkki_accept_invite(linkki) = 'ok';
  assert (select blocked from public.penkki_my_profile()) = '[]', 'estäjä voi itse muuttaa mielensä';
  perform public.penkki_remove_friend(a);
  perform pg_temp.login('a');
  perform public.penkki_send_request(b);
  perform pg_temp.login('b');
  perform public.penkki_answer_request(a, 'block');
  perform public.penkki_unblock(a);
  assert pg_temp.relation('b', 'antti') = 'none', 'eston voi poistaa';

  -- Kotona treenaava, vanha versio ja virheet
  perform public.penkki_save_profile('Zelda Zorro', null, 'all', 'friends', 'friends', 'me', p_gym => 'x', p_trains_home => true);
  assert (select gym is null and trains_home and findable from public.penkki_my_profile()), 'kotona ei ole salia';
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'all', 'friends', 'friends', 'me');
  assert (select gym = 'Rauta Sali' and findable from public.penkki_my_profile()), 'vanha versio ei muuta';
  perform public.penkki_save_profile('Antti', null, 'all', 'friends', 'friends', 'me', p_gym => '');
  assert (select gym is null from public.penkki_my_profile()), 'salin voi tyhjentää';
  begin
    perform public.penkki_save_profile('Antti', null, 'all', 'friends', 'friends', 'me', p_vis_gym => 'all');
    raise exception using errcode = 'P0004', message = 'salia ei voi näyttää kaikille';
  exception when check_violation then null;
  end;

  -- Enintään 10 odottavaa, hylätyt mukaan lukien
  for n in 10..21 loop perform pg_temp.profile(n::text, 'Testaaja ' || n, null, null, 'me', true); end loop;
  assert (select count(*) from public.penkki_search('testaaja')) = 10, 'enintään 10 tulosta';
  perform pg_temp.profile('c', 'Cee', null, null, 'me', false);
  for n in 10..19 loop assert public.penkki_send_request(pg_temp.uid(n::text)) = 'ok'; end loop;
  assert public.penkki_send_request(pg_temp.uid('20')) = 'too_many', 'raja';
  perform pg_temp.login('10');
  perform public.penkki_answer_request(pg_temp.uid('c'), 'decline');
  perform pg_temp.login('c');
  assert public.penkki_send_request(pg_temp.uid('20')) = 'too_many', 'hylkäys ei vapauta paikkaa';
  begin
    perform public.penkki_send_request(pg_temp.uid('20'), 'hei');
    perform public.penkki_cancel_request(pg_temp.uid('11'));
    perform public.penkki_send_request(pg_temp.uid('20'), 'hei');
    raise exception using errcode = 'P0004', message = 'vapaa teksti ei saa kelvata';
  exception when check_violation then null;
  end;

  -- Ilman profiilia
  perform pg_temp.login('d');
  assert (select count(*) from public.penkki_search('testaaja')) = 0 and public.penkki_send_request(b) = 'no_profile';
  begin
    perform penkki.requests(b);
    raise exception using errcode = 'P0004', message = 'apufunktiota ei saa päästä kutsumaan suoraan';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Vanhentuminen, Hall of Fame ja ilmoitus
do $$
declare
  a constant uuid := pg_temp.uid('a');
  b constant uuid := pg_temp.uid('b');
  noon constant timestamptz := (current_date + time '12:00') at time zone 'Europe/Helsinki';
  r record;
begin
  delete from penkki.friend_requests;
  delete from penkki.pushes;
  insert into penkki.push_devices (endpoint, user_id, p256dh, auth) values ('https://web.push.apple.com/b', b, 'p', 'a');
  perform pg_temp.login('a');
  assert public.penkki_send_request(b, 'seen') = 'ok';
  update penkki.pushes set created_at = noon - interval '3 minutes';
  select * into strict r from penkki.claim_pushes(noon);
  assert r.title = 'Antti lähetti kaveripyynnön' and r.body = 'Vastaa pyyntöön Kaverit-välilehdellä.' and r.url = '#kaverit', 'ilmoitus: ' || r.title;
  delete from penkki.pushes;
  perform public.penkki_cancel_request(b);
  perform public.penkki_send_request(b);
  perform public.penkki_cancel_request(b);
  update penkki.pushes set created_at = noon - interval '3 minutes';
  assert not exists (select 1 from penkki.claim_pushes(noon)), 'peruttu pyyntö ei ilmoita';

  perform public.penkki_send_request(b);
  update penkki.friend_requests set created_at = now() - interval '31 days';
  assert pg_temp.requests('b') = '[]' and pg_temp.relation('a', 'zelda') = 'none', 'vanhenee 30 päivässä';
  assert public.penkki_send_request(b) = 'ok' and jsonb_array_length(pg_temp.requests('b')) = 1, 'uusi pyyntö vanhentuneen jälkeen';

  update penkki.profiles set vis_lift = 'all', lift = 240, confirmed_lift = 240, vis_nickname = 'all' where user_id = b;
  perform pg_temp.login('a');
  select * into strict r from public.penkki_hall_of_fame() where lift = 240;
  assert r.id = b and r.relation = 'sent', 'Hall of Famesta voi lisätä';
  update penkki.profiles set vis_nickname = 'friends' where user_id = b;
  select * into strict r from public.penkki_hall_of_fame() where lift = 240;
  assert r.id is null and r.relation is null and r.nickname is null, 'nimetöntä ei voi tunnistaa';
  update penkki.profiles set vis_nickname = 'all', findable = false where user_id = b;
  assert (select id is null from public.penkki_hall_of_fame() where lift = 240), 'ilman lupaa ei voi lisätä';
  delete from penkki.profiles where user_id = b;
  assert not exists (select 1 from penkki.friend_requests), 'pyynnöt poistuvat tilin mukana';
end $$;

set local role anon;
do $$
begin
  perform public.penkki_search('antti');
  raise exception using errcode = 'P0004', message = 'kirjautumaton ei voi hakea';
exception when insufficient_privilege then null;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
