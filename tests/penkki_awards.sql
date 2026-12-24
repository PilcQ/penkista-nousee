-- Testaa merkit kavereista, vahvistuksista ja haasteesta sekä usean kaverin vahvistuksen. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_awards.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) w;

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.times(which text) returns integer language sql as $$
  select (awards -> which ->> 'count')::integer from public.penkki_my_profile();
$$;

set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  kuu constant date := date_trunc('month', now() at time zone 'Europe/Helsinki')::date;
  kutsu uuid;
  w text;
begin
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me', 'friends');
  perform public.penkki_save_stats(100, 110);
  assert (select awards = '{}' and confirm_count = 0 from public.penkki_my_profile()), 'uudella ei ole merkkejä';
  select token into kutsu from public.penkki_invite();
  foreach w in array array['b', 'c', 'd', 'e', 'f'] loop
    perform pg_temp.login(w);
    perform public.penkki_save_profile(w, null, 'friends', 'friends', 'friends', 'me', 'friends');
    perform public.penkki_accept_invite(kutsu);
    perform public.penkki_accept_invite(kutsu);
    assert pg_temp.times('friends1') = 1 and pg_temp.times('friends5') is null, 'liittyjä sai yhden kaverin';
    perform pg_temp.login('a');
    assert (pg_temp.times('friends5') is not null) = (w = 'f'), 'viides kaveri tuo merkin';
  end loop;
  assert pg_temp.times('friends10') is null, 'kymmenen puuttuu';

  -- usea kaveri vahvistaa saman noston
  perform pg_temp.login('b');
  assert (select asks_me and can_confirm and confirm_count = 0 from public.penkki_friends()), 'pyyntö näkyy';
  assert public.penkki_confirm_lift(a, 100) = 'ok', 'ensimmäinen vahvistus';
  assert public.penkki_confirm_lift(a, 100) = 'changed', 'sama kaveri vahvistaa vain kerran';
  assert (select not asks_me and not can_confirm and confirm_count = 1 from public.penkki_friends()), 'oma vahvistus on annettu';
  assert pg_temp.times('confirmer') = 1, 'vahvistaja saa merkin';
  perform pg_temp.login('c');
  assert (select not asks_me and can_confirm from public.penkki_friends()), 'toinenkin voi vahvistaa, mutta sitä ei pyydetä';
  assert public.penkki_confirm_lift(a, 100) = 'ok', 'toinen vahvistus';
  perform pg_temp.login('a');
  assert (select confirm_count = 2 and confirmed_lift = 100 from public.penkki_my_profile()), 'kaksi vahvistajaa';
  assert pg_temp.times('confirmed') = 1, 'yksi vahvistettu tulos';

  -- uusi ennätys: vanha vahvistus jää vanhalle painolle ja laskuri kasvaa
  perform public.penkki_save_stats(110, 120);
  assert (select confirm_count = 2 and confirmed_lift = 100 from public.penkki_my_profile()), 'vanha paino pysyy vahvistettuna';
  perform pg_temp.login('b');
  assert (select asks_me and can_confirm from public.penkki_friends()), 'uutta nostoa pyydetään';
  assert public.penkki_confirm_lift(a, 110) = 'ok', 'uusi vahvistus';
  assert pg_temp.times('confirmer') = 2, 'toinen annettu vahvistus';
  perform pg_temp.login('a');
  assert (select confirm_count = 1 and confirmed_lift = 110 from public.penkki_my_profile()), 'uudella nostolla yksi vahvistaja';
  assert pg_temp.times('confirmed') = 2, 'toinen vahvistettu tulos';

  -- valitsematon kaveri ei voi vahvistaa
  perform public.penkki_ask_friends(array['00000000-0000-4000-8000-00000000000d'::uuid]);
  perform pg_temp.login('c');
  assert (select not can_confirm from public.penkki_friends()), 'ei pyydetty';
  assert public.penkki_confirm_lift(a, 110) = 'changed', 'valitsematon ei voi vahvistaa';
  perform pg_temp.login('a');
  perform public.penkki_ask_friends('{}');

  -- pienentynyt nosto menettää vahvistukset, merkki säilyy, ja saman kaverin uusi vahvistus onnistuu
  perform public.penkki_save_stats(90, 100);
  assert (select confirm_count = 0 and confirmed_lift is null from public.penkki_my_profile()), 'vahvistus poistui';
  assert pg_temp.times('confirmed') = 2, 'merkki säilyy';
  perform public.penkki_save_stats(110, 120);
  perform pg_temp.login('b');
  assert (select can_confirm and confirm_count = 0 from public.penkki_friends()), 'vanha vahvistus ei palaa';
  assert public.penkki_confirm_lift(a, 110) = 'ok', 'voi vahvistaa uudelleen';

  -- piilotettu nosto
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'me', 'friends', 'me');
  perform public.penkki_save_records(array['friends5', 'confirmed', 'confirmedx3', 'confirmer', 'challenge', 'growth10x2', 'bodyx2'], null, null);
  perform pg_temp.login('b');
  assert (select confirm_count is null and not can_confirm from public.penkki_friends()), 'piilotettua ei voi vahvistaa';
  assert (select badges = array['friends5', 'confirmer', 'challenge', 'growth10x2'] from public.penkki_friends()), 'vahvistetun tuloksen merkki piiloutuu';
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'me', 'me');
  perform public.penkki_save_records(array['friends5', 'confirmed', 'challenge', 'growth10x2'], null, null);
  perform pg_temp.login('b');
  assert (select badges = array['friends5', 'confirmed'] from public.penkki_friends()), 'haastemerkki piiloutuu maksimin mukana';

  -- haaste: voittaja saa merkin kerran kuukaudessa
  perform pg_temp.login('a');
  perform public.penkki_save_growth(kuu, 1, 9);
  assert pg_temp.times('challenge') is null, 'piilotettu maksimi ei ole mukana';
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_save_growth(kuu, 1, 5);
  assert pg_temp.times('challenge') is null, 'yksin ei voi voittaa';
  perform pg_temp.login('b');
  perform public.penkki_save_growth((kuu - interval '1 month')::date, 6, 20);
  assert pg_temp.times('challenge') is null, 'kuukausi on kesken';
  perform pg_temp.login('a');
  perform public.penkki_save_growth(kuu, 2, 5);
  assert pg_temp.times('challenge') is null, 'kaveri kehittyi enemmän';
  perform public.penkki_save_growth(kuu, 2, 6);
  perform public.penkki_save_growth(kuu, 3, 6);
  assert pg_temp.times('challenge') = 1, 'tasatulos on voitto, ja merkin saa kerran';
  perform pg_temp.login('c');
  perform public.penkki_save_growth(kuu, 0, 0);
  assert pg_temp.times('challenge') is null, 'nollalla ei voita';
end $$;

-- seuraava voitto kasvattaa numeroa
reset role;
update penkki.awards set earned_on = earned_on - 40 where badge = 'challenge';
set local role authenticated;
do $$
begin
  perform pg_temp.login('a');
  perform public.penkki_save_growth(date_trunc('month', now() at time zone 'Europe/Helsinki')::date, 4, 6);
  assert pg_temp.times('challenge') = 2, 'toinen voitto';
  perform pg_temp.login('b');
  perform public.penkki_remove_friend('00000000-0000-4000-8000-00000000000a');
  assert pg_temp.times('friends1') = 1, 'kaverimerkki säilyy';
  perform public.penkki_delete_account();
end $$;
reset role;
do $$ begin assert not exists (select 1 from penkki.awards where user_id = '00000000-0000-4000-8000-00000000000b'), 'merkit poistuvat tilin mukana'; end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
