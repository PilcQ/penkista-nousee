-- Testaa kuukauden haasteen ja tsempit. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_challenge_cheers.sql
begin;

insert into auth.users (id, is_sso_user, is_anonymous)
select ('00000000-0000-4000-8000-00000000000' || w)::uuid, false, false from unnest(array['a', 'b', 'c']) w;

create function pg_temp.login(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  b constant uuid := '00000000-0000-4000-8000-00000000000b';
  kuu constant date := date_trunc('month', now() at time zone 'Europe/Helsinki')::date;
  edellinen constant date := (kuu - interval '1 month')::date;
  kutsu uuid;
begin
  perform pg_temp.login('c');
  perform public.penkki_save_profile('Cee', null, 'friends', 'friends', 'friends', 'me');
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_save_stats(100, 110);
  select token into kutsu from public.penkki_invite();
  perform pg_temp.login('b');
  perform public.penkki_save_profile('Bea', null, 'friends', 'friends', 'friends', 'me');
  perform public.penkki_save_stats(60, 70);
  perform public.penkki_accept_invite(kutsu);

  -- haaste
  assert (select growth is null and growth_before is null from public.penkki_friends()), 'ei vielä kehitystä';
  perform pg_temp.login('a');
  perform public.penkki_save_growth(kuu, 4.2, 1.5);
  perform pg_temp.login('b');
  assert (select growth = 4.2 and growth_before = 1.5 from public.penkki_friends()), 'kaveri näkee kehityksen';
  perform pg_temp.login('a');
  perform public.penkki_save_growth(edellinen, 3, 2);
  perform pg_temp.login('b');
  assert (select growth is null and growth_before = 3 from public.penkki_friends()), 'viime kuun tulos siirtyy edelliseksi';
  perform pg_temp.login('a');
  perform public.penkki_save_growth('2020-01-01', 9, 9);
  perform public.penkki_save_growth(null, 9, 9);
  perform pg_temp.login('b');
  assert (select growth is null and growth_before = 3 from public.penkki_friends()), 'vanhaa kuukautta ei oteta vastaan';
  begin
    perform public.penkki_save_growth(kuu, 31, null);
    assert false, 'liian suuri kehitys';
  exception when check_violation then null; end;

  -- piilotettu teoreettinen maksimi piilottaa myös kehityksen
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'me', 'me');
  perform public.penkki_save_growth(kuu, 5, 5);
  perform public.penkki_save_profile('Antti', null, 'friends', 'friends', 'friends', 'me');
  perform pg_temp.login('b');
  assert (select growth is null and growth_before is null from public.penkki_friends()), 'piilotettua ei tallenneta';

  -- tsempit
  assert public.penkki_cheer(a, 90, '🔥') = 'changed', 'väärä nosto';
  assert public.penkki_cheer(a, 100, '🔥') = 'ok', 'tsemppi';
  assert public.penkki_cheer(a, 100, '💪') = 'ok', 'tsempin voi vaihtaa';
  assert (select cheer = '💪' and cheered_me is null from public.penkki_friends()), 'oma tsemppi näkyy';
  begin
    perform public.penkki_cheer(a, 100, 'moi');
    assert false, 'vain kolme vaihtoehtoa';
  exception when check_violation then null; end;
  perform pg_temp.login('c');
  assert public.penkki_cheer(a, 100, '🔥') = 'changed', 'vain kaveri voi tsempata';
  perform pg_temp.login('a');
  assert (select cheered_me = '💪' and cheer is null from public.penkki_friends()), 'saaja näkee tsempin';
  assert public.penkki_cheer(a, 100, '🔥') = 'changed', 'itseä ei voi tsempata';
  perform public.penkki_save_stats(105, 115);
  assert (select cheered_me is null from public.penkki_friends()), 'tsemppi koskee vain sitä nostoa';
  perform pg_temp.login('b');
  assert (select cheer is null from public.penkki_friends()), 'uuden ennätyksen voi tsempata';
  perform public.penkki_cheer(a, 105, '👏');
  perform public.penkki_cheer(a, 105, null);
  assert (select cheer is null from public.penkki_friends()), 'tsempin voi perua';
  perform public.penkki_cheer(a, 105, '👏');
  perform pg_temp.login('a');
  perform public.penkki_save_profile('Antti', null, 'friends', 'me', 'friends', 'me');
  perform pg_temp.login('b');
  assert (select cheer is null and lift is null from public.penkki_friends()), 'piilotettu nosto piilottaa tsempin';
  assert public.penkki_cheer(a, 105, '🔥') = 'changed', 'piilotettua ei voi tsempata';
  perform public.penkki_remove_friend(a);
end $$;

reset role;
do $$ begin assert not exists (select 1 from penkki.cheers where user_id = '00000000-0000-4000-8000-00000000000a'), 'tsempit poistuvat kaveruuden mukana'; end $$;

set local role anon;
do $$
begin
  begin
    perform public.penkki_friends();
    assert false, 'kirjautumaton ei näe kavereita';
  exception when insufficient_privilege then null; end;
  begin
    perform public.penkki_cheer('00000000-0000-4000-8000-00000000000a', 105, '🔥');
    assert false, 'kirjautumaton ei voi tsempata';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
select 'Kaikki testit menivät läpi' as tulos;
