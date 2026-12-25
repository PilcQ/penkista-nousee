-- Penkistä Nousee: tuttujen haku lempinimellä, kaveripyynnöt ja sali (Jukan päätös 25.12.2026).
--
--   * findable: null = ei vielä kysytty, false = ei, true = käyttäjän saa löytää. Vain hän itse voi sallia sen
--   * haku palauttaa lempinimen ja kaikille näytettävän kaupungin, ei tuloksia eikä salia
--   * pyynnössä on valmis tervehdys, ei vapaata tekstiä. Saaja näkee lähettäjästä kavereille sallitut tulokset ja
--     merkit sekä sen, onko heillä sama sali. Salin nimeä ja kaupunkia ei näytetä, koska niihin voi kirjoittaa mitä vain
--   * samaa salia ei kerrota hakijalle: salia vaihtamalla voisi muuten selvittää, missä joku treenaa
--   * lähettäjä ei saa tietää hylkäämisestä eikä estosta: pyyntö näyttää odottavan 30 päivää

alter table penkki.profiles
  add column gym text check (gym = btrim(gym) and char_length(gym) between 1 and 60),
  add column trains_home boolean not null default false,
  add column vis_gym text not null default 'friends' check (vis_gym in ('me', 'friends')),
  add column findable boolean;

create table penkki.friend_requests (
  from_id uuid not null references penkki.profiles (user_id) on delete cascade,
  to_id uuid not null references penkki.profiles (user_id) on delete cascade,
  greeting text check (greeting in ('known', 'gym', 'seen')),   -- tekstit: social.js, GREETINGS
  created_at timestamptz not null default now(),
  declined_at timestamptz,
  cancelled boolean not null default false,   -- peruttu hylkäämisen jälkeen: rivi muistaa hylkäyksen
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index friend_requests_to_id_idx on penkki.friend_requests (to_id);

create table penkki.blocks (
  user_id uuid not null references penkki.profiles (user_id) on delete cascade,
  blocked_id uuid not null references penkki.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id),
  check (user_id <> blocked_id)
);
create index blocks_blocked_id_idx on penkki.blocks (blocked_id);

alter table penkki.friend_requests enable row level security;
alter table penkki.blocks enable row level security;
revoke all on penkki.friend_requests, penkki.blocks from public, anon, authenticated;

/* ---------- Apufunktiot ---------- */

create function penkki.has_blocked(p_user uuid, p_other uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from penkki.blocks b where b.user_id = p_user and b.blocked_id = p_other);
$$;

-- Odottaako saaja vielä vastausta tähän pyyntöön.
create function penkki.requests_now(p_from uuid, p_to uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from penkki.friend_requests r
    where r.from_id = p_from and r.to_id = p_to and r.declined_at is null and r.created_at > now() - interval '30 days');
$$;

-- Miten löydettävä käyttäjä p_other näkyy käyttäjälle p_me: friend, sent, received tai none. null = ei löydettävissä.
create function penkki.relation(p_me uuid, p_other uuid) returns text
language sql stable set search_path = ''
as $$
  select case
    when p_other in (select f.id from penkki.friend_ids(p_me) f) then 'friend'
    when exists (
      select 1 from penkki.friend_requests r where r.from_id = p_me and r.to_id = p_other
        and not r.cancelled and r.created_at > now() - interval '30 days') then 'sent'
    when penkki.requests_now(p_other, p_me) then 'received'
    else 'none' end
  from penkki.profiles p
  where p.user_id = p_other and p_other <> p_me and p.findable
    and not penkki.has_blocked(p_me, p_other) and not penkki.has_blocked(p_other, p_me);
$$;

-- Käyttäjälle tulleet avoimet pyynnöt, uusin ensin. Lempinimi näkyy aina: siitä kerrotaan lähettäjälle ennen lähetystä.
create function penkki.requests(p_user uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.user_id,
    'nickname', p.nickname,
    'greeting', r.greeting,
    'lift', case when p.vis_lift <> 'me' then p.lift end,
    'max', case when p.vis_max <> 'me' then p.max end,
    'badges', p.badges,   -- piilotettuja ei ole tallennettu
    'same_gym', p.vis_gym <> 'me' and coalesce(
      lower(regexp_replace(p.gym, '\s+', ' ', 'g')) = lower(regexp_replace(me.gym, '\s+', ' ', 'g')), false)
  ) order by r.created_at desc, p.user_id), '[]')
  from penkki.friend_requests r
  join penkki.profiles p on p.user_id = r.from_id
  join penkki.profiles me on me.user_id = r.to_id
  where r.to_id = p_user and penkki.requests_now(r.from_id, r.to_id);
