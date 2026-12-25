-- Testaa kaverille näkyvän maksimitavoitteen. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_goal.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b', 'c']) w;

create function pg_temp.uid(who text) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000' || who)::uuid $$;
create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(who), 'role', 'authenticated')::text, true);
$$;
create function pg_temp.set_goal(who text, p_value jsonb, p_at bigint) returns void language plpgsql as $$
begin
  perform pg_temp.login(who);
  perform public.penkki_sync_workouts(pg_temp.uid(who), 0, '[]', '{}',
    jsonb_build_object('goal', jsonb_build_object('value', p_value, 'at', p_at)));
end;
$$;
-- Tavoite, jonka other näkee kaverilistassaan who-käyttäjällä.
create function pg_temp.seen(other text, who text) returns numeric language plpgsql as $$
begin
  perform pg_temp.login(other);
  return (select goal from public.penkki_friends() where id = pg_temp.uid(who));
end;
$$;

set local role authenticated;
do $$
declare
  kutsu uuid;
  bad jsonb;
  t bigint := 10;
begin
  perform pg_temp.login('c');
  perform public.penkki_save_profile('c', null, 'friends', 'friends', 'friends', 'me', 'friends', true, 'friends', 'friends');
  perform pg_temp.login('b');
  perform public.penkki_save_profile('b', null, 'friends', 'friends', 'friends', 'me', 'friends', true, 'friends', 'friends');
  perform pg_temp.login('a');
  perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'friends');
  assert (select vis_goal from public.penkki_my_profile()) = 'me', 'tavoite on piilossa, kunnes käyttäjä valitsee toisin';
  select token into kutsu from public.penkki_invite();
  perform pg_temp.login('b');
  assert public.penkki_accept_invite(kutsu) = 'ok', 'kaveruus';

  perform pg_temp.set_goal('a', '120', 1);
  assert pg_temp.seen('b', 'a') is null, 'piilotettu tavoite ei näy';

  perform pg_temp.login('a');
  perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'friends', 'friends');
  assert (select vis_goal from public.penkki_my_profile()) = 'friends', 'valinta tallentuu';
  assert pg_temp.seen('b', 'a') = 120, 'tavoite näkyy, vaikka tulokset ovat piilossa';
  assert pg_temp.seen('a', 'b') is null, 'tavoitetta ei ole tallennettu';
  perform pg_temp.set_goal('a', '122.5', 2);
  assert pg_temp.seen('b', 'a') = 122.5, 'muutettu tavoite näkyy';

  perform pg_temp.login('c');
  assert not exists (select 1 from public.penkki_friends()), 'muu kuin kaveri ei näe mitään';

  foreach bad in array array['"120"', 'null', '{"x": 1}', '[120]', 'true', '19', '501', '-5']::jsonb[] loop
    t := t + 1;
    perform pg_temp.set_goal('a', bad, t);
    assert pg_temp.seen('b', 'a') is null, 'virheellinen tavoite ohitetaan: ' || bad;
  end loop;
  perform pg_temp.set_goal('a', '500', 100);
  assert pg_temp.seen('b', 'a') = 500, 'yläraja kelpaa';

  perform pg_temp.login('a');
  perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'friends');
  assert (select vis_goal from public.penkki_my_profile()) = 'friends', 'vanha sovellusversio ei muuta valintaa';
  perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'friends', 'me');
  assert pg_temp.seen('b', 'a') is null, 'valinnan voi ottaa pois';

  perform pg_temp.login('a');
  begin
    perform public.penkki_save_profile('a', null, 'friends', 'me', 'me', 'me', 'friends', true, 'friends', 'all');
    raise exception using errcode = 'P0004', message = 'tuntematon valinta ei saa kelvata';
  exception when check_violation then null;
  end;
  begin
    perform penkki.goal(pg_temp.uid('b'));
    raise exception using errcode = 'P0004', message = 'apufunktiota ei saa päästä kutsumaan suoraan';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
