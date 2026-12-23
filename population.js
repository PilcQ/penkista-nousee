'use strict';

/* Arvio: kuinka moni samanikäinen suomalainen nostaa penkistä vähemmän. Pelkkää laskentaa, ei sivun käsittelyä.

   Suomalaisten penkkituloksia ei ole mitattu väestötasolla. Arvio yhdistää kaksi ryhmää, treenaavat ja muut,
   ja kummankin tulosten oletetaan jakautuvan normaalisti. Jokaiselle oletukselle on vaihteluväli [alin, ylin],
   ja väli tuloksessa kertoo, paljonko arvio muuttuu oletusten mukana.

   Tulokset ovat penkkimaksimi jaettuna omalla painolla:
   - untrained: viiden pienen tutkimuksen aloitusmittaukset (133 aikuista, lähteet app.js:n UNTRAINED-kohdassa).
   - trained: Isenmann ym. 2026, aloittelijoiden ja keskitason keskiarvot (https://doi.org/10.1038/s41598-026-60646-z).
   - Hajonnat ovat oma arvio samojen tutkimusten hajonnoista.
   Treenaavien osuus (share): kuntosalilla käy 22 % miehistä ja 24 % naisista (KIHU 2024-2025, 18-80 v, väkiluku
   Tilastokeskus 11rd), ja lihaskuntoa harjoittaa vähintään kahdesti viikossa noin 34 % (Eurostat, PMC7688125).
   Nuorilla osuus on suurempi, joten ikäryhmien välit ovat oma arvio niiden ympärillä.
   Iän vaikutus (AGE_FACTORS): Isenmannin ikäkerroin miehillä ja Cooper Instituten ikäryhmien mediaanit.
   Mitatut ryhmät olivat pääosin alle 30-vuotiaita, joten kerroin alkaa laskea siitä. */
const POPULATION = {
  male: { untrained: [0.75, 0.93], untrainedSd: [0.13, 0.22], trained: [1.00, 1.20], trainedSd: [0.22, 0.32] },
  female: { untrained: [0.43, 0.54], untrainedSd: [0.08, 0.13], trained: [0.55, 0.73], trainedSd: [0.15, 0.23] },
};
const POPULATION_AGES = [
  { min: 18, max: 40, share: [0.20, 0.50] },
  { min: 41, max: 64, share: [0.15, 0.35] },
];
/** [ikä, tulos verrattuna alle 30-vuotiaaseen, epävarmuus suuntaansa]. Väli-ikien arvot lasketaan näiden välistä. */
const AGE_FACTORS = [[30, 1, 0], [40, 0.92, 0.05], [45, 0.85, 0.07], [55, 0.75, 0.08], [64, 0.68, 0.08]];

/** Normaalijakauman kertymäfunktio (Abramowitz & Stegun 26.2.17, virhe alle 0,0000001). */
function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI)
    * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}

/** Kolme tasavälistä arvoa vaihteluväliltä. */
const spread = ([low, high]) => (low === high ? [low] : [1 / 6, 1 / 2, 5 / 6].map((p) => low + p * (high - low)));

/** Iän vaikutuksen vaihteluväli. Liukuu tasaisesti, ettei arvio hyppää syntymäpäivänä. */
function ageFactor(age) {
  if (age <= AGE_FACTORS[0][0]) return [1, 1];
  const i = AGE_FACTORS.findIndex(([limit]) => age <= limit);
  const [age0, factor0, error0] = AGE_FACTORS[i - 1];
  const [age1, factor1, error1] = AGE_FACTORS[i];
  const p = (age - age0) / (age1 - age0);
  const factor = factor0 + p * (factor1 - factor0);
  const error = error0 + p * (error1 - error0);
  return [factor - error, factor + error];
}

const populationGroup = (age) => POPULATION_AGES.find((g) => age >= g.min && age <= g.max) ?? null;

/** Osuus prosentteina, jonka tulos ylittää: { low, mid, high }. Null, jos ikäryhmälle ei ole riittävästi tietoa. */
function populationShare({ sex, age, ratio }) {
  const group = populationGroup(age);
  const model = POPULATION[sex];
  if (!group || !model || !(ratio > 0)) return null;
  const results = [];
  for (const factor of spread(ageFactor(age))) {
    for (const share of spread(group.share)) {
      for (const um of spread(model.untrained)) {
        for (const us of spread(model.untrainedSd)) {
          for (const tm of spread(model.trained)) {
            for (const ts of spread(model.trainedSd)) {
              const r = ratio / factor;
              results.push(100 * ((1 - share) * normalCdf((r - um) / us) + share * normalCdf((r - tm) / ts)));
            }
          }
        }
      }
    }
  }
  results.sort((a, b) => a - b);
  const at = (q) => results[Math.round(q * (results.length - 1))];
  return { low: at(0.05), mid: at(0.5), high: at(0.95) };
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { normalCdf, populationGroup, populationShare };
