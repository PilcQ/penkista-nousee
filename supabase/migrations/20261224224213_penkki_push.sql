-- Penkistä Nousee: ilmoitukset puhelimeen ja tietokoneelle, myös kun sovellus on kiinni.
--
--   * Penkkivuosi 27.12., treenitauko (8 ja 21 päivää), merkkipäivä päivää ennen ja kaverien viestit
--   * valmiiksi päällä ovat kaikki paitsi merkkipäivät (Jukan päätös 25.12.2026). Laite kysyy luvan aina itse
--   * enintään yksi ilmoitus päivässä klo 10 alkaen, paitsi kavereilta. Yöllä klo 22–8 ei lähetetä
--   * kaverin viesti odottaa 2 minuuttia ja lähtee vain, jos se on silloin yhä voimassa: peruttu tsemppi tai
--     korjattu nosto ei ilmoita
--   * ajastus kutsuu minuutin välein funktiota penkki.push_tick, ja se herättää lähettäjän
--     (supabase/functions/penkki-push) vain, kun lähetettävää on

alter table penkki.profiles
  add column push_kinds text[] not null default '{year,break,friends}'
    check (push_kinds <@ '{year,break,friends,day}'::text[] and cardinality(push_kinds) <= 4);

create table penkki.push_devices (
  endpoint text primary key,     -- osoite, jonka selaimen push-palvelu on antanut laitteelle
  user_id uuid not null references penkki.profiles (user_id) on delete cascade,
  p256dh text not null,          -- viestin salaukseen: vain laite voi avata sen
  auth text not null,
  saved_at timestamptz not null default now()
);
create index push_devices_user_id_idx on penkki.push_devices (user_id);

create table penkki.pushes (
  id bigint primary key generated always as identity,
  user_id uuid not null references penkki.profiles (user_id) on delete cascade,
  kind text not null check (kind in ('year', 'break', 'day', 'ask', 'cheer', 'test')),
  key text not null,             -- samasta asiasta ilmoitetaan vain kerran
  title text,                    -- kaverin viestin teksti tehdään vasta lähetettäessä
  body text,
  friend_id uuid references penkki.profiles (user_id) on delete cascade,
  kg numeric,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  tries integer not null default 0,
  done_at timestamptz,
  unique (user_id, key)
);
create index pushes_friend_id_idx on penkki.pushes (friend_id);
create index pushes_waiting_idx on penkki.pushes (created_at) where done_at is null;

create table penkki.push_config (
  only_row boolean primary key default true check (only_row),
  secret uuid not null default gen_random_uuid(),   -- ajastus todistaa tällä olevansa oikea kutsuja
  vapid_private jsonb,                              -- lähettäjä luo avaimet ensimmäisellä kutsulla
  vapid_public text,
  daily_on date                                     -- päivä, jonka ilmoitukset on jo valittu
);
insert into penkki.push_config default values;

alter table penkki.push_devices enable row level security;
alter table penkki.pushes enable row level security;
alter table penkki.push_config enable row level security;

/* ---------- Kaverien viestit ---------- */

create function penkki.has_push(p_user uuid, p_kind text) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from penkki.profiles p where p.user_id = p_user and p_kind = any (p.push_kinds))
    and exists (select 1 from penkki.push_devices d where d.user_id = p_user);
$$;

-- Pyytääkö nostaja kaverilta vahvistusta nostolle p_kg juuri nyt. Sama sääntö kuin penkki_friends-funktion asks_me.
create function penkki.asks_now(p_user uuid, p_friend uuid, p_kg numeric) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from penkki.profiles p
    where p.user_id = p_user and p.lift = p_kg and p.vis_lift <> 'me' and p.confirmed_lift is distinct from p.lift
      and penkki.is_asked(p.user_id, p_friend, p.ask_chosen)
      and p_friend in (select f.id from penkki.friend_ids(p_user) f)
      and not exists (select 1 from penkki.declines d where d.user_id = p_user and d.declined_by = p_friend and d.kg = p.lift)
  );
$$;

create function penkki.cheers_now(p_user uuid, p_friend uuid, p_kg numeric) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from penkki.cheers c join penkki.profiles p on p.user_id = c.user_id
    where c.user_id = p_user and c.cheered_by = p_friend and c.kg = p_kg and p.lift = p_kg
  );
$$;

create function penkki.queue_asks(p_user uuid) returns void
language sql set search_path = ''
as $$
  insert into penkki.pushes (user_id, kind, key, friend_id, kg)
  select f.id, 'ask', 'ask:' || p_user || ':' || trim_scale(p.lift), p_user, p.lift
  from penkki.profiles p cross join penkki.friend_ids(p_user) f
  where p.user_id = p_user and penkki.has_push(f.id, 'friends') and penkki.asks_now(p_user, f.id, p.lift)
  on conflict (user_id, key) do nothing;
