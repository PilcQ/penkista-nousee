'use strict';

/* Treeniehdotus, lämmittelysarjat ja levyt. Pelkkää laskentaa, ei sivun käsittelyä.

   Voimaan tehoaa noin 80 % maksimista, 2–3 sarjaa, eikä sarjoja tarvitse viedä loppuun asti
   (https://acsm.org/resistance-training-guidelines-update-2026/). Nuorille suositellaan 6–15 toiston sarjoja
   ilman maksimiyrityksiä ja painon nostoa 5–10 % kerrallaan (https://pmc.ncbi.nlm.nih.gov/articles/PMC3445252).
   Lämmittelyn lähtökohta: penkissä kaksi nousevaa sarjaa, 40 ja 80 % treenipainosta, toimi paremmin kuin pelkkä kevyt
   lämmittely (https://pubmed.ncbi.nlm.nih.gov/32971729/). Tarkat prosentit ovat harkittuja lähtöarvoja.

   Lähtötaso on 6 viikon paras 1RM eikä nykyinen maksimi: ehdotettu sarja jättää toistoja varastoon,
   joten keskiarvoon sidottu ehdotus kevenisi itsestään treeni treeniltä. */

const WORKOUT = {
  step: 2.5,
  sets: 3,
  adult: { reps: 5, share: 0.8 },
  easy: { reps: 8, share: 0.7 },   // alle 18-vuotias tai ikä ei tiedossa
  lighter: 0.9,                    // väsyneen treenin tai pitkän tauon jälkeen
  finisher: 0.5,                   // loppusarja, osuus treenipainosta
  longBreakDays: 21,
  goodFeelings: ['great', 'good'],
  tiredFeelings: ['tired', 'bad'],
};
const PLATE_SIZES = [25, 20, 15, 10, 5, 2.5, 1.25];
const BARS = [20, 15, 10];

const roundDown = (kg, step) => Math.floor(kg / step + 1e-9) * step;

/** Ehdotus seuraavaan treeniin.
    best: 6 viikon paras 1RM. last: { sets, feelings, record } edellisestä treenipäivästä. daysOff: päiviä siitä ehdotettuun päivään.
    why: 'break' | 'tired' | 'more' | 'same' | 'base'. */
function suggestWorkout({ best, last, daysOff, adult, bar = 20 }) {
  const { reps, share } = adult ? WORKOUT.adult : WORKOUT.easy;
  const base = roundDown(best * share, WORKOUT.step);
  const result = (weight, why) => ({ sets: WORKOUT.sets, reps, weight: Math.max(bar, weight), why });

  if (daysOff >= WORKOUT.longBreakDays) return result(roundDown(base * WORKOUT.lighter, WORKOUT.step), 'break');
  if (last.feelings.some((id) => WORKOUT.tiredFeelings.includes(id))) return result(roundDown(base * WORKOUT.lighter, WORKOUT.step), 'tired');

  // Ennätyksen jälkeen palataan perustasolle, joka on ennätyksen verran korkeampi kuin ennen.
  const done = Math.max(0, ...last.sets.filter((s) => s.reps >= reps).map((s) => s.weight));
  if (last.record || done < base) return result(base, 'base');
  return last.feelings.some((id) => WORKOUT.goodFeelings.includes(id))
    ? result(done + WORKOUT.step, 'more') : result(done, 'same');
}

/* Ensimmäinen treeni etsii aloituspainon: 8 toistoa pelkällä tangolla ja lisää painoa, kunnes sarjan jälkeen jaksaisi vielä 2–3 toistoa.
   Aloittelijalle suositellaan 8–12 toiston sarjoja 2–3 kertaa viikossa ja painon nostoa vasta, kun toistot täyttyvät
   (https://pubmed.ncbi.nlm.nih.gov/19204579/). Painon lisäykset ovat harkittuja arvoja. */
const FIRST = {
  id: 'alku-',        // näin alkavasta tunnisteesta tietää, että treeni on tehty ohjatusti
  reps: 8,
  step: 5,
  bigStep: 10,        // tästä painosta alkaen, jotta vahvempi löytää painonsa ilman pitkää sarjojen jonoa
  bigStepFrom: 40,
  max: 250,
  adultDays: 12,      // näin monen treenipäivän jälkeen aikuinen siirtyy tavalliseen ehdotukseen
};

/** Ensimmäisen treenin tilanne vastauksista: 'light' | 'right' | 'heavy', ja painon löydyttyä 'done' jokaisesta sarjasta.
    sets = tehdyt painot, target = löytynyt aloituspaino tai null, left = sarjoja jäljellä, stuck = kevyinkin tanko on liian raskas,
    lighter = paino, johon liian raskaasta palataan. Liian raskasta sarjaa ei kirjata, koska toistot eivät ehkä täyttyneet. */
