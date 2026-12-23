# Penkistä Nousee

Penkkipunnerruksen treenipäiväkirja selaimeen. Kirjaa paino ja toistot, niin sovellus laskee teoreettisen yhden toiston maksimin (1RM) ja piirtää kehityskäyrän.

**Sovellus:** https://pilcq.github.io/penkista-nousee/

## Ominaisuudet

- 1RM Epleyn kaavalla: `paino × (1 + toistot / 30)`. Yhdellä toistolla 1RM on nostettu paino.
- Kirjaus parhaana sarjana tai treenin kaikkina sarjoina. Keskeneräinen treeni säilyy, vaikka sivu suljetaan.
- Oma ennätys ja kehityskäyrä sekä teoreettiselle 1RM:lle että raskaimmalle oikeasti nostetulle painolle.
- Nykyinen maksimi: viimeisten 6 viikon treeneistä kunkin viikon paras sarja. Tuorein painaa eniten (paino puolittuu kahdessa viikossa), ja yli 10 toiston sarja painaa puolet, koska [1RM-arvio on pitkissä sarjoissa epätarkempi](https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf). Tarvitaan vähintään 3 treenipäivää.
- Tavoite-ennuste: suunta viimeisten 12 viikon ajalta ja arvio, milloin 1RM-tavoite täyttyy. Ennustetta ei anneta, jos suunta on tasainen, laskeva tai epäselvä.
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
| `trend.js` | Nykyisen maksimin ja ennusteen laskenta, säädettävät arvot tiedoston alussa |
| `tests/` | Laskennan testit: `node --test` |
| `app.js` | Laskenta, tallennus ja näkymät |

Kirjastot: Tailwind CSS, Chart.js, Lucide ja Inter (Google Fonts). Paikallinen kokeilu: avaa `index.html` selaimessa.

## Seuraavaksi (vaihe 2)

Käyttäjätilit, omat kaverit ja oikea kaverivahvistus ennätyksille.
