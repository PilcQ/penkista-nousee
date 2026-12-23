-- Penkistä Nousee: käyttäjätilit, kutsulinkit, kaverit ja näkyvyysasetukset.
--
-- Supabase-projekti on yhteinen toisten sovellusten kanssa, joten kaikki on erillään:
--   * taulut ovat omassa skeemassa penkki, jota rajapinta (Data API) ei näytä
--   * sovellus käyttää tauluja vain public.penkki_*-funktioiden kautta
-- Siirto toiseen projektiin: aja tämä tiedosto siellä ja kopioi skeeman penkki rivit ja tilit.
-- Poisto: drop schema penkki cascade ja drop function jokaiselle public.penkki_*-funktiolle.

create schema penkki;
revoke all on schema penkki from public;

create table penkki.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (nickname = btrim(nickname) and char_length(nickname) between 1 and 30),
  city text check (city = btrim(city) and char_length(city) between 1 and 60),
  lift numeric check (lift between 20 and 250),          -- raskain nosto, kg
  max numeric check (max between 20 and 500),            -- teoreettinen 1RM, kg
  -- Kuka näkee tiedon: me = vain minä, friends = kaverit, all = kaikki.
  vis_nickname text not null default 'friends' check (vis_nickname in ('me', 'friends', 'all')),
  vis_lift text not null default 'friends' check (vis_lift in ('me', 'friends', 'all')),
  vis_max text not null default 'friends' check (vis_max in ('me', 'friends', 'all')),
  vis_city text not null default 'me' check (vis_city in ('me', 'friends', 'all')),
  created_at timestamptz not null default now()
);