$$;

-- Kaveruus syntyy pyynnöllä, linkillä tai koodilla. Kummankaan pyyntöä tai estoa ei enää tarvita.
create function penkki.friends_now() returns trigger
language plpgsql set search_path = ''
as $$
begin
  delete from penkki.friend_requests where (from_id, to_id) in ((new.user_a, new.user_b), (new.user_b, new.user_a));
  delete from penkki.blocks where (user_id, blocked_id) in ((new.user_a, new.user_b), (new.user_b, new.user_a));
  return null;
end;
$$;
create trigger friends_now after insert on penkki.friendships
  for each row execute function penkki.friends_now();

/* ---------- Haku ja pyynnöt ---------- */

-- Hakee lempinimen tai sen jonkin sanan alulla. Alle 3 merkin haku löytää vain täsmälleen saman lempinimen.
create function public.penkki_search(p_name text)
returns table (id uuid, nickname text, city text, relation text)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, p.nickname, case when p.vis_city = 'all' then p.city end, x.relation
  from (select lower(btrim(p_name)) as name) q
  join penkki.profiles me on me.user_id = (select auth.uid())
  join penkki.profiles p on p.findable and q.name <> '' and (
    lower(p.nickname) = q.name
    or (char_length(q.name) >= 3 and position(' ' || q.name in ' ' || lower(p.nickname)) > 0))
  cross join lateral (select penkki.relation(me.user_id, p.user_id) as relation) x
  where x.relation is not null
  order by lower(p.nickname) <> q.name, lower(p.nickname), p.user_id
  limit 10;
$$;

-- Palauttaa ok, friends (toinen oli jo pyytänyt), unavailable (ei löydettävissä), too_many tai no_profile.
create function public.penkki_send_request(p_id uuid, p_greeting text default null) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  now_is text;
begin
  -- Lukitus estää rajan kiertämisen rinnakkaisilla pyynnöillä.
  perform 1 from penkki.profiles p where p.user_id = me for update;
  if not found then return 'no_profile'; end if;
  now_is := penkki.relation(me, p_id);
  if now_is is null then return 'unavailable'; end if;
  if now_is = 'friend' then return 'friends'; end if;
  if now_is = 'sent' then return 'ok'; end if;
  if now_is = 'received' then
    insert into penkki.friendships (user_a, user_b) values (least(me, p_id), greatest(me, p_id)) on conflict do nothing;
    return 'friends';
  end if;
  delete from penkki.friend_requests r where r.from_id = me and r.created_at <= now() - interval '30 days';
  -- Hylätyt lasketaan mukaan, jottei hylkäämistä voi päätellä rajasta.
  if (select count(*) from penkki.friend_requests r where r.from_id = me and not r.cancelled) >= 10 then return 'too_many'; end if;
  -- Hylätty ja peruttu pyyntö näyttää taas lähetetyltä, mutta saaja ei näe sitä.
  insert into penkki.friend_requests as r (from_id, to_id, greeting) values (me, p_id, p_greeting)
  on conflict (from_id, to_id) do update set cancelled = false;
  if penkki.requests_now(me, p_id) and penkki.has_push(p_id, 'friends') then
    insert into penkki.pushes (user_id, kind, key, friend_id) values (p_id, 'request', 'request:' || me, me)
    on conflict (user_id, key) do nothing;
  end if;
  return 'ok';
end;
$$;