$$;

create function penkki.push_after_profile() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform penkki.queue_asks(new.user_id);
  return null;
end;
$$;
create trigger push_after_profile after update of lift, vis_lift, ask_chosen on penkki.profiles
  for each row when (new.lift is not null
    and (new.lift, new.vis_lift, new.ask_chosen) is distinct from (old.lift, old.vis_lift, old.ask_chosen))
  execute function penkki.push_after_profile();
create trigger push_after_asked after insert on penkki.asked
  for each row execute function penkki.push_after_profile();

create function penkki.push_after_cheer() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if penkki.has_push(new.user_id, 'friends') then
    insert into penkki.pushes (user_id, kind, key, friend_id, kg)
    values (new.user_id, 'cheer', 'cheer:' || new.cheered_by || ':' || trim_scale(new.kg), new.cheered_by, new.kg)
    on conflict (user_id, key) do nothing;
  end if;
  return null;
end;
$$;
create trigger push_after_cheer after insert or update on penkki.cheers
  for each row execute function penkki.push_after_cheer();

/* ---------- Päivän ilmoitus ---------- */

-- Juhlapyhät ja teemapäivät, joista saa merkin. Samat nimet ja päivät kuin sovelluksessa (badges.js: HOLIDAYS).
create function penkki.badge_days(p_year integer) returns table (name text, emoji text, day_from date, day_to date)
language plpgsql immutable set search_path = ''
as $$
declare
  a integer := p_year % 19;
  b integer := p_year / 100;
  c integer := p_year % 100;
  h integer;
  l integer;
  n integer;
  easter date;
  midsummer date := make_date(p_year, 6, 26) - (extract(dow from make_date(p_year, 6, 26))::integer + 1) % 7;
begin
  -- Pääsiäissunnuntai (Meeus–Jones–Butcher)
  h := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
  l := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  n := h + l - 7 * ((a + 11 * h + 22 * l) / 451) + 114;
  easter := make_date(p_year, n / 31, n % 31 + 1);
  return query
  select d.name, d.emoji, d.day - d.before, d.day + d.after
  from (values
    ('Uuden vuoden startti', '🎆', make_date(p_year, 1, 1), 2, 2),
    ('Pääsiäismuna', '🐣', easter, 2, 2),
    ('Vappupumppi', '🎈', make_date(p_year, 5, 1), 2, 1),
    ('Juhannusnosto', '🌞', midsummer, 2, 0),
    ('Itsenäinen suoritus', '🇫🇮', make_date(p_year, 12, 6), 2, 2),
    ('Joulupunnerrus', '🎅', make_date(p_year, 12, 25), 2, 2),
    ('Runebergin torttu', '🧁', make_date(p_year, 2, 5), 0, 0),
    ('Saamelaisten kansallispäivä', '💙', make_date(p_year, 2, 6), 0, 0),
    ('Sydämellinen nosto', '💝', make_date(p_year, 2, 14), 0, 0),
    ('Sammon takoja', '🔨', make_date(p_year, 2, 28), 0, 0),
    ('Ei aprillipila', '🤡', make_date(p_year, 4, 1), 0, 0),
    ('Voiman päivä', '🌌', make_date(p_year, 5, 4), 0, 0)
  ) as d (name, emoji, day, before, after);
end;
$$;

/* Valitsee jokaiselle enintään yhden päivän ilmoituksen: ensin Penkkivuosi, sitten merkkipäivä, sitten treenitauko.
   Väliin jäänyt Penkkivuosi tai treenitauko ehtii vielä seuraavina päivinä. */
