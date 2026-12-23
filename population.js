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
/* Nuoret: karkea arvio, koska mitattuja nuoria on alle 200 ja useimmat heistä harrastavat urheilua.
   Vaihteluvälit iän mukaan, väli-iät lasketaan näiden välistä ja 18 vuoden kohdalla käytetään aikuisten lukuja.
   Tulos jaettuna omalla painolla, ryhmien keskiarvoista laskettuna:
   - pojat 11 v 0,55 ja 13-14 v 0,67 (Faigenbaum 2008, https://pubmed.ncbi.nlm.nih.gov/19168922/), 10-16 v kymmenen toiston sarjoista
     noin 0,56 ja 0,84 (PMC12355766), 13 v judo 0,69-0,73 (mdpi.com/2075-4663/12/12/352, lähes kaikki poikia),
     16 v urheilijat ilman voimaharjoittelua 1,08 (doi 10.3390/sports13060164)
   - pojat ja tytöt yhdessä, 14 v, ei voimaharjoittelua: 0,51-0,57 (PMC4979886)
   - tytöt 16 v käsipallo 0,63-0,64 (PMC11167473)
   Harjoittelevien osuus: 15-17-vuotiaista 42 % harjoittaa lihaskuntoa ainakin joskus ja 19 % kolmesti viikossa
   (28 Euroopan maata, doi 10.1177/14034948211031392). Vaihteluvälit ovat oma arvio näiden ympärillä. */
const YOUTH = {
  male: [
    { age: 12, untrained: [0.42, 0.56], untrainedSd: [0.08, 0.14], trained: [0.52, 0.64], trainedSd: [0.10, 0.18] },
    { age: 14, untrained: [0.52, 0.66], untrainedSd: [0.09, 0.16], trained: [0.62, 0.78], trainedSd: [0.12, 0.20] },
    { age: 16, untrained: [0.64, 0.82], untrainedSd: [0.11, 0.19], trained: [0.80, 1.02], trainedSd: [0.16, 0.26] },
    { age: 18, ...POPULATION.male },
  ],
  female: [
    { age: 13, untrained: [0.40, 0.54], untrainedSd: [0.08, 0.14], trained: [0.50, 0.68], trainedSd: [0.12, 0.20] },
    { age: 18, ...POPULATION.female },
  ],
};
const YOUTH_SHARE = [0.20, 0.50];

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

/** Nuoren vaihteluvälit iän mukaan, tai null, jos sen ikäisiä ei ole mitattu. */
function youthModel(sex, age) {
  const points = YOUTH[sex];
  if (!points || age < points[0].age || age >= 18) return null;
  const next = points.findIndex((p) => age < p.age);
  const [a, b] = [points[next - 1], points[next]];
  const p = (age - a.age) / (b.age - a.age);
  const between = (key) => a[key].map((value, i) => value + p * (b[key][i] - value));
  return {
    share: YOUTH_SHARE,
    untrained: between('untrained'), untrainedSd: between('untrainedSd'),
    trained: between('trained'), trainedSd: between('trainedSd'),
  };
}

/** Laskennan vaihteluvälit iän ja sukupuolen mukaan, tai null, jos tietoa on liian vähän. */
function populationModel(sex, age) {
  if (age < 18) return youthModel(sex, age);
  const group = POPULATION_AGES.find((g) => age >= g.min && age <= g.max);
  return group && POPULATION[sex] ? { ...POPULATION[sex], share: group.share } : null;
}

/** Osuus prosentteina, jonka tulos ylittää: { low, mid, high }. Null, jos ikäryhmälle ei ole riittävästi tietoa. */
function populationShare({ sex, age, ratio }) {
  const model = populationModel(sex, age);
  if (!model || !(ratio > 0)) return null;
  const results = [];
  for (const factor of spread(ageFactor(age))) {
    for (const share of spread(model.share)) {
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
if (typeof module !== 'undefined') module.exports = { normalCdf, populationModel, populationShare };
