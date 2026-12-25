-- Testaa merkkien ja ennätyksen näyttämisen kavereille. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_shared_records.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b']) w;

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
do $$
declare
  kaikki constant text[] := array['kg40', 'body', 'growth10', 'streak4', 'Väärä <b>'];
  kutsu uuid;
begin
  perform pg_temp.login('b');
  perform public.penkki_save_profile('Bea', null, 'friends', 'friends', 'friends', 'me');
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me');
  assert (select vis_records is null from public.penkki_my_profile()), 'vanha tili ei ole vielä kuitannut ilmoitusta';
  perform public.penkki_save_records(kaikki, '2026-12-01', 5);
  select token into kutsu from public.penkki_invite();
  perform pg_temp.login('b');
  perform public.penkki_accept_invite(kutsu);
  assert (select badges = '{}' and record_date is null and record_gain is null from public.penkki_friends()), 'ilman valintaa ei näy mitään';

  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me', 'friends');
  perform public.penkki_save_records(kaikki, '2026-12-01', 5);
  perform pg_temp.login('b');
  assert (select badges = array['kg40', 'growth10', 'streak4'] and record_date = '2026-12-01' and record_gain = 5 from public.penkki_friends()),
    'merkit ja ennätys näkyvät, oman painon merkki ei';

  -- vanha sovellusversio ei lähetä valintaa: se säilyy
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'me', 'me');
  assert (select vis_records from public.penkki_my_profile()) = 'friends', 'valinta säilyy';
  perform public.penkki_save_records(kaikki, '2026-12-01', 5);
  perform pg_temp.login('b');
  assert (select badges = array['streak4'] and record_gain = 5 from public.penkki_friends()), 'painomerkit piiloutuvat maksimin mukana';

  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'me', 'friends', 'me');
  perform public.penkki_save_records(kaikki, '2026-12-01', 5);
  perform pg_temp.login('b');
  assert (select badges = array['kg40', 'growth10', 'streak4'] and record_date is null and record_gain is null from public.penkki_friends()),
    'ennätys piiloutuu noston mukana';

  -- kumpikaan tulos ei näy: ei näy merkkejäkään
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'me', 'me', 'me');
  perform public.penkki_save_records(kaikki, '2026-12-01', 5);
  perform pg_temp.login('b');
  assert (select badges = '{}' and record_date is null from public.penkki_friends()), 'ilman jaettua tulosta ei näy mitään';

  -- valinnan poistaminen tyhjentää heti
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_save_records(kaikki, '2026-12-01', 5);
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me', 'me');
  perform pg_temp.login('b');
  assert (select badges = '{}' and record_date is null from public.penkki_friends()), 'poisto piilottaa heti';
  begin
    perform public.penkki_save_profile('Bea', null, 'friends', 'friends', 'friends', 'me', 'muu');
    assert false, 'tuntematon valinta ei saa kelvata';
  exception when check_violation then null; end;
end $$;

set local role anon;
do $$
begin
  begin
    perform public.penkki_save_records('{}', null, null);
    assert false, 'kirjautumaton ei voi tallentaa';
  exception when insufficient_privilege then null; end;
  begin
    perform public.penkki_save_profile('X', null, 'me', 'me', 'me', 'me');
    assert false, 'kirjautumaton ei voi luoda profiilia';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