create function penkki.queue_daily(p_today date) returns void
language sql set search_path = ''
as $$
  with people as (
    select p.user_id, p.push_kinds,
      -- Päivä tulee laitteelta: virheellinen ei saa pysäyttää muiden ilmoituksia.
      (select case when pg_input_is_valid(x.day, 'date') then x.day::date end from (select penkki.last_day(p.user_id) as day) x) as last_day
    from penkki.profiles p
    where exists (select 1 from penkki.push_devices d where d.user_id = p.user_id)
  ), options as (
    select u.user_id, 1 as rank, 'year' as kind, 'year:' || extract(year from p_today) as key,
      '🎆 Penkkivuosi ' || extract(year from p_today) || ' on valmis' as title,
      'Katso, paljonko nostit vuoden aikana.' as body
    from people u
    where to_char(p_today, 'MM-DD') between '12-27' and '12-31'
      and extract(year from u.last_day) = extract(year from p_today)
    union all
    select u.user_id, 2, 'day', 'day:' || s.name || ':' || s.day_from,
      s.emoji || case when s.day_from = s.day_to then ' Huomenna: ' else ' Huomenna alkaa: ' end || s.name,
      case when s.day_from = s.day_to then 'Treenaa huomenna, niin saat merkin.'
        else 'Treenaa viimeistään ' || to_char(s.day_to, 'FMDD.FMMM.') || ', niin saat merkin.' end
    from people u
    cross join lateral (
      select * from penkki.badge_days(extract(year from p_today + 1)::integer)
      union all
      select * from penkki.badge_days(extract(year from p_today + 1)::integer + 1)   -- uusivuosi alkaa jo joulukuussa
    ) s
    -- Yhden päivän merkistä ei ilmoiteta, jos on treenattu tänään: huomenna on parempi levätä.
    where s.day_from = p_today + 1 and not (s.day_from = s.day_to and u.last_day is not distinct from p_today)
    union all
    select u.user_id, 3, 'break', 'break' || g.after || ':' || u.last_day,
      'Edellisestä penkkitreenistä on ' || (p_today - u.last_day) || ' päivää',
      g.body
    from people u
    join (values
      (8, 20, 'Yksikin treeni viikossa auttaa pitämään kehitystä yllä.'),
      (21, 27, 'Voima alkaa yleensä heiketä noin kolmen viikon tauon jälkeen. Aloita tavallista kevyemmillä painoilla.')
    ) as g (after, before, body) on p_today - u.last_day between g.after and g.before
  )
  insert into penkki.pushes (user_id, kind, key, title, body)
  select distinct on (o.user_id) o.user_id, o.kind, o.key, o.title, o.body
  from options o join people u on u.user_id = o.user_id
  where o.kind = any (u.push_kinds)
    and not exists (select 1 from penkki.pushes q where q.user_id = o.user_id and q.key = o.key)
  order by o.user_id, o.rank, o.key;
$$;

/* ---------- Lähetys ---------- */

-- Lähetettävissä juuri nyt. Kokeilu lähtee heti, muut vain päivällä ja kaverin viesti 2 minuutin kuluttua.
create function penkki.due_pushes(p_now timestamptz) returns setof penkki.pushes
language sql stable set search_path = ''
as $$
  select * from penkki.pushes q
  where q.done_at is null and q.tries < 3
    and (q.claimed_at is null or q.claimed_at < p_now - interval '5 minutes')
    and (q.kind = 'test' or (
      extract(hour from p_now at time zone 'Europe/Helsinki') between 8 and 21
      and (q.friend_id is null or q.created_at < p_now - interval '2 minutes')));
$$;

-- Lähettäjä hakee tällä lähetettävät: rivi jokaista laitetta kohti.
create function penkki.claim_pushes(p_now timestamptz default now())
returns table (id bigint, title text, body text, url text, tag text, ttl integer, endpoint text, p256dh text, auth text)
language plpgsql set search_path = ''
as $$
begin
  -- Vanhentuneet, perutut ja pois valitut
  delete from penkki.pushes q
  where q.done_at is null and (
    q.created_at < p_now - interval '24 hours'
    or (q.kind = 'ask' and not penkki.asks_now(q.friend_id, q.user_id, q.kg))
    or (q.kind = 'cheer' and not penkki.cheers_now(q.user_id, q.friend_id, q.kg))
    or (q.kind <> 'test' and not penkki.has_push(q.user_id, case when q.friend_id is null then q.kind else 'friends' end)));

  return query
  with claimed as (
    update penkki.pushes q set claimed_at = p_now, tries = q.tries + 1
    where q.id in (select d.id from penkki.due_pushes(p_now) d)
    returning q.*
  )
  select c.id,
    case c.kind
      when 'ask' then n.name || ' pyytää vahvistusta'
      when 'cheer' then n.name || ' tsemppaa ennätystäsi ' || (
        select h.emoji from penkki.cheers h where h.user_id = c.user_id and h.cheered_by = c.friend_id)
      else c.title end,
    case c.kind
      when 'ask' then 'Näitkö noston ' || n.kg || ' kg? Vahvista se sovelluksessa.'
      when 'cheer' then 'Raskain nostosi on ' || n.kg || ' kg.'
      else c.body end,
    case when c.friend_id is null and c.kind <> 'test' then '#treenit' when c.kind = 'test' then '#profiili' else '#kaverit' end,
    c.key,
    case when c.friend_id is null then 12 * 3600 else 24 * 3600 end,
    d.endpoint, d.p256dh, d.auth
  from claimed c
  join penkki.push_devices d on d.user_id = c.user_id
  cross join lateral (select
    coalesce((select f.nickname from penkki.profiles f where f.user_id = c.friend_id and f.vis_nickname <> 'me'), 'Kaverisi') as name,
    replace(trim_scale(c.kg)::text, '.', ',') as kg) n;
