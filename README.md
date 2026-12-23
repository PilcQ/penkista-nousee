# Penkistä Nousee

Penkkipunnerruksen treenipäiväkirja selaimeen. Kirjaa paino ja toistot, niin sovellus laskee teoreettisen yhden toiston maksimin (1RM) ja piirtää kehityskäyrän.

**Sovellus:** https://pilcq.github.io/penkista-nousee/

## Ominaisuudet

- 1RM Epleyn kaavalla: `paino × (1 + toistot / 30)`. Yhdellä toistolla 1RM on nostettu paino.
- Kirjaus parhaana sarjana tai treenin kaikkina sarjoina. Keskeneräinen treeni säilyy, vaikka sivu suljetaan.
- Oma ennätys ja kehityskäyrä sekä teoreettiselle 1RM:lle että raskaimmalle oikeasti nostetulle painolle.
- Treenitiheys kirjauksista: keskiarvo viimeisiltä 4 viikolta ja treenipäivät viikoittain. Sovellus muistuttaa avattaessa, kun edellisestä treenistä on yli viikko, ja painokkaammin 3 viikon jälkeen.
- Ehdotus seuraavaksi penkkipäiväksi: yksi lepopäivä edellisen treenin jälkeen, tai kaksi, jos 7 päivään tulisi muuten yli 3 treeniä.
- Lepomuistutus, kun treenipäiviä on 3 peräkkäin. Se poistuu yhden lepopäivän jälkeen. Penkin voima palautuu yleensä [1–2 päivässä](https://pubmed.ncbi.nlm.nih.gov/20625191/) ja lihasarkuus [2–3 päivässä](https://pubmed.ncbi.nlm.nih.gov/30779596/).
- Ennätysmerkki, tavoite ja taso. Taso nousee 20 kg:n välein: 60 kg on taso 2, 80 kg taso 3.
- Varmuuskopion lataus ja palautus JSON-tiedostona.
- Hall of Fame ja Kaverit ovat vielä demo, jossa on esimerkkikäyttäjiä.

## Julkaisu GitHub Pagesiin

1. Varmista, että repositorio on julkinen: **Settings → General → Danger Zone → Change visibility**. Ilmaisella GitHub-tilillä Pages toimii vain julkisista repositorioista.
2. Avaa **Settings → Pages**.
3. Valitse Source-kohtaan **Deploy from a branch**, haaraksi **main** ja kansioksi **/ (root)**. Paina **Save**.
4. Sivu on hetken kuluttua osoitteessa https://pilcq.github.io/penkista-nousee/.

Jokainen muutos `main`-haaraan päivittää sivun automaattisesti. Build-vaihetta ei ole.

## Tietojen säilyminen

Treenit ovat vain sen selaimen `localStorage`-muistissa, jossa ne on kirjattu. Ne eivät siirry laitteiden välillä.

iPhonen Safari voi poistaa sivuston tiedot, jos sivulla ei käydä viikkoon. Lisää sovellus Koti-valikkoon (**Jaa → Lisää Koti-valikkoon**) ennen ensimmäistä kirjausta ja käytä sitä sieltä. Lataa lisäksi varmuuskopio Profiili-välilehdeltä silloin tällöin.

## Tiedostot

| Tiedosto | Sisältö |
|---|---|
| `index.html` | Sivun rakenne, Tailwind-luokat ja CDN-kirjastot |
| `style.css` | Komponenttien tyylit |
| `app.js` | Laskenta, tallennus ja näkymät |

Kirjastot: Tailwind CSS, Chart.js, Lucide ja Inter (Google Fonts). Paikallinen kokeilu: avaa `index.html` selaimessa.

## Seuraavaksi (vaihe 2)

Käyttäjätilit, omat kaverit ja oikea kaverivahvistus ennätyksille.
