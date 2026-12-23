-- Penkistä Nousee: kirjautuneen käyttäjän treenit ja omat tiedot tilillä, jotta ne näkyvät kaikilla laitteilla.
--
-- Treeniä ei muokata, vain lisätään ja poistetaan. Siksi yhdistäminen on yksinkertaista:
--   * sama tunniste on sama treeni, joten kahdesti lähetetty ei monistu
--   * poisto voittaa aina. Poistetusta jää vain tunniste, jotta treeni ei palaa toiselta laitteelta
--   * jokainen muutos saa käyttäjän seuraavan numeron (seq), ja laite hakee vain itselleen uudet numerot
--
-- Omissa tiedoissa (nimi, tavoite, sukupuoli, syntymävuosi, paino) jokaisen kentän uusin muutos voittaa.
-- Laite ei lähetä kenttää, jota ei ole täytetty, joten tyhjä ei korvaa toisella laitteella annettua tietoa.

create table penkki.sync_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  seq bigint not null,
  profile jsonb not null default '{}' check (length(profile::text) <= 2000)   -- { kenttä: { value, at: ms } }
);

create table penkki.workouts (
  user_id uuid not null references penkki.sync_state (user_id) on delete cascade,
  id text not null check (char_length(id) between 1 and 100),
  data jsonb check (length(data::text) <= 16000),   -- treeni kuten app.js:n tietomallissa, null = poistettu
  seq bigint not null,
  primary key (user_id, id)
);
create index workouts_user_id_seq_idx on penkki.workouts (user_id, seq);

-- Ilman sääntöjä kukaan ei pääse riveihin suoraan. Ainoa reitti on alla oleva funktio.
alter table penkki.sync_state enable row level security;
alter table penkki.workouts enable row level security;

/* Tallentaa laitteen muutokset ja palauttaa { seq, rows: [{ id, data }], profile }: treenien muutokset
   numeron p_since jälkeen, juuri lähetetyt treenit kuittauksena ja omat tiedot kokonaan. Liian suuria ei tallenneta eikä kuitata.
   p_user on tili, jolle laite luulee lähettävänsä. Se estää treenien päätymisen väärälle tilille,
   jos samassa selaimessa on ehditty vaihtaa käyttäjää. */
create function public.penkki_sync_workouts(p_user uuid, p_since bigint, p_add jsonb, p_delete text[], p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  now_seq bigint;
  has_room boolean;
  sent text[];
  own jsonb;
begin
  if me is null or p_user is distinct from me then raise exception 'wrong user' using errcode = '42501'; end if;
  if jsonb_array_length(p_add) + cardinality(p_delete) > 1000 then raise exception 'too many changes' using errcode = '22023'; end if;

  if jsonb_array_length(p_add) + cardinality(p_delete) > 0 or p_profile <> '{}' then
    -- Rivin lukitus laittaa saman käyttäjän laitteet jonoon, joten numerot valmistuvat järjestyksessä.
    insert into penkki.sync_state as s (user_id, seq) values (me, 1)
    on conflict (user_id) do update set seq = s.seq + 1
    returning s.seq into now_seq;
    select count(*) < 20000 into has_room from penkki.workouts w where w.user_id = me;

    insert into penkki.workouts (user_id, id, data, seq)
    select me, a.item ->> 'id', a.item, now_seq
    from jsonb_array_elements(p_add) as a (item)
    where has_room and char_length(a.item ->> 'id') between 1 and 100 and length(a.item::text) <= 16000
    on conflict (user_id, id) do nothing;

    insert into penkki.workouts as w (user_id, id, data, seq)
    select distinct me, d.id, null::jsonb, now_seq
    from unnest(p_delete) as d (id)
    where char_length(d.id) between 1 and 100
      and (has_room or exists (select 1 from penkki.workouts o where o.user_id = me and o.id = d.id))
    on conflict (user_id, id) do update set data = null, seq = excluded.seq where w.data is not null;

    update penkki.sync_state s set profile = s.profile || coalesce((
      select jsonb_object_agg(f.key, jsonb_build_object(
        'value', f.value -> 'value',
        -- Edellä käyvä kello ei saa estää myöhempiä muutoksia.
        'at', least((f.value ->> 'at')::numeric, floor(extract(epoch from now()) * 1000))))
      from jsonb_each(p_profile) as f
      where f.key in ('name', 'goal', 'sex', 'birthYear', 'bodyWeight')
        and (s.profile -> f.key is null or (f.value ->> 'at')::numeric > (s.profile -> f.key ->> 'at')::numeric)
    ), '{}'::jsonb)
    where s.user_id = me and p_profile <> '{}';
  else
    select s.seq into now_seq from penkki.sync_state s where s.user_id = me;
  end if;

  select s.profile into own from penkki.sync_state s where s.user_id = me;
  select array_agg(a.item ->> 'id') || p_delete into sent from jsonb_array_elements(p_add) as a (item);
  return jsonb_build_object(
    'seq', coalesce(now_seq, 0),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'data', w.data))
      from penkki.workouts w
      where w.user_id = me and (w.seq > p_since or w.id = any (sent))
    ), '[]'::jsonb),
    'profile', coalesce(own, '{}')
  );
end;
$$;

revoke execute on function public.penkki_sync_workouts(uuid, bigint, jsonb, text[], jsonb) from public, anon, authenticated;
grant execute on function public.penkki_sync_workouts(uuid, bigint, jsonb, text[], jsonb) to authenticated;
