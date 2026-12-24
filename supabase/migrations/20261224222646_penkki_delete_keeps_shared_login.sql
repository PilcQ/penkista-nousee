-- Penkistä Nousee: tilin poisto ei poista toisen sovelluksen tietoja.
--
-- Kirjautumistili (auth.users) on yhteinen MukiMuistin kanssa. Aiemmin tilin poisto täällä poisti koko
-- kirjautumistilin ja sen mukana myös käyttäjän mukit. Nyt poistuvat aina kaikki Penkistä Nousee -tiedot,
-- mutta kirjautumistili vain, jos käyttäjällä ei ole tietoja MukiMuistissa.
-- Lisää ehtoon uudet samaa kirjautumista käyttävät sovellukset.

create or replace function public.penkki_delete_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- Muut penkki-taulut viittaavat näihin, joten niiden rivit poistuvat mukana.
  delete from penkki.profiles where user_id = me;
  delete from penkki.sync_state where user_id = me;
  if to_regclass('mukimuisti.accounts') is not null then
    if exists (select 1 from mukimuisti.accounts a where a.user_id = me) then
      -- Muut laitteet kirjautuvat ulos kuten ennenkin, jotta ne eivät lähetä poistettuja tietoja takaisin.
      -- Myös MukiMuisti pyytää kirjautumaan uudelleen. Mukit säilyvät.
      delete from auth.sessions where user_id = me;
      return;
    end if;
  end if;
  delete from auth.users where id = me;
end;
$$;
