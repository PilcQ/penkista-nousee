'use strict';

/* Kaksi tasoa epäuskottaville tuloksille. Pelkkää laskentaa, ei sivun käsittelyä.
   1. Epätavallisen kova: sovellus kysyy "Onko tämä varmasti oikein?", mutta ei estä mitään. Rajat ovat oma arvio.
   2. Mahdoton ("Kova väite"): teoreettinen maksimi on yli 10 % raakapenkin maailmanennätystä suurempi.
      Tulosta ei jaeta muille. Yleisraja on myös palvelimella (supabase/migrations: penkki.max_limit). */
const UNUSUAL = {
  growth: 1.15,     // teoreettinen maksimi kasvaa kerralla yli 15 % ...
  growthKg: 10,     // ... ja yli 10 kg
  // Teoreettisen maksimin raja kiloina, kun käyttäjän omaa painoa ei tiedetä.
  adult: { male: 180, female: 100 },
  youth: { male: 120, female: 70 },
  friendLift: 180,  // kaverin nostettu paino: sama raja kaikille, koska kaverin sukupuolta, ikää ja painoa ei kerrota
};

/* Raakapenkin suurimmat kisatulokset: [oma paino enintään kg, tulos kg]. Viimeinen koskee kaikkia raskaampia.
   Painoluokat: OpenPowerlifting-aineisto, https://fitnessvolt.com/powerlifting/records/raw-bench-men/ ja .../raw-bench-women/
   (luettu 12/2026). Kaikkien aikojen suurimmat: https://en.wikipedia.org/wiki/Progression_of_the_bench_press_world_record.
   Kevyemmän luokan tulos kelpaa aina raskaammassa. 10 prosentin vara kattaa puuttuvat ennätykset ja kaavan epätarkkuuden. */
const RECORDS = {
  male: [[52, 191], [56, 205.5], [60, 210.5], [67.5, 237.5], [75, 250.5], [82.5, 250.5], [90, 280], [100, 287.5], [110, 310], [Infinity, 355]],
  female: [[52, 135], [56, 142], [60, 145], [67.5, 155], [75, 170.5], [82.5, 185], [90, 188.2], [Infinity, 207.5]],
};
const RECORD_MARGIN = 1.1;

/** Suurin mahdollisena pidetty teoreettinen maksimi. Tuntematon tieto ei kiristä rajaa. */
function possibleMax(sex, bodyWeight) {
  const records = RECORDS[sex ?? 'male'];
  const [, kg] = sex === null || bodyWeight === null ? records.at(-1) : records.find(([limit]) => bodyWeight <= limit);
  return kg * RECORD_MARGIN;
}

const isBigJump = (now, before) => now > before * UNUSUAL.growth + 1e-9 && now - before > UNUSUAL.growthKg + 1e-9;

/** Oma tulos: 'jump' = iso hyppy omasta ennätyksestä, 'hard' = harvinaisen kova, null = ei kysytä.
    previous on paras aiempi maksimi tai null. topKg on oman ikäryhmän kisanostajien kärjen raja tai null. */
function unusualResult({ max, previous, sex, age, topKg }) {
  if (previous !== null && max <= previous + 1e-9) return null;
  if (previous !== null && isBigJump(max, previous)) return 'jump';
  const limit = topKg ?? (age !== null && age < 18 ? UNUSUAL.youth : UNUSUAL.adult)[sex ?? 'male'];
  // Jos raja on ylittynyt jo aiemmin, siihen on vastattu.
  return max > limit && !(previous !== null && previous > limit) ? 'hard' : null;
}

/** Kaverin nosto ennen vahvistusta. Käyttää vain painoja, jotka kaveri on itse jakanut. */
function unusualFriendLift(lift, confirmed) {
  if (confirmed !== null && isBigJump(lift, confirmed)) return 'jump';
  return lift > UNUSUAL.friendLift && !(confirmed !== null && confirmed > UNUSUAL.friendLift) ? 'hard' : null;
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { possibleMax, unusualResult, unusualFriendLift };