create function public.penkki_cancel_request(p_id uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from penkki.friend_requests where from_id = (select auth.uid()) and to_id = p_id and declined_at is null;
  update penkki.friend_requests set cancelled = true where from_id = (select auth.uid()) and to_id = p_id;
$$;

-- p_answer: accept, decline tai block. Palauttaa ok tai gone (pyyntö on peruttu tai vanhentunut).
create function public.penkki_answer_request(p_id uuid, p_answer text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if p_answer is null or p_answer not in ('accept', 'decline', 'block') then
    raise exception 'invalid answer' using errcode = '22023';
  end if;
  perform 1 from penkki.friend_requests r where r.from_id = p_id and r.to_id = me for update;
  if not penkki.requests_now(p_id, me) then return 'gone'; end if;
  if p_answer = 'accept' then
    insert into penkki.friendships (user_a, user_b) values (least(me, p_id), greatest(me, p_id)) on conflict do nothing;
    return 'ok';
  end if;
  update penkki.friend_requests set declined_at = now() where from_id = p_id and to_id = me;
  if p_answer = 'block' then
    insert into penkki.blocks (user_id, blocked_id) values (me, p_id) on conflict do nothing;
    delete from penkki.friend_requests where from_id = me and to_id = p_id;
  end if;
  return 'ok';
end;
$$;

create function public.penkki_unblock(p_id uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from penkki.blocks where user_id = (select auth.uid()) and blocked_id = p_id;
$$;

create function public.penkki_set_findable(p_findable boolean) returns void
language sql security definer set search_path = ''
as $$
  update penkki.profiles set findable = p_findable where user_id = (select auth.uid());
$$;

/* ---------- Estetty ei pääse kaveriksi linkillä tai koodilla ---------- */

create or replace function public.penkki_accept_invite(p_token uuid) returns text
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
  if penkki.has_blocked(inviter, me) then return 'expired'; end if;
  insert into penkki.friendships (user_a, user_b)
  values (least(me, inviter), greatest(me, inviter))
  on conflict do nothing;
  return 'ok';
end;
$$;

create or replace function public.penkki_accept_code(p_code text) returns text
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
  if penkki.has_blocked(friend, me) then return 'expired'; end if;
  insert into penkki.friendships (user_a, user_b)
  values (least(me, friend), greatest(me, friend))
  on conflict do nothing;
  return 'ok';
end;
$$;

/* ---------- Profiili, kaverit ja Hall of Fame ---------- */

drop function public.penkki_save_profile(text, text, text, text, text, text, text, boolean, text, text);
create function public.penkki_save_profile(
  p_nickname text, p_city text, p_vis_nickname text, p_vis_lift text, p_vis_max text, p_vis_city text,
  p_vis_records text default null, p_joint boolean default null, p_vis_last_day text default null,
  p_vis_goal text default null, p_gym text default null, p_trains_home boolean default null,
  p_vis_gym text default null, p_findable boolean default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into penkki.profiles as p (user_id, nickname, city, vis_nickname, vis_lift, vis_max, vis_city, vis_records, joint, vis_last_day, vis_goal, gym, trains_home, vis_gym, findable)
  values (auth.uid(), btrim(p_nickname), nullif(btrim(p_city), ''), p_vis_nickname, p_vis_lift, p_vis_max, p_vis_city, p_vis_records,
    coalesce(p_joint, true), coalesce(p_vis_last_day, 'me'), coalesce(p_vis_goal, 'me'),
    case when p_trains_home then null else nullif(btrim(p_gym), '') end, coalesce(p_trains_home, false), coalesce(p_vis_gym, 'friends'), p_findable)
  on conflict (user_id) do update set
    nickname = excluded.nickname,
    city = excluded.city,
    vis_nickname = excluded.vis_nickname,
    vis_lift = excluded.vis_lift,
    vis_max = excluded.vis_max,
    vis_city = excluded.vis_city,
    vis_records = coalesce(p_vis_records, p.vis_records),
    joint = coalesce(p_joint, p.joint),
    vis_last_day = coalesce(p_vis_last_day, p.vis_last_day),
    vis_goal = coalesce(p_vis_goal, p.vis_goal),
    -- Vanha sovellusversio ei lähetä salia eikä löytämislupaa. Tyhjä sali poistaa tiedon.
    gym = case when p_trains_home then null when p_gym is null then p.gym else nullif(btrim(p_gym), '') end,
    trains_home = coalesce(p_trains_home, p.trains_home),
    vis_gym = coalesce(p_vis_gym, p.vis_gym),
    findable = coalesce(p_findable, p.findable),
    -- Vain itselle näkyvää tulosta ei pidetä palvelimella. Merkit ja ennätyksen sovellus lähettää heti uudelleen.
    lift = case when excluded.vis_lift = 'me' then null else p.lift end,
    max = case when excluded.vis_max = 'me' then null else p.max end,
    growth = case when excluded.vis_max = 'me' then null else p.growth end,
    growth_before = case when excluded.vis_max = 'me' then null else p.growth_before end,
    badges = '{}',
    record_date = null,
    record_gain = null;
end;
$$;

-- requests: tulleet kaveripyynnöt, blocked: käyttäjän itse estämät.
drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text,
  confirmed_lift numeric, declined_lift numeric, ask_chosen boolean, ask_open boolean, vis_records text,
  confirm_count integer, awards jsonb, joint boolean, friends_today integer, vis_last_day text, vis_goal text,
  gym text, trains_home boolean, vis_gym text, findable boolean, requests jsonb, blocked jsonb)
language sql stable security definer set search_path = ''
as $$
  select p.nickname, p.city, p.vis_nickname, p.vis_lift, p.vis_max, p.vis_city, p.confirmed_lift,
    case when p.confirmed_lift is distinct from p.lift
      and exists (select 1 from penkki.declines d where d.user_id = p.user_id and d.kg = p.lift) then p.lift end,
    p.ask_chosen,
    not p.ask_chosen or exists (
      select 1 from penkki.asked a
      where a.user_id = p.user_id and not exists (
        select 1 from penkki.declines d where d.user_id = a.user_id and d.declined_by = a.friend_id and d.kg = p.lift
      )
    ),
    p.vis_records,
    (select count(*)::integer from penkki.confirmations c where c.user_id = p.user_id and c.kg = p.confirmed_lift),
    (select coalesce(jsonb_object_agg(x.badge, jsonb_build_object('count', x.times, 'date', x.earned_on)), '{}')
      from (
        select w.badge, w.times, w.earned_on from penkki.awards w where w.user_id = p.user_id
        union all
        select g.badge, count(*)::integer, max(g.day)
        from (
          select case j.size when 2 then 'pair' when 3 then 'trio' else 'quad' end as badge, j.day
          from penkki.joint_days j where j.user_id = p.user_id
        ) g
        group by g.badge
      ) x),
    p.joint,
    case when p.joint then (
      select count(*)::integer from penkki.friend_ids(p.user_id) f
      join penkki.profiles q on q.user_id = f.id
      where q.joint and penkki.trained_on(q.user_id, (now() at time zone 'Europe/Helsinki')::date)
    ) else 0 end,
    p.vis_last_day,
    p.vis_goal,
    p.gym, p.trains_home, p.vis_gym, p.findable,
    penkki.requests(p.user_id),
    (select coalesce(jsonb_agg(jsonb_build_object('id', b.blocked_id, 'nickname', q.nickname) order by b.created_at desc), '[]')
      from penkki.blocks b join penkki.profiles q on q.user_id = b.blocked_id where b.user_id = p.user_id)
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric, declined_lift numeric,
  asks_me boolean, is_asked boolean, growth numeric, growth_before numeric, cheer text, cheered_me text,
  badges text[], record_date date, record_gain numeric, confirm_count integer, can_confirm boolean, last_day text, goal numeric,
  gym text, trains_home boolean)
language sql stable security definer set search_path = ''
as $$
  select p.user_id,
    case when p.vis_nickname <> 'me' then p.nickname end,
    case when p.vis_city <> 'me' then p.city end,
    case when p.vis_lift <> 'me' then p.lift end,
    case when p.vis_max <> 'me' then p.max end,
    case when p.vis_lift <> 'me' then p.confirmed_lift end,
    case when p.vis_lift <> 'me' and d.kg = p.lift then p.lift end,
    asked.yes and p.confirmed_lift is distinct from p.lift,
    exists (select 1 from penkki.asked a where a.user_id = (select auth.uid()) and a.friend_id = p.user_id),
    case when p.vis_max <> 'me' and p.growth_month = m.month then p.growth end,
    case when p.vis_max <> 'me' then
      case p.growth_month when m.month then p.growth_before when (m.month - interval '1 month')::date then p.growth end end,
    case when p.vis_lift <> 'me' and given.kg = p.lift then given.emoji end,
    case when got.kg = me.lift then got.emoji end,
    -- Piilotettuja ei ole tallennettu, joten nämä voi palauttaa sellaisinaan.
    p.badges, p.record_date, p.record_gain,
    case when p.vis_lift <> 'me' then
      (select count(*)::integer from penkki.confirmations c where c.user_id = p.user_id and c.kg = p.confirmed_lift) end,
    asked.yes and not exists (
      select 1 from penkki.confirmations c where c.user_id = p.user_id and c.confirmed_by = me.user_id and c.kg = p.lift),
    case when p.vis_last_day <> 'me' then penkki.last_day(p.user_id) end,
    case when p.vis_goal <> 'me' then penkki.goal(p.user_id) end,
    case when p.vis_gym <> 'me' then p.gym end,
    p.vis_gym <> 'me' and p.trains_home
  from penkki.friendships f
  cross join (select penkki.this_month() as month) m
  join penkki.profiles me on me.user_id = (select auth.uid())
  join penkki.profiles p on p.user_id = case when f.user_a = me.user_id then f.user_b else f.user_a end
  cross join lateral (
    select p.vis_lift <> 'me' and p.lift is not null and penkki.is_asked(p.user_id, me.user_id, p.ask_chosen) as yes
  ) asked
  left join penkki.declines d on d.user_id = p.user_id and d.declined_by = me.user_id
  left join penkki.cheers given on given.user_id = p.user_id and given.cheered_by = me.user_id
  left join penkki.cheers got on got.user_id = me.user_id and got.cheered_by = p.user_id
  where (select auth.uid()) in (f.user_a, f.user_b);
$$;

-- id ja relation vain, jos lempinimi näkyy kaikille ja käyttäjän saa löytää.
drop function public.penkki_hall_of_fame();
create function public.penkki_hall_of_fame()
returns table (nickname text, lift numeric, is_me boolean, max numeric, badges text[], id uuid, relation text)
language sql stable security definer set search_path = ''
as $$
  select case when p.vis_nickname = 'all' then p.nickname end, p.confirmed_lift, p.user_id = (select auth.uid()),
    case when p.vis_max = 'all' then p.max end,
    case when p.vis_records = 'all' then array(
      select b from unnest(p.badges) with ordinality as x (b, n)
      where p.vis_max = 'all' or b !~ '^(kg|growth|challenge)'
      order by n) else '{}' end,
    case when x.relation is not null then p.user_id end, x.relation
  from penkki.profiles p
  cross join lateral (select case when p.vis_nickname = 'all' then penkki.relation((select auth.uid()), p.user_id) end as relation) x
  where p.vis_lift = 'all' and p.confirmed_lift is not null
  order by p.confirmed_lift desc, p.confirmed_at
  limit 50;
$$;

/* ---------- Ilmoitus pyynnöstä ---------- */

alter table penkki.pushes drop constraint pushes_kind_check;
alter table penkki.pushes add constraint pushes_kind_check check (kind in ('year', 'break', 'day', 'ask', 'cheer', 'request', 'test'));

-- Muilta osin sama kuin migraatiossa penkki_cheer_words.
create or replace function penkki.claim_pushes(p_now timestamptz default now())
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
    or (q.kind = 'request' and not penkki.requests_now(q.friend_id, q.user_id))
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
      when 'request' then n.name || ' lähetti kaveripyynnön'
      when 'cheer' then n.name || ' tsemppaa ennätystäsi: ' || (
        select h.emoji || case h.emoji when '🔥' then ' Kova!' when '💪' then ' Vahva!' when '👏' then ' Hienoa!' else '' end
        from penkki.cheers h where h.user_id = c.user_id and h.cheered_by = c.friend_id)
      else c.title end,
    case c.kind
      when 'ask' then 'Näitkö noston ' || n.kg || ' kg? Vahvista se sovelluksessa.'
      when 'request' then 'Vastaa pyyntöön Kaverit-välilehdellä.'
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

/* ---------- Vanhat pyynnöt ---------- */

select cron.schedule('penkki-requests', '17 1 * * *',
  $$delete from penkki.friend_requests where created_at <= now() - interval '30 days'$$);

/* ---------- Oikeudet ---------- */

revoke execute on function
  penkki.has_blocked(uuid, uuid), penkki.requests_now(uuid, uuid), penkki.relation(uuid, uuid), penkki.requests(uuid), penkki.friends_now(),
  public.penkki_search(text), public.penkki_send_request(uuid, text), public.penkki_cancel_request(uuid),
  public.penkki_answer_request(uuid, text), public.penkki_unblock(uuid), public.penkki_set_findable(boolean),
  public.penkki_save_profile(text, text, text, text, text, text, text, boolean, text, text, text, boolean, text, boolean),
  public.penkki_my_profile(), public.penkki_friends(), public.penkki_hall_of_fame()
from public, anon, authenticated;
grant execute on function
  public.penkki_search(text), public.penkki_send_request(uuid, text), public.penkki_cancel_request(uuid),
  public.penkki_answer_request(uuid, text), public.penkki_unblock(uuid), public.penkki_set_findable(boolean),
  public.penkki_save_profile(text, text, text, text, text, text, text, boolean, text, text, text, boolean, text, boolean),
  public.penkki_my_profile(), public.penkki_friends(), public.penkki_hall_of_fame()
to authenticated;
