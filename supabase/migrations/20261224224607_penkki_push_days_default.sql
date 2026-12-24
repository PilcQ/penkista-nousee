-- Penkistä Nousee: myös merkkipäivien ilmoitukset ovat valmiiksi päällä, myös nykyisillä tileillä (Jukan päätös 25.12.2026).
-- Muutettuihin valintoihin ei kosketa.
alter table penkki.profiles alter column push_kinds set default '{year,break,friends,day}';
update penkki.profiles set push_kinds = '{year,break,friends,day}' where push_kinds = '{year,break,friends}';
