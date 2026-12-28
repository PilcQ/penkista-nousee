'use strict';

/* Koko treenistä arvioitu maksimi: ottaa huomioon, että aiemmat sarjat väsyttävät. Pelkkää laskentaa, ei sivun käsittelyä.

   Valmista, testattua mallia ei löytynyt, joten tämä on oma likiarvo. Väsymys on osuus voimista, joka on jo käytetty:
   se kasvaa jokaisesta sarjasta sen mukaan, kuinka lähellä uupumusta sarja oli, ja palautuu hieman tauolla.
   Tulos on pienin maksimi, jolla sarjat olisivat onnistuneet tässä järjestyksessä.

   Luvut on sovitettu penkkisarjoihin, jotka tehtiin loppuun asti 3 minuutin tauoilla: 80 ja 50 % maksimista
   (Willardson & Burkett 2006, https://lida.sport-iat.de/ta/Record/4012545?lng=en) ja 8 toiston maksimilla (https://pmc.ncbi.nlm.nih.gov/articles/PMC3763284/).
   Kesken jätetty sarja väsyttää vähemmän (https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800/). Siksi osuus korotetaan
   toiseen potenssiin, mikä on harkittu arvo. Sovellus ei tunne taukoja eikä varastoon jääneitä toistoja. */

const FATIGUE = {
  perSet: 0.25,     // loppuun asti tehdyn sarjan väsymys
  left: 0.94,       // osuus väsymyksestä, joka on jäljellä seuraavan sarjan alkaessa
  maxGain: 1.1,     // korjaus on enintään 10 %, koska pitkissä treeneissä likiarvo karkaa
};

/** Yhden sarjan maksimi Epleyn kaavalla, kun osa voimista on jo käytetty. Levänneenä sama kuin app.js:n oneRepMax. */
function tiredMax({ weight, reps }, tired) {
  const rested = reps / (1 - tired);   // näin monta toistoa olisi jaksanut levänneenä
  return weight * (1 + (reps === 1 ? rested - 1 : rested) / 30);
}

/** Onnistuisivatko sarjat tässä järjestyksessä, jos maksimi olisi max. */
function canLift(max, sets) {
  let tired = 0;
  for (const set of sets) {
    if (tired >= 1 || tiredMax(set, tired) > max + 1e-9) return false;
    const possible = Math.max(1, 30 * (max / set.weight - 1));   // toistot levänneenä tällä painolla
    tired = FATIGUE.left * tired + FATIGUE.perSet * Math.min(1, set.reps / possible) ** 2;
  }
  return true;
}

/** Koko treenistä arvioitu maksimi. Sarjat tekojärjestyksessä. null, jos ennen raskainta painoa ei ole muita sarjoja.
    Raskaimman painon jälkeiset kevyemmät sarjat jäävät pois, koska niissä likiarvo nousee liian suureksi. */
function workoutMax(sets) {
  const top = Math.max(...sets.map((s) => s.weight));
  const counted = sets.slice(0, sets.findLastIndex((s) => s.weight === top) + 1);
  if (counted.length < 2) return null;
  const best = Math.max(...sets.map((s) => tiredMax(s, 0)));
  let low = best;
  let high = best * FATIGUE.maxGain;
  if (canLift(low, counted)) return low;
  if (!canLift(high, counted)) return high;
  while (high - low > 0.01) {
    const middle = (low + high) / 2;
    if (canLift(middle, counted)) high = middle; else low = middle;
  }
  return high;
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { workoutMax };
