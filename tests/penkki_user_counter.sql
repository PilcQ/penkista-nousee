-- Testaa käyttäjämäärän. Kaikki perutaan lopuksi (rollback).
-- Aja kantaan, jossa migraatiot ovat: psql -v ON_ERROR_STOP=1 -f tests/penkki_user_counter.sql
begin;

delete from penkki.visits;
insert into penkki.visits (device, day)
select ('00000000-0000-4000-8000-00000000000' || v.d)::uuid, (now() at time zone 'Europe/Helsinki')::date - v.ago
from (values ('1', 6), ('1', 2), ('2', 7)) v (d, ago);

set local role anon;
do $$
begin
  assert public.penkki_record_visit('00000000-0000-4000-8000-000000000003') = 2, 'uusi laite ja 6 päivän takainen lasketaan';
  assert public.penkki_record_visit('00000000-0000-4000-8000-000000000003') = 2, 'sama laite lasketaan kerran';
  begin
    perform 1 from penkki.visits;
    raise exception using errcode = 'P0004', message = 'tunnisteita ei saa voida lukea';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from penkki.visits where device = '00000000-0000-4000-8000-000000000002'), 'viikon vanha käynti poistuu';
end $$;

rollback;