end;
$$;

-- Ajetaan minuutin välein. Edge Functionia kutsutaan vain, kun lähetettävää on tai avaimet puuttuvat.
create function penkki.push_tick(p_now timestamptz default now()) returns void
language plpgsql set search_path = ''
as $$
declare
  today constant date := (p_now at time zone 'Europe/Helsinki')::date;
  hour constant integer := extract(hour from p_now at time zone 'Europe/Helsinki');
begin
  if hour between 10 and 20 then
    update penkki.push_config set daily_on = today where daily_on is distinct from today;
    if found then
      perform penkki.queue_daily(today);
      delete from penkki.pushes where created_at < p_now - interval '60 days';
    end if;
  end if;

  if exists (select 1 from penkki.due_pushes(p_now)) or exists (select 1 from penkki.push_config where vapid_public is null) then
    perform net.http_post(
      url := 'https://ucdpjogkfwougtswreta.supabase.co/functions/v1/penkki-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select secret from penkki.push_config)),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  end if;
end;
$$;

/* ---------- Sovelluksen käyttämät funktiot ---------- */

-- public_key on null, kunnes lähettäjä on luonut avaimet. Silloin sovellus ei vielä tarjoa ilmoituksia.
create function public.penkki_push_settings() returns table (public_key text, kinds text[])
language sql stable security definer set search_path = ''
as $$
  select c.vapid_public, p.push_kinds
  from penkki.push_config c cross join penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

create function public.penkki_save_push_kinds(p_kinds text[]) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set push_kinds = p_kinds where user_id = (select auth.uid());
$$;

-- Tallentaa laitteen kirjautuneelle käyttäjälle. Saman laitteen edellinen käyttäjä ei saa siihen enää ilmoituksia.
create function public.penkki_save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from penkki.profiles where user_id = me) then raise exception 'no profile' using errcode = '42501'; end if;
  -- Lähettäjä avaa vain tunnettujen push-palvelujen osoitteita.
  if length(p_endpoint) > 1000 or p_endpoint !~
    '^https://(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[^\s]+$'
    or p_p256dh !~ '^[A-Za-z0-9_-]{87}$' or p_auth !~ '^[A-Za-z0-9_-]{22}$'
  then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  insert into penkki.push_devices as d (endpoint, user_id, p256dh, auth) values (p_endpoint, me, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, saved_at = now();
  delete from penkki.push_devices d where d.user_id = me and d.endpoint in (
    select o.endpoint from penkki.push_devices o where o.user_id = me order by o.saved_at desc, o.endpoint offset 10);
end;
$$;

create function public.penkki_delete_push(p_endpoint text) returns void
language sql security definer set search_path = ''
as $$
  delete from penkki.push_devices where endpoint = p_endpoint and user_id = (select auth.uid());
$$;

-- Kokeilu käyttäjän omille laitteille, enintään kerran minuutissa.
create function public.penkki_test_push() returns void
language sql security definer set search_path = ''
as $$
  insert into penkki.pushes (user_id, kind, key, title, body)
  select d.user_id, 'test', 'test:' || date_trunc('minute', now()), 'Ilmoitukset toimivat 💪', 'Tältä Penkistä Nousee -ilmoitus näyttää.'
  from penkki.push_devices d where d.user_id = (select auth.uid()) limit 1
  on conflict (user_id, key) do nothing;
$$;

/* ---------- Oikeudet ja ajastus ---------- */

revoke all on penkki.push_devices, penkki.pushes, penkki.push_config from public, anon, authenticated;
revoke execute on function
  penkki.has_push(uuid, text), penkki.asks_now(uuid, uuid, numeric), penkki.cheers_now(uuid, uuid, numeric), penkki.queue_asks(uuid),
  penkki.push_after_profile(), penkki.push_after_cheer(), penkki.badge_days(integer), penkki.queue_daily(date),
  penkki.due_pushes(timestamptz), penkki.claim_pushes(timestamptz), penkki.push_tick(timestamptz),
  public.penkki_push_settings(), public.penkki_save_push_kinds(text[]), public.penkki_save_push(text, text, text),
  public.penkki_delete_push(text), public.penkki_test_push()
from public, anon, authenticated;
grant execute on function
  public.penkki_push_settings(), public.penkki_save_push_kinds(text[]), public.penkki_save_push(text, text, text),
  public.penkki_delete_push(text), public.penkki_test_push()
to authenticated;

select cron.schedule('penkki-push', '* * * * *', 'select penkki.push_tick()');
