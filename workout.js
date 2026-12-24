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
    null, kun treeni on kevennetty väsymyksen tai tauon takia tai treenipaino on pelkkä tanko. */
function finisherWeight({ weight, why }, bar = 20) {
  if (why === 'tired' || why === 'break' || weight <= bar) return null;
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
if (typeof module !== 'undefined') module.exports = { suggestWorkout, warmupSets, finisherWeight, barPlates, BARS };
