'use strict';

/* Arvioitu maksimi nyt ja tavoite-ennuste. Pelkkää laskentaa, ei sivun käsittelyä.

   Syöte on lista treenien parhaista sarjoista: [{ date: 'VVVV-KK-PP', max: 1RM kiloina, reps }].
   Ajanjaksot ja painotukset ovat harkittuja lähtöarvoja, ja niitä voi säätää tästä. */

const TREND = {
  currentDays: 42,        // arvioitu maksimi nyt: viimeiset 6 viikkoa
  minCurrentDays: 3,      // treenipäiviä vähintään
  halfLifeDays: 14,       // kaksi viikkoa vanha tulos painaa puolet tämänpäiväisestä
  accurateReps: 10,       // tätä pidemmissä sarjoissa 1RM-arvio on epätarkempi
  longSetWeight: 0.5,
  trendDays: 84,          // suunta: viimeiset 12 viikkoa
  minTrendWeeks: 4,       // treeniviikkoja vähintään
  minTrendSpanDays: 21,
  minChangePerWeek: 0.1,  // kg, tätä pienempi muutos on tasainen
};

/** Päivän järjestysnumero. UTC pitää vuorokaudet tasamittaisina kesäajan vaihtuessakin. */
function dayNumber(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

const repsWeight = (reps) => (reps > TREND.accurateReps ? TREND.longSetWeight : 1);

/** Jakson sarjat ja niiden ikä päivinä. Tulevat päivät jäävät pois. */
function recentSets(sets, today, days) {
  const now = dayNumber(today);
  return sets.map((s) => ({ ...s, age: now - dayNumber(s.date) })).filter((s) => s.age >= 0 && s.age < days);
}

/** Jokaisen viikon paras sarja, jotta kevyet päivät eivät laske arviota. Viikot lasketaan tästä päivästä taaksepäin. */
function weeklyBests(sets) {
  const weeks = new Map();
  for (const set of sets) {
    const week = Math.floor(set.age / 7);
    if (!weeks.has(week) || set.max > weeks.get(week).max) weeks.set(week, set);
  }
  return [...weeks.values()];
}

/** Viikkojen parhaiden painotettu keskiarvo. value on null, jos treenipäiviä on liian vähän. */
function currentMax(sets, today) {
  const recent = recentSets(sets, today, TREND.currentDays);
  const days = new Set(recent.map((s) => s.date)).size;
  if (days < TREND.minCurrentDays) return { value: null, days };
  let sum = 0;
  let total = 0;
  for (const { max, reps, age } of weeklyBests(recent)) {
    const weight = repsWeight(reps) * 2 ** (-age / TREND.halfLifeDays);
    sum += weight * max;
    total += weight;
  }
  return { value: sum / total, days };
}

/** Painotettu suora viikkojen parhaiden läpi: muutos viikossa ja sen keskivirhe. */
function weeklyChange(points) {
  const weights = points.map((p) => repsWeight(p.reps));
  const total = weights.reduce((a, b) => a + b, 0);
  const mean = (pick) => points.reduce((sum, p, i) => sum + weights[i] * pick(p), 0) / total;
  const meanX = mean((p) => -p.age);
  const meanY = mean((p) => p.max);
  const spread = mean((p) => (-p.age - meanX) ** 2);
  const slope = mean((p) => (-p.age - meanX) * (p.max - meanY)) / spread;
  const residual = mean((p) => (p.max - meanY - slope * (-p.age - meanX)) ** 2);
  const error = Math.sqrt(residual / spread / (points.length - 2));
  return { perWeek: slope * 7, error: error * 7 };
}

/** Suunta ja aika tavoitteeseen nykyisestä maksimista.
    status: 'reached' | 'too-few' | 'flat' | 'falling' | 'rising'. daysToGoal on luku vain nousevalla suunnalla. */
function goalForecast(sets, goal, today) {
  const result = (status, perWeek = null, daysToGoal = null) => ({ status, perWeek, daysToGoal });
  if (sets.some((s) => s.max >= goal)) return result('reached');

  const current = currentMax(sets, today).value;
  const points = weeklyBests(recentSets(sets, today, TREND.trendDays));
  const ages = points.map((p) => p.age);
  if (current === null || points.length < TREND.minTrendWeeks
    || Math.max(...ages) - Math.min(...ages) < TREND.minTrendSpanDays) return result('too-few');

  const { perWeek, error } = weeklyChange(points);
  // Keskivirhettä pienempi muutos voi olla pelkkää päivien välistä vaihtelua.
  if (Math.abs(perWeek) < TREND.minChangePerWeek || Math.abs(perWeek) <= error) return result('flat', perWeek);
  if (perWeek < 0) return result('falling', perWeek);
  return result('rising', perWeek, Math.ceil(((goal - current) / perWeek) * 7));
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { currentMax, goalForecast };
