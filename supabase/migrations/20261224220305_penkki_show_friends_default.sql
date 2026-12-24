-- Penkistä Nousee: ennätykset, merkit ja kaupunki näkyvät oletuksena kavereille.
--
--   * koskee myös nykyisiä tilejä (Jukan päätös 25.12.2026: käyttäjät ovat vielä testiporukkaa)
--   * valinta "Kaikki" säilyy
--   * merkit näkyvät edelleen vain, jos myös tulos näkyy kavereille. Sovellus lähettää ne seuraavalla avauksella

alter table penkki.profiles
  alter column vis_records set default 'friends',
  alter column vis_city set default 'friends';

update penkki.profiles
set vis_records = 'friends',
    vis_city = case when vis_city = 'me' then 'friends' else vis_city end
where vis_records is distinct from 'friends' or vis_city = 'me';
