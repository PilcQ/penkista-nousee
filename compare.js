'use strict';

/* Vertailut suomalaisiin kisanostajiin ja salikävijöihin. Luvut ja laskenta, ei sivun käsittelyä. */

/* Suomalaiset kisanostajat: 4 000 nostajaa Suomen kisoista 3/2012–11/2026, ilman varusteita, jokaiselta paras tulos.
   Rajat 10, 25, 50, 75 ja 90 % on laskettu 85-kiloiselle miehelle ja 65-kiloiselle naiselle. Ne muunnetaan omalle painolle
   ryhmän omista tuloksista sovitetulla eksponentilla: painava nostaa enemmän kiloja, mutta vähemmän omaan painoonsa nähden.
   Yli 79-vuotiaita on alle 25, joten heille ei ole lukuja.
   Lähde: OpenPowerlifting (public domain), haettu 24.12.2026. Laskenta: tools/suomalaiset-kisanostajat.py. */
const FINNISH_REFERENCE = { male: 85, female: 65 };
const FINNISH_NORMS = [
  { min: 12, max: 17, label: '12–17-vuotiaat',
    male: { lifters: 377, exponent: 0.98, kg: [78.7, 95.8, 109.0, 123.0, 136.4] },
    female: { lifters: 174, exponent: 0.65, kg: [41.3, 48.6, 56.9, 64.3, 73.1] } },
  { min: 18, max: 35, label: '18–35-vuotiaat',
    male: { lifters: 1407, exponent: 0.65, kg: [104.3, 118.9, 135.3, 151.1, 166.5] },
    female: { lifters: 787, exponent: 0.43, kg: [51.9, 59.0, 69.1, 78.8, 90.0] } },
  { min: 36, max: 59, label: '36–59-vuotiaat',
    male: { lifters: 998, exponent: 0.64, kg: [109.5, 122.2, 137.0, 152.9, 167.5] },
    female: { lifters: 527, exponent: 0.42, kg: [50.6, 58.0, 67.8, 78.1, 89.0] } },
  { min: 60, max: 79, label: '60–79-vuotiaat',
    male: { lifters: 283, exponent: 0.62, kg: [83.5, 97.3, 111.9, 128.5, 146.0] },
    female: { lifters: 50, exponent: 0.44, kg: [44.1, 49.5, 54.4, 64.8, 70.3] } },
];
const FINNISH_PERCENTILES = [10, 25, 50, 75, 90];

/* Salikävijät: arvioitu maksimi treenisovelluksen käyttäjien kirjaamista sarjoista, samalla kaavalla kuin tässä sovelluksessa
   (paino × (1 + toistot / 30), 1–10 toistoa, vuoden paras sarja). Rajat 25, 50, 75 ja 90 % kiloina, painoluokan keskikohdan mukaan.
   Mukana ovat luokat, joissa on vähintään 100 nostajaa. Lähde: GymStreak 2026, CC BY 4.0
   (https://www.gymstreak.com/research/strength-standards). */
const GYM_AGE = { min: 18, max: 64 };
const GYM_PERCENTILES = [25, 50, 75, 90];
const GYM_BANDS = {
  male: [
    [55, [37.9, 46.7, 62.6, 72.0]], [65, [39.7, 53.3, 69.5, 81.7]], [75, [45.6, 63.3, 80.4, 96.0]],
    [85, [50.7, 69.5, 88.7, 106.7]], [95, [53.3, 74.0, 93.3, 114.0]], [105, [53.3, 74.8, 95.1, 120.0]],
    [115, [54.6, 76.0, 100.5, 122.5]], [125, [57.5, 80.0, 103.3, 133.3]], [135, [57.5, 81.6, 106.3, 137.3]],
  ],
  female: [
    [55, [28.5, 35.4, 42.3, 51.7]], [65, [29.9, 36.7, 44.8, 54.4]], [75, [29.3, 36.3, 45.4, 54.6]],
    [85, [31.7, 39.3, 48.4, 57.5]], [95, [30.2, 39.3, 46.6, 55.6]],
  ],
};

/** Suomalaisten kisanostajien rajat kiloina omalla painolla, tai null, jos ikäryhmästä ei ole lukuja. */
function finnishLimits(sex, age, bodyWeight) {
  const group = FINNISH_NORMS.find((g) => age >= g.min && age <= g.max);
  if (!group) return null;
  const { lifters, exponent, kg } = group[sex];
  const scale = (bodyWeight / FINNISH_REFERENCE[sex]) ** exponent;
  return { label: group.label, lifters, limits: kg.map((n, i) => ({ percentile: FINNISH_PERCENTILES[i], kg: n * scale })) };
}

/** Salikävijöiden rajat kiloina, tai null, jos iästä tai painosta ei ole lukuja. Luokkien välissä raja liukuu tasaisesti. */
function gymLimits(sex, age, bodyWeight) {
  const bands = GYM_BANDS[sex];
  if (age < GYM_AGE.min || age > GYM_AGE.max || bodyWeight < bands[0][0] - 5 || bodyWeight >= bands.at(-1)[0] + 5) return null;
  const next = Math.max(1, bands.findIndex(([weight]) => bodyWeight <= weight));
  const [[w0, kg0], [w1, kg1]] = bodyWeight > bands.at(-1)[0] ? bands.slice(-2) : [bands[next - 1], bands[next]];
  const p = Math.min(1, Math.max(0, (bodyWeight - w0) / (w1 - w0)));
  return GYM_PERCENTILES.map((percentile, i) => ({ percentile, kg: kg0[i] + p * (kg1[i] - kg0[i]) }));
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { finnishLimits, gymLimits };
