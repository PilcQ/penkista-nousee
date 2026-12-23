-- Penkistä Nousee: lyhyt kaverikoodi, jonka vieressä oleva kaveri kirjoittaa omaan sovellukseensa.
-- Koodi on voimassa 15 minuuttia. Arvaamista rajaa enintään 10 väärää koodia 15 minuutissa käyttäjää kohti.

create table penkki.codes (
  user_id uuid primary key references penkki.profiles (user_id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
alter table penkki.codes enable row level security;

alter table penkki.profiles
  add column code_fails integer not null default 0,
  add column code_fails_since timestamptz;

-- Oma koodi. Uusi tehdään, jos vanha puuttuu tai on voimassa enää alle 5 minuuttia.
create function public.penkki_code() returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  -- Ilman helposti sekoittuvia merkkejä 0, 1, I, L ja O.
  letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  random bytea;
  fresh text;
begin
  if not exists (select 1 from penkki.profiles p where p.user_id = me) then return; end if;
  delete from penkki.codes c where c.expires_at < now() or (c.user_id = me and c.expires_at < now() + interval '5 minutes');
  while not exists (select 1 from penkki.codes c where c.user_id = me) loop
    random := uuid_send(gen_random_uuid());
    select string_agg(substr(letters, 1 + get_byte(random, i) % 31, 1), '') into fresh from generate_series(0, 5) i;
    insert into penkki.codes (user_id, code) values (me, fresh) on conflict do nothing;
  end loop;
  return query select c.code, c.expires_at from penkki.codes c where c.user_id = me;
end;
$$;

-- Palauttaa ok, own (oma koodi), expired (väärä tai vanhentunut), too_many (liikaa yrityksiä) tai no_profile.
create function public.penkki_accept_code(p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  fails integer;
  friend uuid;
begin
  update penkki.profiles set code_fails = 0, code_fails_since = now()
  where user_id = me and (code_fails_since is null or code_fails_since < now() - interval '15 minutes');
  -- Lukitus estää rajan kiertämisen rinnakkaisilla pyynnöillä.
  select p.code_fails into fails from penkki.profiles p where p.user_id = me for update;
  if fails is null then return 'no_profile'; end if;
  if fails >= 10 then return 'too_many'; end if;

  select c.user_id into friend from penkki.codes c
  where c.code = upper(regexp_replace(p_code, '\s', '', 'g')) and c.expires_at > now();
  if friend is null then
    update penkki.profiles set code_fails = code_fails + 1 where user_id = me;
    return 'expired';
  end if;
  if friend = me then return 'own'; end if;
  insert into penkki.friendships (user_a, user_b)
  values (least(me, friend), greatest(me, friend))
  on conflict do nothing;
  return 'ok';
end;
$$;

-- Kaverin poisto mitätöi nyt myös koodin.
create or replace function public.penkki_remove_friend(p_id uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from penkki.friendships
  where user_a = least((select auth.uid()), p_id) and user_b = greatest((select auth.uid()), p_id);
  -- Vanha linkki ja koodi mitätöidään, ettei poistettu kaveri palaa niillä takaisin.
  delete from penkki.invites where user_id = (select auth.uid());
  delete from penkki.codes where user_id = (select auth.uid());
$$;

revoke execute on function public.penkki_code(), public.penkki_accept_code(text) from public, anon, authenticated;
grant execute on function public.penkki_code(), public.penkki_accept_code(text) to authenticated;
