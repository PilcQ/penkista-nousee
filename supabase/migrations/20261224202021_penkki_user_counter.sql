-- Penkistä Nousee: suuntaa-antava käyttäjämäärä, sama tapa kuin Sveitsin rinteet -sovelluksessa.
--
--   * tallennetaan vain satunnainen laitetunniste ja päivä. Ei IP-osoitetta eikä yhteyttä tiliin
--   * oma taulu, joten sovellusten luvut eivät sekoitu
create table penkki.visits (
  device uuid not null,
  day date not null,
  primary key (day, device)
);
alter table penkki.visits enable row level security;
revoke all on penkki.visits from public, anon, authenticated;

-- Kirjaa laitteen käynnin tälle päivälle ja palauttaa 7 päivän eri laitteiden määrän.
create function public.penkki_record_visit(p_device uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'Europe/Helsinki')::date;
  n integer;
begin
  insert into penkki.visits (device, day) values (p_device, today) on conflict do nothing;
  -- Taulussa pidetään vain laskemiseen tarvittava viikko.
  delete from penkki.visits where day <= today - 7;
  select count(distinct v.device) into n from penkki.visits v;
  return n;
end;
$$;
revoke all on function public.penkki_record_visit(uuid) from public;
grant execute on function public.penkki_record_visit(uuid) to anon, authenticated;
