-- Penkistä Nousee: kaveri vahvistaa raskaimman noston, ja vahvistetut nostot pääsevät kaikkien käyttäjien listalle.
--
-- Säännöt pätevät täällä eivätkä vain käyttöliittymässä:
--   * vain kaveri voi vahvistaa, ja vain sen painon, joka on juuri nyt kaverin raskain nosto
--   * kaikkien listalle pääsee vain vahvistettu nosto, jonka omistaja on valinnut näkyväksi kaikille
--   * lempinimi näkyy listalla vain, jos sekin on valittu näkyväksi kaikille

alter table penkki.profiles
  add column confirmed_lift numeric,      -- suurin kaverin vahvistama nosto, kg
  add column confirmed_at timestamptz,
  add column confirmed_by uuid references penkki.profiles (user_id) on delete set null;
create index profiles_confirmed_by_idx on penkki.profiles (confirmed_by);

/* Vahvistus poistuu, kun nosto pienenee (esim. väärin kirjattu treeni poistetaan) tai muuttuu yksityiseksi.
   Kun nosto kasvaa, vanha vahvistus jää voimaan vanhalle painolle. */
create function penkki.drop_stale_confirmation() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.lift is null or new.lift < new.confirmed_lift then
    new.confirmed_lift := null;
    new.confirmed_at := null;
    new.confirmed_by := null;
  end if;
  return new;
end;
$$;
create trigger drop_stale_confirmation before update of lift on penkki.profiles
  for each row execute function penkki.drop_stale_confirmation();

-- Palauttaa ok tai changed (ei kaveri, nosto piilotettu tai paino muuttunut sillä välin).
create function public.penkki_confirm_lift(p_id uuid, p_kg numeric) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  update penkki.profiles p set confirmed_lift = p.lift, confirmed_at = now(), confirmed_by = me
  where p.user_id = p_id and p.lift = p_kg and p.vis_lift <> 'me'
    and p.confirmed_lift is distinct from p.lift
    and exists (
      select 1 from penkki.friendships f
      where f.user_a = least(me, p_id) and f.user_b = greatest(me, p_id)
    );
  return case when found then 'ok' else 'changed' end;
end;
$$;

-- Kaikkien käyttäjien lista: 50 parasta vahvistettua nostoa. Ei tunnisteita, vain lempinimi ja tulos.
create function public.penkki_hall_of_fame() returns table (nickname text, lift numeric, is_me boolean)
language sql stable security definer set search_path = ''
as $$
  select case when p.vis_nickname = 'all' then p.nickname end, p.confirmed_lift, p.user_id = (select auth.uid())
  from penkki.profiles p
  where p.vis_lift = 'all' and p.confirmed_lift is not null
  order by p.confirmed_lift desc, p.confirmed_at
  limit 50;
$$;

-- Paluuarvoon lisätään vahvistettu nosto, joten funktiot luodaan uudelleen.
drop function public.penkki_my_profile();
create function public.penkki_my_profile()
returns table (nickname text, city text, vis_nickname text, vis_lift text, vis_max text, vis_city text, confirmed_lift numeric)
language sql stable security definer set search_path = ''
as $$
  select p.nickname, p.city, p.vis_nickname, p.vis_lift, p.vis_max, p.vis_city, p.confirmed_lift
  from penkki.profiles p
  where p.user_id = (select auth.uid());
$$;

drop function public.penkki_friends();
create function public.penkki_friends()
returns table (id uuid, nickname text, city text, lift numeric, max numeric, confirmed_lift numeric)
language sql stable security definer set search_path = ''
as $$
  select p.user_id,
    case when p.vis_nickname <> 'me' then p.nickname end,
    case when p.vis_city <> 'me' then p.city end,
    case when p.vis_lift <> 'me' then p.lift end,
    case when p.vis_max <> 'me' then p.max end,
    case when p.vis_lift <> 'me' then p.confirmed_lift end
  from penkki.friendships f
  join penkki.profiles p on p.user_id = case when f.user_a = (select auth.uid()) then f.user_b else f.user_a end
  where (select auth.uid()) in (f.user_a, f.user_b);
$$;

revoke execute on function
  public.penkki_confirm_lift(uuid, numeric),
  public.penkki_hall_of_fame(),
  public.penkki_my_profile(),
  public.penkki_friends()
from public, anon, authenticated;
grant execute on function
  public.penkki_confirm_lift(uuid, numeric),
  public.penkki_hall_of_fame(),
  public.penkki_my_profile(),
  public.penkki_friends()
to authenticated;