function firstWorkout(startBar, answers) {
  const now = { bar: startBar, weight: startBar, target: null, sets: [], left: 0, stuck: false };
  const found = (weight) => { now.target = weight; now.left = WORKOUT.sets - 1; };
  const stepUp = () => Math.min(now.weight >= FIRST.bigStepFrom ? FIRST.bigStep : FIRST.step, FIRST.max - now.weight);
  for (const answer of answers) {
    if (now.target !== null) {
      if (answer === 'done' && now.left > 0) { now.sets.push(now.target); now.left -= 1; }
    } else if (answer === 'heavy') {
      const lighterBar = BARS.find((kg) => kg < now.bar);
      if (now.sets.length > 0) found(now.sets.at(-1));
      else if (lighterBar !== undefined) now.bar = now.weight = lighterBar;
      else now.stuck = true;
    } else {
      now.sets.push(now.weight);
      if (answer === 'right' || stepUp() === 0) found(now.weight);
      else now.weight += stepUp();
    }
  }
  return { ...now, add: stepUp(), lighter: now.sets.at(-1) ?? null };
}

/** Ehdotus ohjatusti aloittaneelle: samat 3 × 8 löytyneestä painosta alkaen. Prosentti arvioidusta maksimista jäisi
    aloituspainon alle, koska aloitussarjoista jää toistoja varastoon.
    days: treenipäivät vanhimmasta uusimpaan, { sets, feelings }. Palauttaa null, jos 8 toiston sarjaa ei ole. */
function suggestBeginner({ days, daysOff, bar = 20 }) {
  const full = (day) => day.sets.filter((s) => s.reps >= FIRST.reps).map((s) => s.weight);
  const latest = days.findLast((day) => full(day).length > 0);
  if (!latest) return null;
  const done = Math.max(...full(latest));
  const { feelings } = days.at(-1);
  const result = (weight, why) => ({ sets: WORKOUT.sets, reps: FIRST.reps, weight: Math.max(bar, weight), why, beginner: true });
  const lighter = roundDown(done * WORKOUT.lighter, WORKOUT.step);
  if (daysOff >= WORKOUT.longBreakDays) return result(lighter, 'break');
  if (feelings.some((id) => WORKOUT.tiredFeelings.includes(id))) return result(lighter, 'tired');
  return latest === days.at(-1) && feelings.some((id) => WORKOUT.goodFeelings.includes(id))
    ? result(done + WORKOUT.step, 'more') : result(done, 'same');
}

/** Lämmittelysarjat kevyimmästä raskaimpaan. Painot 5 kg:n välein, jotta levyjä vaihdetaan vähän. */
function warmupSets(weight, bar = 20) {
  const steps = [{ weight: bar, reps: 10 }, { weight: weight * 0.5, reps: 5 }, { weight: weight * 0.75, reps: 3 }];
  if (weight >= 100) steps.push({ weight: weight * 0.9, reps: 1 });
  const sets = [];
  for (const step of steps) {
    const kg = Math.max(bar, bar + roundDown(step.weight - bar, 5));
    if (kg < weight && (sets.length === 0 || kg > sets[sets.length - 1].weight)) sets.push({ weight: kg, reps: step.reps });
  }
  return sets;
}

/** Kevyen loppusarjan paino: puolet treenipainosta, vähintään tanko. Tehdään niin monta toistoa kuin jaksaa.
    null, kun treeni on kevennetty väsymyksen tai tauon takia, nostaja on vasta aloittanut tai treenipaino on pelkkä tanko. */
function finisherWeight({ weight, why, beginner = false }, bar = 20) {
  if (beginner || why === 'tired' || why === 'break' || weight <= bar) return null;
  return Math.max(bar, roundDown(weight * WORKOUT.finisher, WORKOUT.step));
}

/** Levyt tangon toiseen päähän raskaimmasta kevyimpään (card.js:llä on oma versionsa 20 kg:n tangolle). null, jos painoa ei saa näillä levyillä. */
function barPlates(weight, bar = 20) {
  let left = (weight - bar) / 2;
  if (left < 0) return null;
  const plates = [];
  for (const plate of PLATE_SIZES) while (left >= plate - 1e-9) { plates.push(plate); left -= plate; }
  return left > 1e-9 ? null : plates;
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { suggestWorkout, firstWorkout, suggestBeginner, FIRST, warmupSets, finisherWeight, barPlates, BARS };