-- Yksi rivi kaveriparia kohti, pienempi id ensin.
create table penkki.friendships (
  user_a uuid not null references penkki.profiles (user_id) on delete cascade,
  user_b uuid not null references penkki.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_user_b_idx on penkki.friendships (user_b);

-- Yksi voimassa oleva linkki käyttäjää kohti. Samalla linkillä voi liittyä useampi kaveri.
create table penkki.invites (
  user_id uuid primary key references penkki.profiles (user_id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '30 days'
);

-- Varmistus: ilman sääntöjä kukaan ei pääse riveihin suoraan, vaikka skeema joskus avattaisiin.
alter table penkki.profiles enable row level security;
alter table penkki.friendships enable row level security;
alter table penkki.invites enable row level security;

/* ---------- Oma profiili ---------- */

create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text)
language sql stable security definer set search_path = ''
as $$
  select p.nickname, p.city, p.vis_nickname, p.vis_lift, p.vis_max, p.vis_city
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

create function public.penkki_save_profile(
  p_nickname text, p_city text, p_vis_nickname text, p_vis_lift text, p_vis_max text, p_vis_city text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into penkki.profiles as p (user_id, nickname, city, vis_nickname, vis_lift, vis_max, vis_city)
  values (auth.uid(), btrim(p_nickname), nullif(btrim(p_city), ''), p_vis_nickname, p_vis_lift, p_vis_max, p_vis_city)
  on conflict (user_id) do update set
    nickname = excluded.nickname,
    city = excluded.city,
    vis_nickname = excluded.vis_nickname,
    vis_lift = excluded.vis_lift,
    vis_max = excluded.vis_max,
    vis_city = excluded.vis_city,
    -- Vain itselle näkyvää tulosta ei pidetä palvelimella.
    lift = case when excluded.vis_lift = 'me' then null else p.lift end,
    max = case when excluded.vis_max = 'me' then null else p.max end;
end;
$$;

create function public.penkki_save_stats(p_lift numeric, p_max numeric) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set
    lift = case when vis_lift = 'me' then null else p_lift end,
    max = case when vis_max = 'me' then null else p_max end
  where user_id = (select auth.uid());
$$;

/* Poistaa tilin kokonaan. Huom: tilit ovat projektin yhteisiä. Jos toinen sovellus ottaa ne käyttöön,
   poista tässä vain rivi taulusta penkki.profiles. */
create function public.penkki_delete_account() returns void
language sql security definer set search_path = ''
as $$
  delete from auth.users where id = (select auth.uid());
$$;

/* ---------- Kaverit ---------- */

-- Palauttaa vain ne tiedot, jotka kaveri on sallinut. Piilotettu tieto on null.
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric)
language sql stable security definer set search_path = ''
as $$
  select p.user_id,
    case when p.vis_nickname <> 'me' then p.nickname end,
    case when p.vis_city <> 'me' then p.city end,
    case when p.vis_lift <> 'me' then p.lift end,
    case when p.vis_max <> 'me' then p.max end
  from penkki.friendships f
  join penkki.profiles p on p.user_id = case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end
  where (select auth.uid()) in (f.user_a, f.user_b);
$$;

create function public.penkki_remove_friend(p_id uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from penkki.friendships
  where user_a = least((select auth.uid()), p_id) and user_b = greatest((select auth.uid()), p_id);
  -- Vanha linkki mitätöidään, ettei poistettu kaveri palaa sillä takaisin.
  delete from penkki.invites where user_id = (select auth.uid());
$$;

/* ---------- Kutsut ---------- */

-- Oma kutsulinkki. Uusi tehdään, jos vanha puuttuu tai on vanhentunut tai p_renew on true.
create function public.penkki_invite(p_renew boolean default false)
returns table (token uuid, expires_at timestamptz)
language sql security definer set search_path = ''
as $$
  insert into penkki.invites as i (user_id)
  select p.user_id from penkki.profiles p where p.user_id = (select auth.uid())
  on conflict (user_id) do update set
    token = case when p_renew or i.expires_at < now() then excluded.token else i.token end,
    expires_at = case when p_renew or i.expires_at < now() then excluded.expires_at else i.expires_at end
  returning i.token, i.expires_at;
$$;

-- Kutsusivu näyttää kutsujan lempinimen myös kirjautumattomalle. Ei rivejä, jos linkki ei ole voimassa.
create function public.penkki_invite_info(p_token uuid) returns table (nickname text)
language sql stable security definer set search_path = ''
as $$
  select p.nickname
  from penkki.invites i join penkki.profiles p on p.user_id = i.user_id
  where i.token = p_token and i.expires_at > now();
$$;

-- Palauttaa ok, own (oma linkki), expired (ei voimassa) tai no_profile (lempinimi puuttuu).
create function public.penkki_accept_invite(p_token uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  inviter uuid;
begin
  if not exists (select 1 from penkki.profiles where user_id = me) then return 'no_profile'; end if;
  select i.user_id into inviter from penkki.invites i where i.token = p_token and i.expires_at > now();
  if inviter is null then return 'expired'; end if;
  if inviter = me then return 'own'; end if;
  insert into penkki.friendships (user_a, user_b)
  values (least(me, inviter), greatest(me, inviter))
  on conflict do nothing;
  return 'ok';
end;
$$;

/* ---------- Oikeudet ----------
   Supabase antaa uusille public-funktioille oletuksena oikeudet kaikille rooleille, joten ne poistetaan ensin. */

revoke execute on function
  public.penkki_my_profile(),
  public.penkki_save_profile(text, text, text, text, text, text),
  public.penkki_save_stats(numeric, numeric),
  public.penkki_delete_account(),
  public.penkki_friends(),
  public.penkki_remove_friend(uuid),
  public.penkki_invite(boolean),
  public.penkki_invite_info(uuid),
  public.penkki_accept_invite(uuid)
from public, anon, authenticated;

grant execute on function
  public.penkki_my_profile(),
  public.penkki_save_profile(text, text, text, text, text, text),
  public.penkki_save_stats(numeric, numeric),
  public.penkki_delete_account(),
  public.penkki_friends(),
  public.penkki_remove_friend(uuid),
  public.penkki_invite(boolean),
  public.penkki_invite_info(uuid),
  public.penkki_accept_invite(uuid)
to authenticated;

grant execute on function public.penkki_invite_info(uuid) to anon;
