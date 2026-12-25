-- Penkistä Nousee: tsemppi-ilmoitukseen sama sana kuin sovelluksen painikkeessa, esim. "Aada tsemppaa ennätystäsi: 🔥 Kova!".
-- Sanat ovat myös social.js:ssä (CHEERS). Muilta osin funktio on sama kuin migraatiossa penkki_push.

-- Lähettäjä hakee tällä lähetettävät: rivi jokaista laitetta kohti.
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
      when 'cheer' then n.name || ' tsemppaa ennätystäsi: ' || (
        select h.emoji || case h.emoji when '🔥' then ' Kova!' when '💪' then ' Vahva!' when '👏' then ' Hienoa!' else '' end
        from penkki.cheers h where h.user_id = c.user_id and h.cheered_by = c.friend_id)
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
