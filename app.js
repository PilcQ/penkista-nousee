'use strict';

/* Penkistä Nousee.
   Tiedot ovat selaimen localStoragessa. Kirjautuneena social.js synkronoi treenit ja omat tiedot tilille (sync.js).

   Tietomalli:
     session = { id, date: 'VVVV-KK-PP', createdAt: ms, mode: 'best' | 'all', sets: [{ weight, reps }],
                 feeling: fiiliksen id tai null (feeling.js), note: 'muistiinpano' tai '',
                 other: true, jos tehtiin myös muita rinta- tai olkapääliikkeitä,
                 bodyWeight: oma paino treenin tallennushetkellä tai null (badges.js),
                 morning: alkoiko treeni ennen klo 10, tai null, jos se päätellään tallennushetkestä (badges.js) } */

/* ---------- Asetukset ---------- */

const STORAGE_KEY = 'penkista-nousee:v1';
const FREQUENCY_DAYS = 28;   // treenitiheyden keskiarvo lasketaan näiltä päiviltä
const FREQUENCY_WEEKS = 8;   // pylväinä näytettävät kalenteriviikot
const BREAK_DAYS = 8;        // yli viikko edellisestä treenistä: kevyt muistutus
const LONG_BREAK_DAYS = 21;  // voima alkaa heiketä noin 3 viikon jälkeen (https://pubmed.ncbi.nlm.nih.gov/23529287/)
// Kolme treenipäivää peräkkäin: lepomuistutus. Penkin voima palautuu tutkimuksissa 1–2 päivässä ja
// lihasarkuus 2–3 päivässä (https://pubmed.ncbi.nlm.nih.gov/20625191/, https://pubmed.ncbi.nlm.nih.gov/30779596/).
const REST_STREAK_DAYS = 3;
const LIMITS = {
  weight: { min: 10, max: 250, step: 2.5 },
  reps: { min: 1, max: 20, step: 1 },
};
const HISTORY_PREVIEW = 5;
const VIEWS = ['treenit', 'kirjaa', 'kehitys', 'hall-of-fame', 'kaverit', 'profiili'];
const RECENT_COUNT = 2;   // viimeisimmät treenit Treenit-välilehdellä

/* Vertailuluvut: penkkitulos jaettuna omalla painolla, kun 10, 25, 50, 75 ja 90 % kisanostajista jää alle.
   Lähde: van den Hoek ym. 2024, 809 986 kisatulosta ilman varusteita (https://pubmed.ncbi.nlm.nih.gov/39060209/),
   taulukkona https://fitnessnorms.com/strength/bench-press/. Kohdat 25 ja 75 ovat viereisten kymmenysten keskiarvoja. */
const NORM_PERCENTILES = [10, 25, 50, 75, 90];
const NORMS = [
  { minAge: 12, label: '12–17-vuotiaat', male: [0.85, 1.04, 1.24, 1.45, 1.63], female: [0.56, 0.67, 0.81, 0.98, 1.14] },
  { minAge: 18, label: '18–35-vuotiaat', male: [1.19, 1.36, 1.56, 1.76, 1.96], female: [0.67, 0.81, 0.96, 1.15, 1.35] },
  { minAge: 36, label: '36–59-vuotiaat', male: [1.13, 1.31, 1.51, 1.72, 1.92], female: [0.62, 0.74, 0.90, 1.09, 1.28] },
  { minAge: 60, label: '60–79-vuotiaat', male: [0.88, 1.05, 1.23, 1.43, 1.60], female: [0.49, 0.59, 0.72, 0.89, 1.04] },
  { minAge: 80, label: '80 vuotta täyttäneet', male: [0.61, 0.77, 0.93, 1.16, 1.31], female: [0.41, 0.45, 0.55, 0.71, 0.92] },
];

/* Nostajat aloittelijasta huippuun: mitattu penkkimaksimi jaettuna omalla painolla, tasoryhmän keskiarvo.
   393 mitattua 16–64-vuotiasta. Tasot on jaettu tulosten, ei treenivuosien mukaan, ja mukana on myös kilpailijoita.
   Lähde: Isenmann ym. 2026, taulukot 3 ja 4, CC BY 4.0 (https://doi.org/10.1038/s41598-026-60646-z).
   Ryhmät "Untrained" ja "Highly Advanced" on jätetty pois: edellinen ei tarkoita treenaamattomia. */
const LEVELS_AGE = { min: 16, max: 64 };
const LEVELS = [
  { label: 'Aloittelija', male: 1.00, female: 0.55 },
  { label: 'Keskitaso', male: 1.20, female: 0.73 },
  { label: 'Harjoitellut', male: 1.39, female: 0.83 },
  { label: 'Edistynyt', male: 1.49, female: 1.02 },
  { label: 'Huippu', male: 1.95, female: 1.27 },
];

/* Ei voimaharjoittelua: ryhmien keskitulos jaettuna keskipainolla, painotettuna osallistujamäärällä.
   Aloitusmittaukset, 45 miestä ja 88 naista, lähes kaikki 18–40-vuotiaita:
   PMC6413571, PMC11170668, PMC9107721 (vain naisia), https://www.mdpi.com/2411-5142/3/4/50, https://www.sciencedirect.com/science/article/abs/pii/S1360859214002058. */
const UNTRAINED_AGE = { min: 18, max: 40 };
const UNTRAINED = { label: 'Ei treenaa', male: 0.84, female: 0.49 };

const SEX_LABELS = { male: 'miehet', female: 'naiset' };
const YOUTH_LABELS = { male: 'pojat', female: 'tytöt' };

/* ---------- Apufunktiot ---------- */

const $ = (selector) => document.querySelector(selector);

const kgFormat = new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const plainFormat = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 1 });
const formatKg = (n) => kgFormat.format(n);        // 118,5 / 120,0
const formatPlain = (n) => plainFormat.format(n);  // 102,5 / 100
const ratioFormat = new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatRatio = (n) => ratioFormat.format(n);  // 1,25

/** Muuntaa käyttäjän syöttämän tekstin HTML:ään turvalliseksi. */
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Epleyn kaava. Yhdellä toistolla maksimi on nostettu paino sellaisenaan. */
function oneRepMax({ weight, reps }) {
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

/** Sarja, josta tulee suurin 1RM. */
const bestSet = (sets) => sets.reduce((a, b) => (oneRepMax(b) > oneRepMax(a) ? b : a));
const sessionMax = (session) => oneRepMax(bestSet(session.sets));

/** Sarja, jossa oli eniten kiloja tangossa. Samalla painolla enemmän toistoja voittaa. */
const heaviestSet = (sets) =>
  sets.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
const sessionWeight = (session) => heaviestSet(session.sets).weight;

/** Nostetut kilot yhteensä: jokaisen sarjan toistot × paino. */
const totalWeight = (sets) => sets.reduce((sum, { weight, reps }) => sum + weight * reps, 0);

/** Lukee numeron, jossa voi olla pilkku tai piste. Palauttaa NaN, jos teksti ei ole luku. */
function parseNumber(text) {
  const clean = String(text).trim().replace(',', '.');
  return clean === '' ? NaN : Number(clean);
}

/** Pyöristää lähimpään sallittuun askeleeseen ja rajaa minimin ja maksimin väliin. */
function snap(value, { min, max, step }) {
  return Math.min(max, Math.max(min, Math.round(value / step) * step));
}

/** Päivä paikallisessa ajassa muodossa VVVV-KK-PP (toISOString antaisi UTC-päivän). */
function toIsoDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function parseIsoDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
const isIsoDate = (iso) =>
  typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && toIsoDate(parseIsoDate(iso)) === iso;
const formatDate = (iso) => parseIsoDate(iso).toLocaleDateString('fi-FI');

/** Päivä, joka on annetun määrän päiviä myöhemmin (tai aiemmin, jos määrä on negatiivinen). */
function addDays(iso, days) {
  const date = parseIsoDate(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}
/** Kokonaiset päivät kahden päivän välillä. Pyöristys korjaa kesäajan vaihteen. */
const daysBetween = (from, to) => Math.round((parseIsoDate(to) - parseIsoDate(from)) / 86400000);
/** Viikon maanantai. */
const mondayOf = (iso) => addDays(iso, -((parseIsoDate(iso).getDay() + 6) % 7));
/** Viikkonumero (ISO 8601): viikko kuuluu vuoteen, johon sen torstai osuu. */
function weekNumber(monday) {
  const thursday = addDays(monday, 3);
  return 1 + Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7);
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Piirtää Lucide-ikonit. Sovellus toimii ilman ikoneitakin, jos CDN ei vastaa. */
function drawIcons(root = document) {
  if (window.lucide) lucide.createIcons({ root, attrs: { 'aria-hidden': 'true' } });
}

/* ---------- Tallennus ---------- */

const defaultState = () => ({
  name: '',
  goal: 100,
  sex: null,              // 'male' | 'female' | null
  birthYear: null,        // ikä lasketaan tästä, joten se pysyy ajan tasalla
  bodyWeight: null,       // kg
  sessions: [],
  care: [],               // välipäivän huollot: { id, date }
  cardio: [],             // välipäivän aerobinen: { id, date, type }, lajit care.js:ssä
  draft: [],              // keskeneräisen treenin sarjat
  mode: 'best',
  // Synkronointi, selitykset sync.js:ssä.
  owner: null,
  seq: 0,
  deleted: [],
  unsent: [],
  unsentProfile: {},
  skipDevice: false,
});

const isValidSet = (s) =>
  s !== null && typeof s === 'object' &&
  Number.isFinite(s.weight) && s.weight >= LIMITS.weight.min && s.weight <= LIMITS.weight.max &&
  Number.isInteger(s.reps) && s.reps >= LIMITS.reps.min && s.reps <= LIMITS.reps.max;

const isValidSession = (s) =>
  s !== null && typeof s === 'object' &&
  typeof s.id === 'string' && isIsoDate(s.date) &&
  Array.isArray(s.sets) && s.sets.length > 0 && s.sets.every(isValidSet);

const isValidGoal = (n) => Number.isFinite(n) && n >= 20 && n <= 500;

const isValidBirthYear = (y) => Number.isInteger(y) && y >= 1900 && y <= new Date().getFullYear() - 5;
const isValidBodyWeight = (n) => Number.isFinite(n) && n >= 20 && n <= 300;

/** Rakentaa ehjän tilan mistä tahansa JSON-datasta ja ohittaa vialliset rivit. */
function normalizeState(raw) {
  const state = defaultState();
  if (raw === null || typeof raw !== 'object') return state;
  if (typeof raw.name === 'string') state.name = raw.name.trim().slice(0, 30);
  if (isValidGoal(raw.goal)) state.goal = raw.goal;
  if (Object.hasOwn(SEX_LABELS, raw.sex)) state.sex = raw.sex;
  if (isValidBirthYear(raw.birthYear)) state.birthYear = raw.birthYear;
  if (isValidBodyWeight(raw.bodyWeight)) state.bodyWeight = raw.bodyWeight;
  if (Array.isArray(raw.sessions)) {
    state.sessions = raw.sessions.filter(isValidSession).map((s) => ({
      id: s.id,
      date: s.date,
      createdAt: Number.isFinite(s.createdAt) ? s.createdAt : 0,
      mode: s.mode === 'all' ? 'all' : 'best',
      sets: s.sets.map(({ weight, reps }) => ({ weight, reps })),
      feeling: cleanFeeling(s.feeling),   // puuttuu ennen fiilistä tallennetuista treeneistä
      note: cleanNote(s.note),
      other: s.other === true,
      bodyWeight: isValidBodyWeight(s.bodyWeight) ? s.bodyWeight : null,
      morning: typeof s.morning === 'boolean' ? s.morning : null,   // puuttuu ennen Aamuvirkkua tallennetuista
    }));
  }
  const isMark = (c) => c !== null && typeof c === 'object' && typeof c.id === 'string' && isIsoDate(c.date);
  if (Array.isArray(raw.care)) state.care = raw.care.filter(isMark).map(({ id, date }) => ({ id, date }));
  if (Array.isArray(raw.cardio)) {
    state.cardio = raw.cardio.filter((c) => isMark(c) && typeof c.type === 'string').map(({ id, date, type }) => ({ id, date, type: type.slice(0, 20) }));
  }
  if (Array.isArray(raw.draft)) state.draft = raw.draft.filter(isValidSet);
  if (raw.mode === 'all') state.mode = 'all';
  if (typeof raw.owner === 'string') {
    const ids = (list) => (Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []);
    state.owner = raw.owner;
    // Sovelluksen vanha versio ohitti huollot tai aerobiset, joten sen jäljiltä kaikki haetaan kerran uudelleen.
    if (Array.isArray(raw.care) && Array.isArray(raw.cardio) && Number.isInteger(raw.seq) && raw.seq > 0) state.seq = raw.seq;
    state.deleted = ids(raw.deleted);
    state.unsent = ids(raw.unsent);
    state.unsentProfile = Object.fromEntries(Object.entries(raw.unsentProfile ?? {})
      .filter(([key, at]) => PROFILE_FIELDS.includes(key) && Number.isFinite(at)));
    state.skipDevice = raw.skipDevice === true;
  }
  return state;
}

function loadState() {
  let text = null;
  try {
    text = localStorage.getItem(STORAGE_KEY);
    return normalizeState(text === null ? null : JSON.parse(text));
  } catch (error) {
    console.error('Tallennettujen tietojen luku epäonnistui', error);
    // Säilytetään vioittunut data talteen, ettei seuraava tallennus hävitä sitä.
    try { if (text !== null) localStorage.setItem(`${STORAGE_KEY}:vioittunut`, text); } catch { /* tallennustila ei käytössä */ }
    return defaultState();
  }
}

/** Tallentaa tilan. Palauttaa false, jos selain ei salli tallennusta. */
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error('Tallennus epäonnistui', error);
    showToast('Tallennus ei onnistunut. Onko selain yksityisessä tilassa tai muisti täynnä?');
    return false;
  }
}

/* Samassa selaimessa voi olla useamman käyttäjän treenejä. Näkyvissä ovat vain yhden, muut odottavat omassa lokerossaan:
   tilin treenit tilin tunnisteella ja ilman tiliä kirjatut lokerossa "laite". */
const slotKey = (owner) => `${STORAGE_KEY}:${owner ?? 'laite'}`;

function readSlot(owner) {
  try {
    const text = localStorage.getItem(slotKey(owner));
    return text === null ? null : normalizeState(JSON.parse(text));
  } catch (error) {
    console.error('Tallessa olevien treenien luku epäonnistui', error);
    return null;
  }
}

/** Vaihtaa näkyvät tiedot. Vanhat jäävät lokeroonsa, ja ne tallennetaan ennen kuin mitään korvataan. */
function switchState(next) {
  const previous = state;
  try {
    localStorage.setItem(slotKey(previous.owner), JSON.stringify(previous));
  } catch (error) {
    console.error('Treenien siirto talteen epäonnistui', error);
    showToast('Tallennus ei onnistunut. Onko selaimen muisti täynnä?');
    return false;
  }
  state = next;
  if (!saveState()) { state = previous; return false; }
  localStorage.removeItem(slotKey(next.owner));
  renderAll();
  return true;
}

/* ---------- Tila ja siitä johdetut tiedot ---------- */

let state = loadState();
let showAllHistory = false;
let dateTouched = false;    // true, kun käyttäjä on itse valinnut päivän
const input = { weight: 60, reps: 5 };
let feeling = null;         // lomakkeella valittu fiilis

/** Treenit vanhimmasta uusimpaan. */
const sortedSessions = () =>
  [...state.sessions].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

/** Päivät, joina on treenattu, vanhimmasta uusimpaan. Saman päivän treenit ovat yksi käynti. */
const trainingDays = () =>
  [...new Set(state.sessions.map((s) => s.date))].filter((date) => date <= toIsoDate()).sort();

/** Päivät, joina välipäivän huolto on tehty, vanhimmasta uusimpaan. */
const careDays = () => [...new Set(state.care.map((c) => c.date))].filter((date) => date <= toIsoDate()).sort();

/** Päivät, joina aerobinen on tehty. */
const cardioDays = () => [...new Set(state.cardio.map((c) => c.date))].filter((date) => date <= toIsoDate()).sort();

/** Huolto- ja aerobisen merkkien tilanne (badges.js). */
const markBadges = (badges, dates) => {
  const day = (date) => ({ date, week: weekIndex(date) });
  return periodProgress(badges, dates.map(day), day(toIsoDate()));
};
const getCareBadges = () => markBadges(CARE_BADGES, careDays());
const getCardioBadges = () => markBadges(CARDIO_BADGES, cardioDays());

/** Montako päivää peräkkäin on treenattu viimeisimpään treenipäivään asti. */
function trainingStreak(days) {
  let streak = 1;
  while (streak < days.length && daysBetween(days[days.length - 1 - streak], days[days.length - 1]) === streak) streak += 1;
  return streak;
}

/** Treenipäivät lepopäivien laskentaan (rest.js). */
function restInput() {
  const today = toIsoDate();
  const byDate = new Map();
  for (const session of sortedSessions()) {
    if (session.date <= today) byDate.set(session.date, [...(byDate.get(session.date) ?? []), session]);
  }
  return [...byDate].map(([date, sessions]) => ({
    day: dayNumber(date),
    max: Math.max(...sessions.map(sessionMax)),
    weight: Math.max(...sessions.map(sessionWeight)),
    total: sessions.every((s) => s.mode === 'all') ? totalWeight(sessions.flatMap((s) => s.sets)) : null,
    feelings: sessions.map((s) => s.feeling),
    other: sessions.some((s) => s.other),
  }));
}

/** Viikon järjestysnumero: peräkkäisten viikkojen erotus on 1 myös vuodenvaihteessa. */
const weekIndex = (iso) => Math.round((dayNumber(mondayOf(iso)) + 3) / 7);

/** Sovelluksen käytön aloituspäivä (badges.js) tai null. */
const firstUseDay = () => birthdayStart(state.sessions.map((s) => s.createdAt));

/** Koko treenistä arvioitu maksimi (fatigue.js) tai null, jos treenistä on kirjattu vain paras sarja. */
const wholeMax = (session) => (session.mode === 'all' ? workoutMax(session.sets) : null);

/** Merkkien tilanne (badges.js). Kova väite ei tuo merkkejä. */
const getBadges = (start = firstUseDay()) => badgeProgress(sortedSessions()
  .filter((s) => s.date <= toIsoDate() && !isImpossible(s))
  .map((s) => ({
    id: s.id,
    date: s.date,
    week: weekIndex(s.date),
    max: sessionMax(s),
    whole: wholeMax(s),
    total: totalWeight(s.sets),
    bodyWeight: s.bodyWeight ?? state.bodyWeight,   // vanhoista treeneistä puuttuu
    morning: s.morning ?? morningStart(s.date, s.createdAt) === true,
    holidays: holidaysOn(s.date),
    birthday: birthdayYears(start, s.date),
  })), toIsoDate());

/** Raskaimman noston päivä ja parannus edelliseen ennätykseen kiloina (null, jos ennätys on ensimmäinen). */
function getRecordInfo() {
  const { best } = getSharedRecord(sessionWeight);
  if (best === null) return { date: null, gain: null };
  const sessions = sortedSessions();
  const earlier = sessions.slice(0, sessions.indexOf(best)).filter((s) => !isImpossible(s)).map(sessionWeight);
  const gain = earlier.length === 0 ? 0 : Math.round((sessionWeight(best) - Math.max(...earlier)) * 10) / 10;
  return { date: best.date, gain: gain > 0 ? gain : null };
}

/** Ehdotus seuraavaksi penkkipäiväksi: yksi lepopäivä väliin, tai kaksi, jos siihen on syy (rest.js). */
function nextTrainingDay(days, today = toIsoDate()) {
  const reason = extraRestReason(restInput());
  const date = addDays(days[days.length - 1], reason === null ? 2 : 3);
  return { date: date > today ? date : today, reason };
}

/** Käynnit viikossa viimeisten 28 päivän ajalta. Alussa jaetaan vain kuluneilla viikoilla. */
function trainingFrequency(days, today = toIsoDate()) {
  const recent = days.filter((date) => daysBetween(date, today) < FREQUENCY_DAYS).length;
  const weeksSinceStart = Math.ceil((daysBetween(days[0], today) + 1) / 7);
  return recent / Math.min(FREQUENCY_DAYS / 7, weeksSinceStart);
}

/** Ennätystreeni valitulla mittarilla (sessionMax tai sessionWeight) ja tieto siitä, onko uusin treeni ennätys. */
function getRecord(metric = sessionMax, sessions = sortedSessions()) {
  let best = null;
  for (const session of sessions) {
    // Tasatuloksessa ennätys pysyy ensin tehdyllä.
    if (!best || metric(session) > metric(best) + 1e-9) best = session;
  }
  return { best, isNew: best !== null && best === sessions[sessions.length - 1] };
}

/** Raskaimman noston paras sarja ja sen treeni (records.js). null, jos treenejä ei ole. */
function getLiftRecord(sessions = sortedSessions()) {
  const sets = sessions.map((s) => heaviestSet(s.sets));
  const record = liftRecord(sets);
  return record && { session: sessions[record.index], set: sets[record.index], kind: record.kind };
}
const LIFT_LABELS = { weight: 'Uusi Ennätys! 🔥', reps: 'Uusi toistoennätys! 🔥', own: '🏆 Oma ennätys' };

/** Mahdottoman kova tulos (unusual.js) näkyy vain nostajalle itselleen, merkinnän kanssa. */
const isImpossible = (session) => sessionMax(session) > possibleMax(state.sex, state.bodyWeight) + 1e-9;

/** Treenit, jotka olivat tekohetkellään ennätyksiä (records.js). Kova väite ei ole ennätys eikä vie sitä muilta. */
const getRecordHistory = () => recordHistory(sortedSessions().filter((s) => !isImpossible(s))
  .map((s) => ({ id: s.id, set: heaviestSet(s.sets), max: sessionMax(s) })));
const claimHtml = '<p class="mt-1"><span class="badge badge-pending">Kova väite 🤔</span></p><p class="row-sub mt-1">Tarkista tulos. Näin kovaa nostoa ei näytetä muille.</p>';

/** Ennätystreeni niistä, jotka voi näyttää muille. */
const getSharedRecord = (metric = sessionMax) => getRecord(metric, sortedSessions().filter((s) => !isImpossible(s)));

/** Nostetut kilot, myös tietystä päivästä alkaen. Kova väite ja tulevat päivät eivät ole mukana, kuten Nostetut kilot -kortissa. */
const liftedTotal = (from = '') => sortedSessions().filter((s) => s.date >= from && s.date <= toIsoDate() && !isImpossible(s))
  .reduce((sum, s) => sum + totalWeight(s.sets), 0);

/** Treenien parhaat sarjat nykyisen maksimin ja ennusteen laskentaan (trend.js). */
const trendSets = () => state.sessions.map((session) => {
  const best = bestSet(session.sets);
  return { date: session.date, reps: best.reps, max: oneRepMax(best) };
});

/** Taso nousee 20 kg:n välein: alle 60 kg = 1, 60 = 2, 80 = 3, 100 = 4 ja niin edelleen. */
const levelFor = (max) => 1 + Math.max(0, Math.floor((max - 40) / 20));

/** Ikä, joka täyttyy tänä vuonna, tai null. */
const ageThisYear = () => (state.birthYear === null ? null : new Date().getFullYear() - state.birthYear);

/** Oman ikäryhmän rajat kiloina, tai null jos tietoja puuttuu tai ikäryhmälle ei ole vertailulukuja. */
function normLimits() {
  const age = ageThisYear();
  if (state.sex === null || state.bodyWeight === null || age === null) return null;
  const group = NORMS.findLast((g) => age >= g.minAge);
  if (!group) return null;
  return {
    label: `${(age < 18 ? YOUTH_LABELS : SEX_LABELS)[state.sex]}, ${group.label}`,
    limits: group[state.sex].map((ratio, i) => ({ percentile: NORM_PERCENTILES[i], kg: ratio * state.bodyWeight })),
  };
}

/** Tasojen keskitulokset kiloina omalla painolla, tai tyhjä lista, jos ikäryhmää ei ole mitattu. */
function levelLimits() {
  const age = ageThisYear();
  if (state.sex === null || state.bodyWeight === null || age === null) return [];
  const within = ({ min, max }) => age >= min && age <= max;
  return [...(within(UNTRAINED_AGE) ? [UNTRAINED] : []), ...(within(LEVELS_AGE) ? LEVELS : [])]
    .map((level) => ({ label: level.label, kg: level[state.sex] * state.bodyWeight }));
}

const repsLabel = (reps) => `${reps} ${reps === 1 ? 'toisto' : 'toistoa'}`;
const setLabel = ({ weight, reps }) => `${formatPlain(weight)} kg × ${repsLabel(reps)}`;

/* ---------- Näkymien piirto ---------- */

function renderHeader() {
  const { best } = getRecord();
  const name = state.name || 'Nostaja';
  $('#user-line').textContent = `${name} • Taso ${levelFor(best ? sessionMax(best) : 0)}`;
  $('#avatar').textContent = [...name][0].toLocaleUpperCase('fi');
}

/** Muistutus tauosta tai levosta, tai null. Tauko päättyy uuteen treeniin ja lepomuistutus yhteen lepopäivään. */
function getReminder(days, today = toIsoDate()) {
  if (days.length === 0) return null;
  const sinceLast = daysBetween(days[days.length - 1], today);
  if (sinceLast >= BREAK_DAYS) {
    return {
      title: `Edellisestä treenistä on ${sinceLast} päivää`,
      text: sinceLast >= LONG_BREAK_DAYS
        ? 'Voima alkaa yleensä heiketä noin kolmen viikon tauon jälkeen. Aloita tavallista kevyemmillä painoilla.'
        : 'Yksikin treeni viikossa auttaa pitämään kehitystä yllä.',
    };
  }
  const streak = trainingStreak(days);
  if (sinceLast <= 1 && streak >= REST_STREAK_DAYS) {
    return {
      title: `Treenasit ${streak} päivänä peräkkäin`,
      text: 'Muista levätäkin, niin tulokset pääsevät kasvamaan. Penkkitreenistä palautuminen vie yleensä 1–2 päivää, raskaasta treenistä joskus 3.',
    };
  }
  return null;
}

function renderReminder() {
  const reminder = getReminder(trainingDays());
  $('#reminder').hidden = reminder === null;
  if (reminder === null) return;
  $('#reminder-title').textContent = reminder.title;
  $('#reminder-text').textContent = reminder.text;
}

const REST_REASONS = {
  record: 'Teit viimeksi ennätyksen',
  heavy: 'Nostit viimeksi tavallista enemmän kiloja',
  tired: 'Edellinen treeni tuntui raskaalta',
  other: 'Teit viimeksi myös muita rinta- tai olkapääliikkeitä',
  frequent: 'Treenejä on kertynyt tiheään',
};

/** Juhlapyhän tai teemapäivän aikana rivi merkistä, jota ei ole vielä saatu (badges.js). */
function renderHoliday(today, nextDay) {
  const holiday = openHoliday(getBadges(), today, nextDay);
  $('#holiday-open').hidden = holiday === null;
  if (holiday === null) return;
  const last = parseIsoDate(holiday.to).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' });
  const when = holiday.to !== today ? `viimeistään\u00a0${last}` : holiday.from === today ? 'tänään' : 'vielä tänään';
  $('#holiday-text').textContent = holiday.from > today ? `${holiday.emoji} Huomenna merkki: ${holiday.name}` : `${holiday.emoji} Merkki ${holiday.name}: treenaa ${when}`;
}

/** Synttäriviikolla rivi Penkkisynttäreistä, kunnes merkki on saatu (badges.js). Näkyy myös juhlapyhän rivin kanssa. */
function renderBirthday(today) {
  const week = openBirthday(getBadges(), firstUseDay(), today);
  $('#birthday-open').hidden = week === null;
  if (week === null) return;
  const last = parseIsoDate(week.to).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' });
  $('#birthday-text').textContent = `🎂 ${week.years === 1 ? 'Vuosi' : `${week.years} vuotta`} täynnä! Treenaa ${
    week.to === today ? 'vielä tänään' : `viimeistään\u00a0${last}`}, niin saat Penkkisynttärit`;
}

/** Rivi kavereista, jotka ovat jo treenanneet tänään. Ei näy, jos on itse treenannut tai lepo on nyt parempi. */
function renderFriendsToday(days, today, nextDay) {
  const show = social.friendsToday > 0 && nextDay <= today && !days.includes(today);
  $('#friends-today').hidden = !show;
  if (show) $('#friends-today-text').textContent = friendsTodayText(social.friendsToday);
}

function renderNextDay() {
  const days = trainingDays();
  $('#next-day').hidden = days.length === 0;
  window.renderCare?.();   // välipäivän huolto (care.js)
  if (days.length === 0) return;
  const today = toIsoDate();
  const { date, reason } = nextTrainingDay(days, today);
  renderBirthday(today);
  renderHoliday(today, date);
  renderFriendsToday(days, today, date);
  const inDays = daysBetween(today, date);
  const dayName = parseIsoDate(date).toLocaleDateString('fi-FI', { weekday: 'long' });
  const shortDate = parseIsoDate(date).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' });
  $('#next-day-value').textContent = inDays === 0 ? 'Tänään' : inDays === 1 ? `Huomenna ${shortDate}` : `${dayName} ${shortDate}`;
  $('#next-day-text').textContent = inDays === 0 ? 'Olet ehtinyt palautua edellisestä treenistä.'
    : reason === null ? 'Yksi lepopäivä väliin, niin voima ehtii palautua.'
    : `${REST_REASONS[reason]}, joten kaksi lepopäivää väliin.`;
}

/** Paljonko merkistä puuttuu, tai null, jos sitä ei voi laskea. */
function badgeMissing({ kind, target, value }) {
  if (kind === 'event') return null;
  if (kind === 'body') return value === null ? null : `${formatKg(Math.ceil((1 - value) * state.bodyWeight * 10) / 10)} kg`;
  const left = target - value;
  if (kind === 'streak') return `${left} ${left === 1 ? 'viikko' : 'viikkoa'}`;
  if (kind === 'care') return `${left} ${left === 1 ? 'huolto' : 'huoltoa'}`;
  if (kind === 'cardio') return `${left} ${left === 1 ? 'aerobinen' : 'aerobista'}`;
  if (kind === 'friends') return `${left} ${left === 1 ? 'kaveri' : 'kaveria'}`;
  if (kind === 'growth') return `${formatPlain(Math.ceil(left * 10) / 10)} %`;
  return `${formatPlain(Math.ceil(left * 10) / 10)} kg`;
}

function renderStreak() {
  const days = trainingDays();
  $('#streak').hidden = $('#tiles').hidden = days.length === 0;
  if (days.length === 0) return;
  const today = toIsoDate();
  const { current, longest, doneThisWeek } = weekStreak(days.map(weekIndex), weekIndex(today));
  const lastDay = mondayOf(today) === addDays(today, -6);
  $('#streak-flame').classList.toggle('out', !doneThisWeek);
  $('#streak-value').textContent = current === 0 ? 'Aloita uusi putki' : `${current} ${current === 1 ? 'viikko' : 'viikkoa'}`;
  $('#tile-streak').textContent = $('#streak-value').textContent;
  // Lyhyesti vain silloin, kun putki vaatii jotain
  $('#tile-streak-text').hidden = doneThisWeek || current === 0;
  $('#tile-streak-text').textContent = lastDay ? 'Treenaa vielä tänään' : 'Treenaa viimeistään su';
  $('#streak-text').textContent = [
    current === 0 ? 'Yksi treeni viikossa riittää.'
      : doneThisWeek ? 'Tämän viikon treeni on tehty. Lepopäivät eivät katkaise putkea.'
      : `Treenaa ${lastDay ? 'vielä tänään' : 'viimeistään sunnuntaina'}, niin putki jatkuu.`,
    longest > current ? `Pisin putkesi: ${longest} ${longest === 1 ? 'viikko' : 'viikkoa'}.` : '',
  ].join(' ').trim();
}

/** Monesko kerta: numero merkin kulmassa toisesta kerrasta alkaen. */
const badgeTimes = (count) => (count > 1 ? `<span class="badge-times">${count}</span>` : '');

const badgeItem = ({ kind, emoji, name, date, count }, text) => `
  <li class="${date === null ? 'locked' : ''}">
    <span class="badge-icon" aria-hidden="true">${emoji}${badgeTimes(count)}</span>
    <span class="badge-name">${name}${count > 1 ? `<span class="sr-only">, ${count} ${kind === 'birthday' ? 'vuotta' : 'kertaa'}</span>` : ''}</span>
    ${text ? `<span class="badge-info">${text}</span>` : ''}
  </li>`;

/* Merkit-ruutu Treenit-välilehdellä: viimeksi saadut merkit pieninä. Uusi merkki hehkuu, kunnes merkit on katsottu tällä laitteella. */
const SEEN_BADGES_KEY = 'penkista-nousee:katsotut-merkit';   // { tunniste: montako kertaa saatu }
const NEW_BADGE_DAYS = 14;

function readSeenBadges() {
  try { return JSON.parse(localStorage.getItem(SEEN_BADGES_KEY)) ?? {}; } catch { return {}; }
}

function renderBadgeTile(badges, next) {
  let seen = readSeenBadges();
  if (document.body.dataset.page === 'hall-of-fame') {
    seen = Object.fromEntries(badges.filter((b) => b.date !== null).map((b) => [b.id, b.count]));
    try { localStorage.setItem(SEEN_BADGES_KEY, JSON.stringify(seen)); } catch { /* tallennustila ei käytössä */ }
  }
  const latest = latestBadges(badges, 3);
  const unseen = new Set(unseenBadges(badges, seen, addDays(toIsoDate(), -NEW_BADGE_DAYS)).map((b) => b.id));
  const icon = ({ id, emoji }, type) => `<span class="tile-badge ${type}" data-id="${id}" aria-hidden="true">${emoji}</span>`;
  const html = latest.length > 0
    ? latest.map((b) => icon(b, unseen.has(b.id) ? 'new' : '')).join('') + (unseen.size > 0 ? '<span class="sr-only">Uusi merkki</span>' : '')
    : next ? `${icon(next, 'locked')}<span class="sr-only">Seuraavaksi ${next.name}</span>` : '';
  const box = $('#tile-badge-icons');
  if (box.dataset.html === html) return;   // animaatio ei ala alusta turhaan
  box.dataset.html = html;
  box.innerHTML = html;
}

/** Merkit ponnahtavat esiin kerran, kun ruutu tulee näkyviin. */
function watchBadgeTile() {
  const box = $('#tile-badge-icons');
  if (!('IntersectionObserver' in window)) return;
  box.classList.add('waiting');
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    observer.disconnect();
    box.classList.replace('waiting', 'pop');
    setTimeout(() => box.classList.remove('pop'), 1200);
  }, { threshold: .9 });
  observer.observe(box);
}

/** Milloin Penkkisynttärit voi saada: 24.–30.12.2027. Ilman treenejä kerrotaan, mistä vuosi lasketaan. */
function birthdayInfo() {
  const start = firstUseDay();
  if (start === null) return 'Vuosi ensimmäisestä kirjauksesta';
  const week = birthdayWindow(start, toIsoDate());
  return `${holidaySpan(week)}${week.to.slice(0, 4)}`;
}

/** Kaikki merkit ja oma tilanne. Myös selitykset (badge-info.js) lukevat tämän. */
window.getAllBadges = () => [...getBadges(), ...getCareBadges(), ...getCardioBadges(), ...eventProgress(social.awards, social.friends.length)];

/** Hall of Famen merkki on painike, joka avaa selityksen (badge-info.js). */
const badgeButton = (badge, text) => badgeItem(badge, text)
  .replace(/<li class="(.*?)">/, `<li class="$1" data-badge="${badge.id}"><button type="button" aria-expanded="false">`)
  .replace('</li>', '</button></li>');

function renderBadges() {
  const badges = window.getAllBadges();
  const count = `${badges.filter((b) => b.date !== null).length}/${badges.length}`;
  $('#badges-count').textContent = count;
  $('#tile-badges').textContent = count;
  // Juhlapyhän merkin alla on juhlan päivä ja uudelleen saatavan kilomerkin alla seuraava mahdollisuus. Treenin päivä on merkin selityksessä.
  const list = (shown) => shown.map((badge) => badgeButton(badge,
    badge.date !== null && badge.kind === 'holiday' ? `<span class="sr-only">Saatu, juhlan päivä </span>${formatDate(holidayDay(badge.id, badge.date))}`
      : badge.nextFrom ? `<span class="sr-only">Saatu. </span>Seuraava ${holidaySpan({ from: badge.nextFrom, to: badge.nextFrom })} alkaen`
      : badge.date !== null && badge.kind === 'total' ? `<span class="sr-only">Saatu. </span>Seuraavaan ${badgeMissing(badge)}`
      : badge.date !== null ? `<span class="sr-only">Saatu </span>${formatDate(badge.date)}`
      : badge.hint ? badge.hint
      : badge.kind === 'holiday' || badge.kind === 'theme' ? holidaySpan(holidayWindow(badge.id, toIsoDate()))
      : badge.kind === 'birthday' ? birthdayInfo()
      : badgeMissing(badge) === null ? (state.bodyWeight === null ? 'Lisää paino profiiliin' : '') : `Puuttuu ${badgeMissing(badge)}`)).join('');
  // Neljä kilomerkkiä, Aamuvirkku, Penkkisynttärit ja Sisupussi viimeisinä, jotta muut merkit pysyvät kolmen riveinä aiheittain. Juhlapyhät ja teemapäivät ovat omien otsikoidensa alla.
  const ofKind = (kind) => badges.filter((b) => b.kind === kind);
  const restoreInfo = window.keepBadgeInfo?.();   // avoin selitys jää auki
  $('#badges').innerHTML = list([...badges.filter((b) => !['total', 'morning', 'birthday', 'grit', 'holiday', 'theme'].includes(b.kind)), ...ofKind('total'), ...ofKind('morning'), ...ofKind('birthday'), ...ofKind('grit')]);
  $('#holiday-badges').innerHTML = list(ofKind('holiday'));
  $('#theme-badges').innerHTML = list(ofKind('theme'));
  restoreInfo?.();

  const next = nextBadge(badges);
  $('#badge-next').textContent = next ? `Merkit ${count}. Seuraavaksi ${next.emoji} ${next.name}, puuttuu ${badgeMissing(next)}` : `Merkit ${count}`;
  renderBadgeTile(badges, next);
  renderStats(badges);
}

function renderHero() {
  const { best, isNew } = getRecord();
  const max = best ? sessionMax(best) : 0;
  $('#hero-value').textContent = best ? formatKg(max) : '–';
  $('#hero-unit').hidden = !best;
  $('#hero-basis').textContent = best
    ? `${setLabel(bestSet(best.sets))}, ${formatDate(best.date)}${isImpossible(best) ? '. Kova väite 🤔' : ''}`
    : 'Tallenna ensimmäinen nostosi.';
  $('#hero-pr').hidden = !isNew || isImpossible(best);

  const whole = getRecord(wholeMax, sortedSessions().filter((s) => !isImpossible(s) && wholeMax(s) !== null)).best;
  $('#whole-row').hidden = whole === null;
  $('#whole-basis').textContent = whole ? `${whole.sets.length} sarjaa, ${formatDate(whole.date)}` : '';
  $('#whole-value').textContent = whole ? Math.round(wholeMax(whole)) : '';

  const heavy = getRecord(sessionWeight);
  $('#lift-value').textContent = heavy.best ? `${formatPlain(sessionWeight(heavy.best))} kg` : '–';
  const lift = getLiftRecord();
  $('#lift-basis').textContent = lift
    ? `${repsLabel(lift.set.reps)}, ${formatDate(lift.session.date)}`
    : 'Suurin paino, jonka olet nostanut.';
  $('#lift-pr').hidden = !lift || isImpossible(lift.session);
  $('#lift-pr').textContent = LIFT_LABELS[lift?.kind] ?? '';
  $('#lift-pr').classList.toggle('badge-quiet', lift?.kind === 'own');
  $('#share-record').hidden = getSharedRecord().best === null;

  // Pääkortissa on viime viikkojen taso. Ennen kuin sen voi laskea, luku on arvioitu maksimi.
  const current = currentMax(trendSets(), toIsoDate());
  const missing = TREND.minCurrentDays - current.days;
  const shown = current.value ?? max;
  const pct = Math.floor((shown / state.goal) * 100 + 1e-9);
  $('#hero-title').textContent = current.value === null ? 'Arvioitu maksimi' : 'Arvioitu maksimi nyt';
  $('#current-value').textContent = best ? formatKg(shown) : '–';
  $('#current-unit').hidden = !best;
  $('#current-basis').textContent = !best ? 'Tallenna ensimmäinen nostosi.'
    : current.value === null ? `Tämänhetkinen arvio tulee, kun treenaat vielä ${missing} päivänä 6 viikon sisällä.`
    : `Viimeiset 6 viikkoa, ${current.days}\u00a0treenipäivää`;
  $('#current-lift').hidden = !heavy.best;
  $('#current-lift strong').textContent = heavy.best ? `${formatPlain(sessionWeight(heavy.best))} kg` : '';
  $('#ring').setAttribute('stroke-dasharray', `${Math.min(100, pct)} 100`);
  $('#ring').style.visibility = pct > 0 ? 'visible' : 'hidden';
  $('#ring-pct').textContent = `${pct} %`;
  $('#ring-goal').textContent = `${formatPlain(state.goal)} kg`;
}

/** Nostetut kilot, huollot ja aerobiset kuluvalta viikolta, kuukaudelta ja vuodelta.
    Kovat väitteet jäävät pois kuten merkeistä. Huollon ja aerobisen määrä tulee näkyviin ensimmäisestä merkinnästä. */
function renderPeriods() {
  const today = toIsoDate();
  const monday = mondayOf(today);
  const sums = (items) => periodSums(items, monday, today);
  const once = (dates) => dates.map((date) => ({ date, value: 1 }));
  const lifted = sums(sortedSessions().filter((s) => !isImpossible(s)).map((s) => ({ date: s.date, value: totalWeight(s.sets) })));
  const extras = [[careDays(), 'huolto', 'huoltoa'], [cardioDays(), 'aerobinen', 'aerobista']]
    .filter(([dates]) => dates.length > 0)
    .map(([dates, one, many]) => ({ counts: sums(once(dates)), one, many }));
  const periods = [
    ['week', `Viikko ${weekNumber(monday)}`],
    ['month', parseIsoDate(today).toLocaleDateString('fi-FI', { month: 'long' })],
    ['year', today.slice(0, 4)],
  ];
  $('#periods').hidden = trainingDays().length === 0 && extras.length === 0;
  $('#periods-list').innerHTML = periods.map(([key, label]) => `
    <div>
      <dt>${label}</dt>
      <dd class="periods-kg">${formatPlain(Math.round(lifted[key]))}<span> kg</span></dd>
      ${extras.map(({ counts, one, many }) => `<dd>${counts[key]} ${counts[key] === 1 ? one : many}</dd>`).join('')}
    </div>`).join('');
}

/** Päivittää lomakkeen kentät input-muuttujan arvoihin. */
function renderInputs() {
  for (const key of ['weight', 'reps']) {
    $(`#${key}`).value = formatPlain(input[key]);
  }
  $('#estimate').textContent = `${formatKg(oneRepMax(input))} kg`;
  renderSpotter();
  $('#estimate-note').textContent = input.reps > 10 ? ' (yli 10 toistolla arvio on epätarkempi)' : '';
  renderTotal();
}

/** Muistutus varmistajasta raskaassa nostossa. Nuorelle lomakkeessa on jo oma huomautus aikuisesta valvojasta. */
function renderSpotter() {
  const age = ageThisYear();
  const best = getSharedRecord().best;
  const max = currentMax(trendSets(), toIsoDate()).value ?? (best && sessionMax(best));
  $('#spotter').hidden = (age !== null && age <= 18) || !needsSpotter(input.weight, max);
}

/** Kertyneet kilot lomakkeen alareunassa. Parhaasta sarjasta summa ei saa näyttää koko treenin kiloilta. */
function renderTotal() {
  const all = state.mode === 'all';
  $('#total-label').textContent = all ? 'Nostettu yhteensä' : 'Tässä sarjassa yhteensä';
  $('#total').textContent = `${formatPlain(totalWeight(all ? state.draft : [input]))} kg`;
}

function renderForm() {
  const all = state.mode === 'all';
  const count = state.draft.length;
  $(`input[name="mode"][value="${state.mode}"]`).checked = true;
  $('#sets-panel').hidden = !all;
  $('#save').disabled = all && count === 0;
  $('#save').textContent = !all ? 'Tallenna suoritus'
    : count === 0 ? 'Lisää ensin sarja'
    : `Tallenna treeni (${count} ${count === 1 ? 'sarja' : 'sarjaa'})`;

  $('#draft-sets').innerHTML = state.draft.map((set, i) => `
    <li class="row">
      <span class="row-sub">${i + 1}.</span>
      <span class="row-main font-semibold">${setLabel(set)}</span>
      <span class="row-sub">Arvio ${formatKg(oneRepMax(set))}</span>
      <button type="button" class="icon-btn" data-remove-set="${i}" aria-label="Poista sarja ${i + 1}"><i data-lucide="x"></i></button>
    </li>`).join('');
  drawIcons($('#draft-sets'));
  $('#draft-open').hidden = !all || count === 0;
  $('#draft-text').textContent = `${count} ${count === 1 ? 'sarja' : 'sarjaa'}, ${formatPlain(totalWeight(state.draft))} kg`;
  renderTotal();
}

/** Fiilisvaihtoehdot ja muistiinpanon pituus uuden treenin lomakkeelle ja muokkausikkunaan. */
function renderFeelings() {
  const buttons = FEELINGS.map(({ id, emoji, label }) => `
    <button type="button" data-feeling="${id}" aria-label="${label}">
      <span class="emoji" aria-hidden="true">${emoji}</span><span>${label.replace('Super', 'Super&shy;')}</span>
    </button>`).join('');
  for (const box of ['#feelings', '#edit-feelings']) $(box).innerHTML = buttons;
  for (const note of ['#note', '#edit-note']) $(note).maxLength = NOTE_MAX;
  setFeeling(null);
}

function markFeeling(box, id) {
  $(box).querySelectorAll('[data-feeling]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.feeling === id));
  });
}

function setFeeling(id) {
  feeling = id;
  markFeeling('#feelings', id);
}

const badgeLabel = ({ name, count }) => `${name}${count > 1 ? ` (${count}.)` : ''}`;

/** Treenin tuomat merkit pieninä. Napautus avaa treenin, jossa merkeillä on nimet. */
const rowBadges = (session, badges) => (badges ? `
        <button type="button" class="row-badges" data-edit-session="${escapeHtml(session.id)}" aria-label="Treenin merkit: ${badges.map(badgeLabel).join(', ')}. Avaa treeni ${formatDate(session.date)}">
          ${badges.map((b) => `<span class="tile-badge" title="${badgeLabel(b)}">${b.emoji}</span>`).join('')}
        </button>` : '');

/** Viimeisimmät treenit lyhyesti. Muokkaus ja poisto ovat Kehitys-välilehden listassa. */
function renderRecent() {
  const sessions = sortedSessions().reverse().slice(0, RECENT_COUNT);
  $('#recent-card').hidden = sessions.length === 0;
  $('#recent').innerHTML = sessions.map((session) => `
    <li class="row">
      <div class="row-main">
        <p class="font-semibold">${parseIsoDate(session.date).toLocaleDateString('fi-FI', { weekday: 'short', day: 'numeric', month: 'numeric' })}</p>
        <p class="row-sub">${session.sets.map((s) => `<span class="whitespace-nowrap">${formatPlain(s.weight)} × ${s.reps}</span>`).join(', ')}</p>
      </div>
      <span class="row-value"><span class="row-sub font-normal">Arvio</span> ${formatKg(sessionMax(session))} kg</span>
    </li>`).join('');
}

function resetDate() {
  const today = toIsoDate();
  $('#date').max = today;
  if (!dateTouched) $('#date').value = today;
}

/** Treenin arviot. Koko treenistä laskettu (fatigue.js) on karkeampi, joten se näytetään täysinä kiloina. Muualla käytetään vain parasta sarjaa, paitsi Sisupussi-merkissä. */
function estimateRows(session) {
  const whole = wholeMax(session);
  const row = (label, value) => `<p class="flex justify-between gap-3"><span class="row-sub">${label} arvioiden:</span> <span class="row-value">${value} kg</span></p>`;
  return `<div class="row-awards">${row('Parhaasta sarjasta', formatKg(sessionMax(session)))}${
    whole === null ? '' : row('Koko treenistä', `noin ${Math.round(whole)}`)}</div>`;
}

function renderHistory() {
  const sessions = sortedSessions().reverse();
  const visible = showAllHistory ? sessions : sessions.slice(0, HISTORY_PREVIEW);
  const list = $('#history');
  const earned = sessionBadges(getBadges());
  const records = getRecordHistory();

  list.innerHTML = visible.map((session) => {
    // Kaikki sarjat -treenistä näytetään jokainen sarja, muuten vain paras.
    const sets = session.sets.map((s, i) =>
      `<span class="whitespace-nowrap">${formatPlain(s.weight)} × ${s.reps}${i < session.sets.length - 1 ? ',' : ''}</span>`).join(' ');
    const felt = FEELINGS.find((f) => f.id === session.feeling);
    return `
    <li class="row flex-wrap">
      <div class="row-main">
        <p class="font-semibold">${formatDate(session.date)}${felt ? ` <span role="img" aria-label="${felt.label}" title="${felt.label}">${felt.emoji}</span>` : ''}</p>
        <p class="row-sub">${session.mode === 'all' ? 'Sarjat' : 'Paras sarja'}: ${sets}</p>
        <p class="row-sub">${session.mode === 'all' ? 'Yhteensä' : 'Sarjassa yhteensä'}: <strong class="whitespace-nowrap text-ink">${formatPlain(totalWeight(session.sets))} kg</strong></p>
        ${isImpossible(session) ? claimHtml : ''}
        ${session.other ? '<p class="row-sub">+ muita rinta- tai olkapääliikkeitä</p>' : ''}
        ${session.note ? `<p class="mt-1 text-sm">${escapeHtml(session.note)}</p>` : ''}
      </div>
      <div class="flex shrink-0 gap-3 self-start">
        <button type="button" class="icon-btn" data-edit-session="${escapeHtml(session.id)}" aria-label="Muokkaa treeniä ${formatDate(session.date)}"><i data-lucide="pencil"></i></button>
        <button type="button" class="icon-btn" data-remove-session="${escapeHtml(session.id)}" aria-label="Poista treeni ${formatDate(session.date)}"><i data-lucide="trash-2"></i></button>
      </div>
      ${estimateRows(session)}
      ${records.has(session.id) || earned.has(session.id) ? `<div class="row-awards">
        ${records.has(session.id) ? `<span class="badge">${recordLabel(records.get(session.id))} 🔥</span>` : ''}
        ${rowBadges(session, earned.get(session.id))}
      </div>` : ''}
    </li>`;
  }).join('') || '<li class="row row-sub">Tallentamasi treenit näkyvät tässä.</li>';
  drawIcons(list);

  const more = $('#history-more');
  more.hidden = sessions.length <= HISTORY_PREVIEW;
  more.textContent = showAllHistory ? 'Näytä vähemmän' : `Näytä kaikki (${sessions.length})`;
  document.querySelectorAll('[data-send-history]').forEach((button) => { button.hidden = sessions.length === 0; });   // history.js
  window.renderInstall?.();   // kortti sovelluksen tallentamiseen tulee ensimmäisen treenin jälkeen (install.js)
}

/* ---------- Kehityskäyrä ---------- */

let chart = null;

/** Yksi piste päivää kohti: päivän suurin arvo valitulla mittarilla. */
function chartPoints(metric) {
  const byDate = new Map();
  for (const session of sortedSessions()) {
    byDate.set(session.date, Math.max(byDate.get(session.date) ?? 0, metric(session)));
  }
  return [...byDate].map(([date, value]) => ({ x: parseIsoDate(date).getTime(), y: Math.round(value * 10) / 10 }));
}

/** Päivän treenien fiilikset ja muistiinpanot kaavion selitteeseen. */
const dayFeelings = (ms) =>
  sortedSessions().filter((s) => s.date === toIsoDate(new Date(ms))).flatMap((s) => feelingLines(s));

const formatChange = (n) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${formatPlain(Math.abs(n))} kg`;

/** Arvioitu ajankohta: lähellä viikkoina, kauempana kuukautena. */
function goalTime(days) {
  if (days > 365) return 'yli vuoden päästä';
  const weeks = Math.max(1, Math.round(days / 7));
  if (weeks <= 8) return weeks === 1 ? 'noin viikon päästä' : `noin ${weeks} viikon päästä`;
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `arviolta ${date.toLocaleDateString('fi-FI', { month: 'long' })}ssa ${date.getFullYear()}`;
}

function forecastText({ status, perWeek, daysToGoal }) {
  const goal = `${formatPlain(state.goal)} kg`;
  if (status === 'reached') return `Tavoite ${goal} on täynnä. Voit asettaa uuden tavoitteen profiilissa.`;
  if (status === 'too-few') return 'Ennuste tavoitteeseen tulee, kun olet treenannut neljällä eri viikolla ja viimeisten 6 viikon aikana vähintään kolmena päivänä.';
  if (status === 'flat') return 'Arvioitu maksimisi on pysynyt viime viikkoina suunnilleen samana, joten tavoitepäivää ei voi vielä arvioida.';
  if (status === 'falling') return `Suunta on nyt laskeva, ${formatChange(perWeek)} viikossa. Tavoitepäivä tulee näkyviin, kun suunta kääntyy nousuun.`;
  return `Suunta ${formatChange(perWeek)} viikossa. Tällä vauhdilla tavoite ${goal} täyttyy ${goalTime(daysToGoal)}. Kehitys yleensä hidastuu ajan myötä, joten arvio on suuntaa antava.`;
}

/** Ennusteviiva nykyisestä maksimista eteenpäin, enintään 12 viikkoa ja enintään historian mittainen. */
function forecastPoints({ status, perWeek, daysToGoal }, firstTime) {
  if (status !== 'rising') return [];
  const start = parseIsoDate(toIsoDate());
  const history = Math.round((start.getTime() - firstTime) / 86400000);
  const days = Math.min(daysToGoal, 84, history);
  const end = new Date(start);
  end.setDate(end.getDate() + days);
  const from = currentMax(trendSets(), toIsoDate()).value;
  const to = days === daysToGoal ? state.goal : from + (perWeek * days) / 7;
  return [{ x: start.getTime(), y: from }, { x: end.getTime(), y: to }];
}

const BADGE_RADIUS = 13;   // merkin koko kehityskäyrällä, pikseleinä

/** Käyrällä näkyvät merkit: [{ index: pisteen järjestysnumero, time, badges }] vanhimmasta uusimpaan. */
function chartBadges(points) {
  const earned = getBadges().filter((b) => b.date !== null);
  // Saman merkin eri kerrat näkyvät omilla päivillään, ja count on silloin sen kerran numero.
  // Aamuvirkku näkyy vain ensimmäisen kerran, jottei se peitä aamutreenaajan käyrää.
  const onDay = (iso) => earned.filter((b) => (b.kind === 'morning' ? b.dates[0] === iso : b.dates.includes(iso))).map((b) => ({ ...b, count: b.numbers[b.dates.lastIndexOf(iso)] }));
  return points
    .map(({ x }, index) => ({ index, time: x, badges: onDay(toIsoDate(new Date(x))) }))
    .filter((day) => day.badges.length > 0);
}

/** Merkit ryhmiteltyinä sen mukaan, miten ne mahtuvat käyrälle. Reunimmaiset pysyvät kaavion sisällä. */
function chartBadgeGroups({ chartArea, scales }, days) {
  const inside = (x) => Math.min(Math.max(x, chartArea.left + BADGE_RADIUS), chartArea.right - BADGE_RADIUS);
  return badgeGroups(days.map((day) => ({ ...day, x: inside(scales.x.getPixelForValue(day.time)) })), 2 * BADGE_RADIUS + 8);
}

/** Kaavion selitteeseen pisteen kohdalla olevan ryhmän merkit. Lähekkäiset treenipäivät ovat niin tiheässä,
    että merkin alla oleva päiväkin kelpaa. Jos merkit ovat eri päiviltä, otsikossa on aikaväli. */
function badgeLines(target, days, time) {
  const x = target.scales.x.getPixelForValue(time);
  const groups = chartBadgeGroups(target, days);
  const group = groups.find((g) => g.days.some((day) => day.time === time)) ?? groups.find((g) => Math.abs(g.x - x) <= BADGE_RADIUS);
  if (!group) return [];
  const [from, to] = [group.days[0], group.days[group.days.length - 1]].map((day) => formatDate(toIsoDate(new Date(day.time))));
  const names = group.days.flatMap((day) => day.badges.map(({ emoji, name, count }) => `${emoji} ${name}${count > 1 ? ` (${count}.)` : ''}`));
  const title = `${names.length === 1 ? 'Merkki' : 'Merkit'} ${from === to ? from : `${from}–${to}`}`;
  return [title, ...badgeRows(names)];
}

/** Piirtää ansaitut merkit arvioidun maksimin käyrän yläpuolelle, selitteen alle. */
const badgePlugin = (days, color) => ({
  id: 'badges',
  afterDatasetsDraw(target) {
    const { ctx } = target;
    const circle = (x, y, radius, fill, stroke) => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    const text = (value, x, y, font, fill) => {
      ctx.font = `${font} ${Chart.defaults.font.family}`;
      ctx.fillStyle = fill;
      ctx.fillText(value, x, y);
    };
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const { x, days: [first], main, count } of chartBadgeGroups(target, days)) {
      const y = target.getDatasetMeta(0).data[first.index].y - BADGE_RADIUS - 8;
      circle(x, y, BADGE_RADIUS, color('--card'), color('--chart-max'));
      text(main.emoji, x, y + 1, '15px', color('--ink'));
      if (count > 1) {
        circle(x + 11, y - 10, 8, color('--ink'), color('--card'));
        text(count, x + 11, y - 9.5, '700 10px', color('--card'));
      }
    }
    ctx.restore();
  },
});

function renderChart() {
  const points = chartPoints(sessionMax);
  const lifts = chartPoints(sessionWeight);   // samat päivät kuin points
  const box = $('#chart-box');
  const canvas = $('#chart');
  const sub = $('#chart-sub');

  box.hidden = points.length === 0 || !window.Chart;
  $('#chart-legend').hidden = box.hidden;
  const forecast = goalForecast(trendSets(), state.goal, toIsoDate());
  $('#forecast').hidden = points.length === 0;
  $('#forecast').textContent = forecastText(forecast);
  $('#legend-forecast').hidden = forecast.status !== 'rising';
  if (points.length === 0) {
    sub.textContent = 'Käyrä alkaa ensimmäisestä tallennetusta treenistä.';
    return;
  }
  const first = points[0];
  const last = points[points.length - 1];
  const firstLift = lifts[0].y;
  const lastLift = lifts[lifts.length - 1].y;
  sub.textContent = !window.Chart ? 'Kaaviota ei voitu ladata. Tarkista verkkoyhteys ja päivitä sivu.'
    : points.length === 1 ? 'Seuraava treenipäivä piirtää käyrät.'
    : 'Muutos ensimmäisestä treenipäivästä viimeisimpään';
  if (!window.Chart) return;
  $('#change-max').textContent = points.length > 1 ? formatChange(last.y - first.y) : '';
  $('#change-lift').textContent = points.length > 1 ? formatChange(lastLift - firstLift) : '';
  canvas.setAttribute('aria-label',
    `Kehitys, ${points.length} treenipäivää. Arvioitu maksimi: ensin ${formatKg(first.y)} kg, viimeksi ${formatKg(last.y)} kg. `
    + `Raskain nosto: ensin ${formatPlain(firstLift)} kg, viimeksi ${formatPlain(lastLift)} kg.`);

  const ahead = forecastPoints(forecast, first.x);
  const endX = ahead.length ? ahead[1].x : last.x;
  const DAY = 86400000;
  const pad = points.length === 1 ? DAY : 0;
  const shortDate = (ms) => new Date(ms).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' });
  const longDate = (ms) => new Date(ms).toLocaleDateString('fi-FI');
  const showYears = endX - first.x > 300 * DAY;   // lyhyellä jaksolla päivä ja kuukausi riittävät

  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();   // ulkoasun värit: style.css ja themes.css
  const maxColor = color('--chart-max');
  const chartFill = color('--chart-fill');

  const line = (label, data, lineColor) => ({
    label,
    data,
    borderColor: lineColor,
    clip: 8,                              // reunimmaiset pisteet näkyvät kokonaan
    borderWidth: 2.5,
    cubicInterpolationMode: 'monotone',   // käyrä ei ylitä todellisia arvoja
    pointRadius: points.length > 30 ? 0 : 4,
    pointHoverRadius: 6,
    pointBackgroundColor: lineColor,
    pointBorderColor: color('--chart-point'),
    pointBorderWidth: 2,
  });
  const badgeDays = window.isSimpleView?.() ? [] : chartBadges(points);
  $('#legend-badges').hidden = badgeDays.length === 0;
  const allValues = [...points, ...lifts, ...ahead].map((p) => p.y);

  if (chart) chart.destroy();
  Chart.defaults.font.family = 'Inter, "Suomen lippu", system-ui, sans-serif';
  chart = new Chart(canvas, {
    type: 'line',
    plugins: [badgePlugin(badgeDays, color)],
    data: {
      datasets: [
        { ...line('Arvioitu maksimi', points, maxColor), fill: chartFill === 'transparent' ? false : 'start', backgroundColor: chartFill },
        line('Raskain nosto', lifts, color('--chart-lift')),
        { ...line('Ennuste', ahead, maxColor), borderDash: [6, 5], pointRadius: 4, pointBackgroundColor: color('--chart-point'), pointBorderColor: maxColor },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: badgeDays.length ? 2 * BADGE_RADIUS : 0 } },   // tilaa ylimmän pisteen merkille
      animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 400 },
      interaction: { mode: 'nearest', axis: 'x', intersect: false },   // ennusteella on omat päivänsä
      plugins: {
        legend: { display: false },
        tooltip: {
          usePointStyle: true,
          backgroundColor: color('--chart-tooltip'),
          padding: 10,
          footerFont: { weight: 'normal' },
          callbacks: {
            title: ([item]) => longDate(item.parsed.x),
            label: (item) => ` ${item.dataset.label}: ${formatPlain(item.parsed.y)} kg`,
            footer: ([item]) => (item ? [...badgeLines(item.chart, badgeDays, item.parsed.x), ...dayFeelings(item.parsed.x)] : []),
          },
        },
      },
      scales: {
        x: {
          type: 'linear',     // aika-akseli: välit vastaavat oikeita päiviä
          min: first.x - pad,
          max: endX + pad,
          grid: { display: false },
          border: { color: color('--line') },
          // Enintään neljä päivämäärää tasavälein kokonaisille päiville.
          afterBuildTicks: (axis) => {
            const days = Math.round((endX - first.x) / DAY);
            const steps = Math.min(3, days);
            const values = steps === 0 ? [first.x]
              : Array.from({ length: steps + 1 }, (_, i) => {
                const date = new Date(first.x);
                date.setDate(date.getDate() + Math.round((days * i) / steps));
                return date.getTime();
              });
            axis.ticks = values.map((value) => ({ value }));
          },
          ticks: {
            autoSkip: false,
            align: points.length === 1 ? 'center' : 'inner',
            maxRotation: 0,
            color: color('--muted'),
            callback: (value) => (showYears
              ? new Date(value).toLocaleDateString('fi-FI', { month: 'numeric', year: 'numeric' })
              : shortDate(value)),
          },
        },
        y: {
          suggestedMin: Math.min(...allValues) - 5,
          suggestedMax: Math.max(...allValues) + 5,
          grid: { color: color('--chart-grid') },
          border: { display: false },
          ticks: { maxTicksLimit: 5, color: color('--muted'), callback: (value) => `${formatPlain(value)} kg` },
        },
      },
    },
  });
}

/* ---------- Treenitiheys ---------- */

function renderFrequency() {
  const days = trainingDays();
  $('#frequency').hidden = days.length === 0;
  if (days.length === 0) return;

  $('#frequency-value').textContent = `${formatPlain(trainingFrequency(days))} × viikossa`;
  const thisMonday = mondayOf(toIsoDate());
  const weeks = Array.from({ length: FREQUENCY_WEEKS }, (_, i) => {
    const monday = addDays(thisMonday, 7 * (i - FREQUENCY_WEEKS + 1));
    const nextMonday = addDays(monday, 7);
    return { number: weekNumber(monday), count: days.filter((date) => date >= monday && date < nextMonday).length };
  });
  $('#frequency-weeks').innerHTML = weeks.map(({ number, count }) => `
    <li>
      <span class="week-count" aria-hidden="true">${count}</span>
      <span class="week-bar" style="height: ${count * 12 + 2}px" aria-hidden="true"></span>
      <span class="week-number" aria-hidden="true">${number}</span>
      <span class="sr-only">Viikko ${number}: ${count} ${count === 1 ? 'treenipäivä' : 'treenipäivää'}</span>
    </li>`).join('');
}

/* ---------- Hall of Fame ---------- */

// Esimerkkikaverit näyttävät uudelle käyttäjälle, miltä lista näyttää. Ne häviävät ensimmäisen oikean kaverin myötä.
const DEMO_FRIENDS = [
  { nickname: 'Mikko Mestari', lift: 120, confirmed_lift: 120, confirm_count: 3, max: 126, growth: 1.8, badges: ['kg80', 'kg100', 'growth10', 'growth10x3', 'streak12', 'elephant', 'challenge'], demo: true },
  { nickname: 'Petri Penkkaaja', lift: 85, confirmed_lift: 85, max: 90.5, growth: 3.1, goal: 100, demo: true },
  { nickname: 'Risto Reenaaja', lift: 60, confirmed_lift: null, growth: 5.4, demo: true },
];
const HIDDEN_NAME = 'Nimetön nostaja';

// Tiedot palvelimelta. social.js päivittää ne kutsumalla setSocial-funktiota.
let social = { friends: [], everyone: null, confirmed: null, declined: null, confirmCount: 0, awards: null, friendsToday: 0, maxHidden: false, privateDetails: null, relationHtml: null };   // everyone on null, kun ei ole kirjauduttu

function setSocial(next) {
  social = next;
  renderNextDay();
  renderBadges();
  renderHallOfFame();
  renderChallenge();
}

const friendName = (f) => `${escapeHtml(f.nickname ?? HIDDEN_NAME)}${f.demo ? ` ${demoTag}` : ''}`;
const demoTag = '<span class="demo-tag">DEMO</span>';

/** Onko raskain nosto vahvistettu ja montako kaveria sen on vahvistanut. Kevyempi vahvistettu nosto kerrotaan erikseen. */
function confirmationBadge(lift, confirmed, count, waiting = 'Odottaa vahvistusta') {
  if (confirmed !== null && confirmed >= lift) {
    return `<span class="badge badge-confirmed">Vahvistettu <span class="tick">✓</span>${
      count > 1 ? `<span aria-hidden="true"> ×${count}</span><span class="sr-only">, ${count} kaveria vahvisti</span>` : ''}</span>`;
  }
  return `<span class="badge badge-pending">${waiting}</span>${
    confirmed !== null ? ` <span class="row-sub">Vahvistettu ${formatPlain(confirmed)} kg</span>` : ''}`;
}

/** Merkit rivinä, josta napauttamalla aukeavat nimet. `shown` ovat rivillä näkyvät merkit, ja `key` pitää avatun auki, kun lista piirretään uudelleen. */
function badgeDetails(badges, { key, shown = badges, type = '' }) {
  if (badges.length === 0) return '';
  return `<details class="friend-badges ${type}" data-id="${escapeHtml(key)}">
      <summary><span aria-hidden="true">${shown.map((b) => `${b.emoji}${b.count > 1 ? `<sup>${b.count}</sup>` : ''}`).join(' ')}</span><span class="friend-badges-count">${badges.length} ${badges.length === 1 ? 'merkki' : 'merkkiä'}</span></summary>
      <ul>${badges.map((b) => `<li><span aria-hidden="true">${b.emoji}</span> ${b.name}${b.count > 1 ? `, ${b.count} ${b.kind === 'birthday' ? 'vuotta' : 'kertaa'}` : ''}</li>`).join('')}</ul>
    </details>`;
}

/** Piirtää listan niin, että avatut merkit pysyvät auki. */
function drawHofList(list, html) {
  const open = new Set([...list.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  list.innerHTML = html;
  for (const details of list.querySelectorAll('details')) details.open = open.has(details.dataset.id);
}

const HOF_BADGES = 3;   // montako merkkiä näkyy rivillä ennen napautusta

/** Rivi listalla. Arvio ja merkit puuttuvat, jos nostaja ei näytä niitä. */
const hofRow = ({ name, lift, status = '', rank, value = `${formatPlain(lift)} kg`, sub = '', badges = [], key = '', add = '' }, i) => `
  <li class="row${badges.length > 0 ? ' row-with-badges' : ''}">
    <span class="medal medal-${rank ?? i + 1}" aria-label="Sija ${rank ?? i + 1}">${rank ?? i + 1}</span>
    <div class="row-main">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">${add ? `<details class="hof-add" data-id="lisaa-${escapeHtml(key)}"><summary class="font-semibold">${name}</summary><div class="flex flex-wrap items-center">${add}</div></details>` : `<p class="font-semibold">${name}</p>`}${status}</div>
    </div>
    <div class="text-right">
      <p class="row-value text-lg">${value}</p>
      ${sub && `<p class="row-sub whitespace-nowrap">${sub}</p>`}
    </div>
    ${badgeDetails(badges, { key, shown: topBadges(badges, HOF_BADGES), type: 'hof-badges' })}
  </li>`;

/** Listalla näkyvä käyttäjä, jonka saa löytää ja joka ei ole vielä kaveri. Muilta palvelin jättää tunnisteen pois. */
const canAdd = (e) => Boolean(e.id) && e.relation !== 'friend';

// Verrataanko raskainta nostoa vai arvioitua maksimia. Valinta muistetaan tällä laitteella.
const HOF_ORDER_KEY = 'penkista-nousee:hall-of-fame';
let hofOrder = 'lift';
try { if (localStorage.getItem(HOF_ORDER_KEY) === 'max') hofOrder = 'max'; } catch { /* tallennustila ei käytössä */ }

function setHofOrder(value) {
  hofOrder = value;
  try { localStorage.setItem(HOF_ORDER_KEY, value); } catch { /* valinta kestää tämän käynnin */ }
  renderHallOfFame();
}

/** Listan rivit valitun luvun mukaan. Toinen luku on pienellä sen alla, ja se, jonka valittu luku ei näy, jää pois.
    Vahvistusmerkki näkyy vain nostojen listalla, koska kaveri ei voi vahvistaa arviota. */
function hofRows(people) {
  const kg = { lift: (p) => `Nosto ${formatPlain(p.lift)} kg`, max: (p) => `Arvio ${formatKg(p.max)} kg` };
  const other = hofOrder === 'lift' ? 'max' : 'lift';
  return people.filter((p) => p[hofOrder] !== null).sort((a, b) => b[hofOrder] - a[hofOrder]).map((p, i) => hofRow({
    ...p,
    value: hofOrder === 'max' ? `${formatKg(p.max)} kg` : undefined,
    status: hofOrder === 'lift' ? p.status : '',
    sub: p[other] === null ? '' : kg[other](p),
  }, i)).join('');
}

function renderHallOfFame() {
  document.querySelector(`input[name="hof-order"][value="${hofOrder}"]`).checked = true;
  $('#hof-info').textContent = hofOrder === 'lift'
    ? 'Järjestys raskaimman noston mukaan. Kaveri voi vahvistaa noston Kaverit-välilehdellä.'
    : 'Järjestys arvioidun maksimin mukaan. Arvio on laskettu sarjoista, eikä kaveri voi vahvistaa sitä.';
  $('#hof-everyone-info').textContent = hofOrder === 'lift'
    ? 'Vain kaverin vahvistamat nostot. Pääset listalle, kun valitset profiilissa penkkimaksimin näkyvyydeksi Kaikki. Arvio ja merkit näkyvät, jos nostaja on valinnut niillekin Kaikki.'
    : 'Vain nostajat, joiden raskaimman noston kaveri on vahvistanut. Arviota ei ole vahvistettu. Pääset listalle, kun valitset profiilissa sekä penkkimaksimin että arvioidun maksimin näkyvyydeksi Kaikki.';
  const own = getSharedRecord(sessionWeight).best;
  const demo = social.friends.length === 0;
  const rows = (demo ? DEMO_FRIENDS : social.friends).map((f) => ({
    name: friendName(f),
    lift: f.lift,
    status: f.lift === null ? '' : confirmationBadge(f.lift, f.confirmed_lift, f.confirm_count),
    max: f.max ?? null,
    badges: badgesFromCodes(f.badges),
    key: f.id ?? f.nickname,
  }));
  if (own) rows.push({ name: 'Sinä', lift: sessionWeight(own), max: sessionMax(getSharedRecord().best),
    badges: badgesFromCodes(badgeCodes(window.getAllBadges())), key: 'me', status: confirmationBadge(
    sessionWeight(own), social.confirmed, social.confirmCount, social.declined === sessionWeight(own) ? 'Kaveri ei vahvistanut' : undefined) });
  const hint = demo ? `
    <li class="row row-sub"><p>DEMO-kaverit ovat esimerkkejä. Ne häviävät, kun <a href="#kaverit" class="font-semibold text-accent-dark underline">lisäät ensimmäisen kaverin</a>.</p></li>` : '';
  drawHofList($('#hof-full'), hofRows(rows) + hint);

  // Omalta riviltä voi puuttua tietoja, koska ne näkyvät kaikille vain omasta valinnasta.
  const ownHint = social.privateDetails && social.everyone?.some((e) => e.is_me) ? `
    <li class="row row-sub"><p>${social.privateDetails} täällä. Voit vaihtaa näkyvyyttä <a href="#profiili" class="font-semibold text-accent-dark underline">profiilissa</a>.</p></li>` : '';
  drawHofList($('#hof-everyone'), social.everyone === null
    ? '<li class="row row-sub"><p>Lista näkyy, kun olet <a href="#kaverit" class="font-semibold text-accent-dark underline">kirjautunut</a>.</p></li>'
    : hofRows(social.everyone.map((e) => ({ name: e.is_me ? 'Sinä' : escapeHtml(e.nickname ?? HIDDEN_NAME), lift: e.lift,
      max: e.max ?? null, badges: badgesFromCodes(e.badges), key: e.is_me ? 'me' : e.id ?? `${e.nickname} ${e.lift}`,
      add: canAdd(e) ? social.relationHtml(e) : '' }))) + ownHint
      || '<li class="row row-sub">Listalla ei ole vielä ketään. Ole ensimmäinen!</li>');

  $('#hof-everyone-add').hidden = !social.everyone?.some((e) => canAdd(e) && (hofOrder === 'lift' || e.max !== null));

  const latest = sortedSessions().pop();
  $('#own-latest').innerHTML = latest ? `
    <p class="row-sub">Treeni ${formatDate(latest.date)}</p>
    ${latestRows(latest)}${isImpossible(latest) ? claimHtml : ''}`
    : '<p class="row-sub">Et ole vielä tallentanut nostoja. <a href="#kirjaa" class="font-semibold text-accent-dark underline">Lisää ensimmäinen nosto</a></p>';
}

/** Uusimman treenin arviot ja raskain nosto samoilla nimillä kuin Ennätykset-kortissa. */
function latestRows(session) {
  const whole = wholeMax(session);
  const row = (title, basis, value) => `
    <div class="row">
      <div class="row-main"><h2 class="font-semibold">${title}</h2><p class="row-sub">${basis}</p></div>
      <p class="record-value">${value} kg</p>
    </div>`;
  return row('Arvioitu maksimi', setLabel(bestSet(session.sets)), formatKg(sessionMax(session)))
    + (whole === null ? '' : row('Arvio koko treenistä', `${session.sets.length} sarjaa`, `<span class="row-sub font-normal">noin</span> ${Math.round(whole)}`))
    + row('Raskain nosto', repsLabel(heaviestSet(session.sets).reps), formatPlain(sessionWeight(session)));
}

/* ---------- Kuukauden kaverihaaste (challenge.js) ---------- */

/** Oma kehitys prosentteina annettuna kuukautena. Mahdottomia tuloksia ei lasketa. */
const ownGrowth = (month) => monthlyGrowth(
  state.sessions.filter((s) => !isImpossible(s)).map((s) => ({ date: s.date, max: sessionMax(s) })), month);

function renderChallenge() {
  const month = monthStart(toIsoDate());
  const previous = monthStart(month, -1);
  const monthName = (iso) => parseIsoDate(iso).toLocaleDateString('fi-FI', { month: 'long' });   // kaikki päättyvät -kuu
  const demo = social.friends.length === 0;
  const own = ownGrowth(month);

  const title = `${monthName(month)}n kaverihaaste`;
  $('#challenge-title').textContent = title[0].toLocaleUpperCase('fi') + title.slice(1);
  $('#challenge-info').textContent = `Eniten kehittynyt voittaa. Vertaamme arvioitua maksimia edellisten ${CHALLENGE.baseMonths} kuukauden parhaaseen, joten maksimeja ei tarvitse kokeilla. Haaste päättyy ${formatDate(addDays(monthStart(month, 1), -1))}.`;

  const winners = demo ? [] : challengeWinners([
    ...social.friends.map((f) => ({ name: f.nickname ?? HIDDEN_NAME, growth: f.growth_before })),
    { name: 'sinä', growth: ownGrowth(previous) },
  ]);
  $('#challenge-winner').hidden = winners.length === 0;
  if (winners.length > 0) {
    $('#challenge-winner').textContent = `🏆 Voitto ${monthName(previous)}ssa: ${winners.map((w) => w.name).join(' ja ')}, +${formatKg(winners[0].growth)} %`;
  }

  const rows = rankChallenge([
    ...(demo ? DEMO_FRIENDS : social.friends).map((f) => ({ name: friendName(f), growth: f.growth })),
    { name: 'Sinä', growth: own },
  ]).map((r) => ({ ...r, value: `${r.growth > 0 ? '+' : ''}${formatKg(r.growth)} %` }));
  const note = own === null ? 'Kirjaa tässä kuussa treeni, niin pääset mukaan.'
    : social.maxHidden ? 'Kaverit eivät näe sinua haasteessa, koska arvioitu maksimisi näkyy vain sinulle. Voit muuttaa sen profiilissa.'
    : !demo && rows.length === 1 ? 'Kaverit tulevat mukaan, kun he kirjaavat treenin tässä kuussa.' : '';
  $('#challenge-list').innerHTML = rows.map(hofRow).join('') + (note ? `<li class="row row-sub"><p>${note}</p></li>` : '');
}

/* ---------- Vertailut muihin ---------- */

function renderPopulation(max) {
  const age = ageThisYear();
  const known = state.sex !== null && state.bodyWeight !== null && age !== null;
  $('#population-card').hidden = !known;
  $('#progress-compare').hidden = max === null;
  $('#progress-compare-value').hidden = true;
  $('#progress-compare-link').textContent = known ? 'Lisää vertailuja' : 'Täydennä profiili';
  if (!known) {
    $('#progress-compare-text').textContent = 'Lisää profiiliin sukupuoli, syntymävuosi ja oma paino, niin näet, miten tuloksesi vertautuu muihin.';
    return;
  }

  const youth = age < 18;
  const supported = populationModel(state.sex, age) !== null;
  const people = youth ? { male: 'pojista', female: 'tytöistä' }[state.sex] : { male: 'miehistä', female: 'naisista' }[state.sex];
  const share = max === null ? null : populationShare({ sex: state.sex, age, ratio: max / state.bodyWeight });
  // Nuorelle ei näytetä matalaa sijoitusta, vaan kannustetaan seuraamaan omaa kehitystä.
  const encourage = youth && share !== null && share.mid < 50;
  $('#population-result').hidden = share === null || encourage;
  $('#population-note').hidden = !supported || youth;
  $('#population-youth-note').hidden = !youth || share === null || encourage;
  $('#population-summary').textContent = !supported
    ? `Suomalaisista ${youth ? '' : 'yli 64-vuotiaista '}${people} ei ole tässä iässä riittävästi mitattuja tuloksia, joten arviota ei voi laskea.`
    : share === null ? 'Tallenna ensimmäinen nostosi, niin näet arvion.'
    : encourage ? 'Hyvä alku! Voima kasvaa murrosiässä paljon, ja jokainen kehittyy omaan tahtiinsa. Oma kehityskäyräsi kertoo sinulle enemmän kuin vertailu muihin.'
    : `${youth ? 'Hienoa! ' : ''}Nostat ikään / sukupuoleen ja painoon nähden arviolta enemmän kuin:`;
  $('#progress-compare-text').textContent = $('#population-summary').textContent;
  if (share === null || encourage) return;

  // Alle 1 ja yli 99 prosentin tarkkuuteen arvio ei riitä. Nuorilla tarkkuus on 5 prosenttiyksikköä.
  const step = youth ? 5 : 1;
  const [min, top] = youth ? [5, 95] : [1, 99];
  const clamp = (n) => Math.min(top, Math.max(min, Math.round(n / step) * step));
  const [low, mid, high] = [share.low, share.mid, share.high].map(clamp);
  const value = mid === top ? `yli ${top} %` : mid === min ? `alle ${min} %` : `noin ${mid} %`;
  const valueHtml = `${value} <span class="text-xl font-bold">suomalaisista</span>`;
  $('#population-value').innerHTML = valueHtml;
  $('#progress-compare-value').innerHTML = valueHtml;
  $('#progress-compare-value').hidden = false;
  $('#population-range').textContent = low === high ? '' : `Oletuksista riippuen ${low}–${high} %`;
}

/** Vertailukorttien valinnat. Ne muistetaan tällä laitteella. */
const COMPARE_CHOICES = { lifters: ['gym', 'measured'], competitors: ['world', 'finland'] };
const compareKey = (name) => `penkista-nousee:vertailu-${name}`;
const compareChoice = Object.fromEntries(Object.entries(COMPARE_CHOICES).map(([name, choices]) => {
  let saved = null;
  try { saved = localStorage.getItem(compareKey(name)); } catch { /* tallennustila ei käytössä */ }
  return [name, choices.includes(saved) ? saved : choices[0]];
}));

function setCompareChoice(name, value) {
  compareChoice[name] = value;
  try { localStorage.setItem(compareKey(name), value); } catch { /* valinta kestää tämän käynnin */ }
  renderComparison();
}

const limitRow = (label, kg, max, badge) => `
    <li class="row">
      <span class="row-main">${label}</span>
      ${max !== null && max >= kg ? badge : ''}
      <span class="row-value">${formatKg(kg)} kg</span>
    </li>`;
// Prosenttirivi on pitkä, joten kapealla näytöllä merkkiin mahtuu vain ✓.
const percentileRows = (limits, max) => [...limits].reverse()
  .map(({ percentile, kg }) => limitRow(`Vahvempi kuin ${percentile}\u00a0%`, kg, max, '<span class="badge" role="img" aria-label="Ylitetty">✓</span>')).join('');

/** Sijoitus prosenttirajoihin sanoina. group on muotoa "vertailuryhmästä", below sanotaan alimman rajan alla. */
function percentileText(limits, max, group, below) {
  const passed = limits.filter((l) => max >= l.kg);
  const next = limits[passed.length];
  return [
    passed.length > 0 ? `Se on enemmän kuin noin ${passed.at(-1).percentile} prosentilla ${group}.` : below,
    next ? `Seuraavaan rajaan on ${formatKg(Math.ceil((next.kg - max) * 10) / 10)} kg.` : '',
  ].filter(Boolean).join(' ');
}

/** Vertailu muihin nostajiin: salikävijät tai tutkimuksessa mitatut nostajat. Valinta näkyy, kun kummastakin on lukuja. */
function renderLevels(max) {
  const age = ageThisYear();
  const known = state.sex !== null && state.bodyWeight !== null && age !== null;
  $('#levels-card').hidden = !known;
  if (!known) return;

  const gym = gymLimits(state.sex, age, state.bodyWeight);
  const levels = levelLimits();
  const choice = gym === null ? 'measured' : levels.length === 0 ? 'gym' : compareChoice.lifters;
  $('#levels-choice').hidden = gym === null || levels.length === 0;
  document.querySelector(`input[name="lifters"][value="${choice}"]`).checked = true;
  $('#levels-gym').hidden = choice !== 'gym';
  $('#levels-measured').hidden = choice !== 'measured' || levels.length === 0;

  const summary = $('#levels-summary');
  if (choice === 'gym') {
    summary.textContent = max === null ? 'Tallenna ensimmäinen nostosi, niin näet, mihin tuloksesi sijoittuu.'
      : `Arvioitu maksimisi on ${formatKg(max)} kg. ${percentileText(gym, max, 'samanpainoisista salikävijöistä', 'Se jää vielä alimman rajan alle.')}`;
    $('#levels-list').innerHTML = percentileRows(gym, max);
    return;
  }
  const passed = max === null ? [] : levels.filter((l) => max >= l.kg);
  summary.textContent = levels.length === 0
    ? 'Tähän vertailuun on mitattuja lukuja vain 16–64-vuotiaista.'
    : max === null ? 'Tallenna ensimmäinen nostosi, niin näet, mille tasolle tuloksesi yltää.'
    : passed.length === 0 ? `Arvioitu maksimisi on ${formatKg(max)} kg. Listan alin luku on ${formatKg(levels[0].kg)} kg.`
    : passed.at(-1).label === UNTRAINED.label ? `Arvioitu maksimisi ${formatKg(max)} kg ylittää treenaamattomien keskitason.`
    : `Arvioitu maksimisi ${formatKg(max)} kg yltää tasolle ${passed.at(-1).label}.`;
  $('#levels-list').innerHTML = [...levels].reverse().map(({ label, kg }) => limitRow(label, kg, max, '<span class="badge">Ylitetty ✓</span>')).join('');
  $('#levels-untrained-note').hidden = !levels.some((l) => l.label === UNTRAINED.label);
}

function renderComparison() {
  const age = ageThisYear();
  // Tänä vuonna 18 täyttävä voi olla vielä 17, joten huomautus näytetään hänellekin.
  document.querySelectorAll('.youth-note').forEach((note) => { note.hidden = age === null || age > 18; });

  const { best } = getRecord();
  const max = best ? sessionMax(best) : null;
  renderLevels(max);
  renderPopulation(max);
  renderCompetitors(max);
}

/** Vertailu kisanostajiin: kansainväliset tai suomalaiset. */
function renderCompetitors(max) {
  const age = ageThisYear();
  const finnish = compareChoice.competitors === 'finland';
  const world = normLimits();
  const known = state.sex !== null && state.bodyWeight !== null && age !== null;
  $('#compare-title').textContent = `Vertailu ${finnish ? 'suomalaisiin' : 'kansainvälisiin'} kisanostajiin`;
  $('#compare-choice').hidden = world === null;
  document.querySelector(`input[name="competitors"][value="${compareChoice.competitors}"]`).checked = true;

  const norm = !finnish || !known ? world : finnishLimits(state.sex, age, state.bodyWeight);
  const summary = $('#compare-summary');
  $('#compare-details').hidden = norm === null;
  if (norm === null) {
    summary.textContent = !known
      ? 'Täytä yllä sukupuoli, syntymävuosi ja oma paino, niin näet, miten tuloksesi vertautuu kisanostajiin.'
      : age < NORMS[0].minAge ? 'Alle 12-vuotiaille ei ole vertailulukuja.'
      : 'Suomalaisista yli 79-vuotiaista kisanostajista on liian vähän tuloksia vertailuun.';
    return;
  }

  summary.textContent = max === null ? 'Tallenna ensimmäinen nostosi, niin näet, mihin tuloksesi sijoittuu.'
    : `Arvioitu maksimisi on ${formatRatio(max / state.bodyWeight)} × oma painosi. ${percentileText(norm.limits, max, 'vertailuryhmästä',
      'Se jää vielä vertailun alimman rajan alle. Se on tavallista, koska mukana on vain kilpailijoita.')}`;
  $('#compare-group').textContent = finnish
    ? `Vertailuryhmä: ${(age < 18 ? YOUTH_LABELS : SEX_LABELS)[state.sex]}, ${norm.label}, ${norm.lifters}\u00a0nostajaa`
    : `Vertailuryhmä: ${norm.label}`;
  $('#compare-limits').innerHTML = percentileRows(norm.limits, max);
  $('#compare-world').hidden = finnish;
  $('#compare-finland').hidden = !finnish;
}

/* ---------- Profiili ---------- */

let profileFormEdited = false;   // keskeneräistä lomaketta ei korvata toiselta laitteelta tulleilla tiedoilla

function renderProfileForm() {
  profileFormEdited = false;
  $('#name').value = state.name;
  $('#goal').value = formatPlain(state.goal);
  $('#sex').value = state.sex ?? '';
  $('#birth-year').value = state.birthYear ?? '';
  $('#body-weight').value = state.bodyWeight === null ? '' : formatPlain(state.bodyWeight);
}

/** Ansaitut merkit pieninä, uusin ensin. Kaikki näkyvät: rivi jatkuu tarvittaessa seuraavalle. Napautus avaa Hall of Famen, jossa merkeillä on selitykset. */
function statsBadges(badges) {
  const earned = latestBadges(badges, badges.length);
  const link = earned.length === 0 ? '' : `
    <a href="#hall-of-fame" class="row-badges" aria-label="Ansaitut merkit: ${earned.map(badgeLabel).join(', ')}. Avaa Hall of Fame">
      ${earned.map((b) => `<span class="tile-badge" title="${badgeLabel(b)}">${b.emoji}${badgeTimes(b.count)}</span>`).join('')}
    </a>`;
  return `<div class="row stats-badges"><dt class="row-main text-muted">Merkit</dt><dd class="font-bold">${earned.length}/${badges.length}</dd>${link && `<dd class="row-awards">${link}</dd>`}</div>`;
}

/** Yhteenveto. Kutsutaan merkkien mukana (renderBadges), jotta myös huollon ja aerobisen merkitseminen päivittää sen. */
function renderStats(badges) {
  const { best } = getRecord();
  const max = best ? sessionMax(best) : 0;
  const heavy = getRecord(sessionWeight).best;
  const current = currentMax(trendSets(), toIsoDate()).value;
  const level = levelFor(max);
  const stats = [
    ['Paras arvioitu maksimi', best ? `${formatKg(max)} kg` : '–'],
    ['Raskain nosto', heavy ? `${formatPlain(sessionWeight(heavy))} kg` : '–'],
    ['Arvioitu maksimi nyt', current === null ? '–' : `${formatKg(current)} kg`],
    ['Nostettu tässä kuussa', `${formatPlain(Math.round(liftedTotal(`${toIsoDate().slice(0, 7)}-01`)))} kg`],
    ['Nostettu yhteensä', `${formatPlain(Math.round(liftedTotal()))} kg`],
    ['Treenejä', state.sessions.length],
    ['Välipäivän huoltoja', careDays().length],
    ['Aerobisia', cardioDays().length],
    ['Taso', `${level} (seuraava: ${40 + level * 20} kg)`],
  ];
  $('#stats').innerHTML = stats.map(([label, value]) =>
    `<div class="row"><dt class="row-main text-muted">${label}</dt><dd class="font-bold">${value}</dd></div>`).join('') + statsBadges(badges);
  $('#share-summary').hidden = getSharedRecord().best === null;   // jaettava yhteenveto (summary.js)
}

/** Treeneistä ja omista tiedoista riippuvat osat. Kesken oleviin lomakkeisiin ei kosketa. */
function renderResults() {
  renderHeader();
  renderReminder();
  renderStreak();
  renderBadges();
  renderNextDay();
  window.renderSuggestion?.();   // guide.js latautuu tämän jälkeen
  renderHero();
  renderPeriods();
  renderRecent();
  renderHistory();
  renderChart();
  renderFrequency();
  renderHallOfFame();
  renderChallenge();
  renderComparison();
  window.renderBeginner?.();   // ensimmäinen treeni ja yksinkertainen näkymä (beginner.js)
  window.renderYear?.();   // vuoden kooste vuodenvaihteessa (year.js)
}

function renderAll() {
  renderResults();
  renderInputs();
  renderForm();
  renderProfileForm();
  resetDate();
  window.syncAccount?.();   // treenit tilille ja omat maksimit kavereille (social.js)
}

/* ---------- Ilmoitukset ---------- */

let toastTimer = 0;
let toastAction = null;

/** Ilmoituksessa voi olla yksi painike: undo kumoaa, share avaa ennätyskortin. */
function showToast(text, { gold = false, undo = null, share = null } = {}) {
  const toast = $('#toast');
  $('#toast-text').textContent = text;
  $('#toast-undo').hidden = undo === null && share === null;
  $('#toast-undo').textContent = share === null ? 'Kumoa' : 'Jaa';
  toastAction = undo ?? share;
  toast.classList.toggle('gold', gold);
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), toastAction ? 7000 : 3500);
}

/* ---------- Välilehdet ---------- */

let openComparisons = false;   // Kehityksen "Lisää vertailuja" avaa Profiilin vertailujen kohdalta

function showView({ scroll = true } = {}) {
  const hash = location.hash.slice(1);
  const current = VIEWS.includes(hash) ? hash : 'treenit';
  document.body.dataset.page = current;   // kirjausnäkymässä ei ole ylä- eikä alapalkkia (style.css)
  document.querySelectorAll('.view').forEach((view) => { view.hidden = view.dataset.view !== current; });
  document.querySelectorAll('.bottom-nav a').forEach((link) => {
    if (link.hash === `#${current}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (current === 'hall-of-fame') renderBadges();   // uusi merkki on nyt katsottu
  if (scroll) window.scrollTo(0, 0);
  if (openComparisons && current === 'profiili' && !$('#population-card').hidden) $('#population-card').scrollIntoView();
  openComparisons = false;
}

/* ---------- Toiminnot ---------- */

function setInput(key, value) {
  if (Number.isFinite(value)) input[key] = snap(value, LIMITS[key]);
  renderInputs();   // virheellinen syöte palautuu edelliseen arvoon
}

/** Napautus muuttaa arvoa kerran. Pohjassa pidetty painike toistaa, jotta isokin muutos on nopea. */
function holdToRepeat(button, action) {
  let timer = 0;
  let repeated = false;
  const stop = () => clearTimeout(timer);
  const repeat = () => { repeated = true; action(); timer = setTimeout(repeat, 110); };
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    stop();
    repeated = false;
    timer = setTimeout(repeat, 450);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, stop);
  button.addEventListener('contextmenu', (e) => e.preventDefault());   // pitkä painallus ei avaa valikkoa
  button.addEventListener('click', () => {
    if (!repeated) action();   // toiston jälkeinen click ei lisää enää yhtä askelta
    repeated = false;
  });
}

/** Kysyy vahvistuksen ikkunassa. Palauttaa true, kun käyttäjä hyväksyy. Tavallisessa kysymyksessä danger on false. */
function confirmDialog(title, text, action, cancel = 'Peruuta', danger = true) {
  const dialog = $('#confirm-dialog');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-ok').textContent = action;
  $('#confirm-cancel').textContent = cancel;
  $('#confirm-ok').className = danger ? 'btn-danger' : 'btn-primary';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

/** Kysyy epätavallisen kovasta tuloksesta, onko se oikein (unusual.js). Muokattavaa treeniä ei verrata itseensä. */
async function acceptsResult(sets, editedId = null) {
  const set = bestSet(sets);
  const max = oneRepMax(set);
  const others = state.sessions.filter((s) => s.id !== editedId && !isImpossible(s)).map(sessionMax);
  const previous = others.length === 0 ? null : Math.max(...others);
  const impossible = isImpossible({ sets });
  const reason = impossible ? 'impossible' : unusualResult({ max, previous, sex: state.sex, age: ageThisYear(), topKg: normLimits()?.limits.at(-1).kg ?? null });
  if (reason === null) return true;
  return confirmDialog('Onko tämä varmasti oikein?', `${setLabel(set)}, arvioitu maksimi ${formatKg(max)} kg. ${
    reason === 'jump' ? `Se on ${formatKg(max - previous)} kg enemmän kuin aiempi ennätyksesi.`
      : impossible ? 'Näin kovaa nostoa ei näytetä muille.' : 'Se on epätavallisen kova tulos.'}`,
  'Kyllä', 'Korjaan');
}

/** Alkoiko treeni ennen klo 10. Kysytään vain, jos sitä ei voi päätellä tallennushetkestä eikä saman päivän aiemmasta treenistä. */
async function startedInMorning(date, now) {
  const known = morningStart(date, now) ?? state.sessions.find((s) => s.date === date && s.morning !== null)?.morning;
  return known ?? confirmDialog('Aloititko ennen klo\u00a010?', 'Aamulla aloitetusta treenistä saa Aamuvirkku-merkin 🐦', 'Kyllä', 'En', false);
}

async function saveLift(event) {
  event.preventDefault();
  // Enter kentässä ei laukaise change-tapahtumaa kaikissa selaimissa, joten luetaan arvot tässä.
  // Molemmat luetaan ennen setInput-kutsuja, koska setInput piirtää kentät uudelleen.
  const weight = parseNumber($('#weight').value);
  const reps = parseNumber($('#reps').value);
  setInput('weight', weight);
  setInput('reps', reps);

  const all = state.mode === 'all';
  if (all && state.draft.length === 0) return;
  const date = $('#date').value;
  if (!isIsoDate(date) || date > toIsoDate()) {
    showToast('Valitse treenin päivä. Se ei voi olla tulevaisuudessa.');
    $('#date').focus();
    return;
  }

  await addWorkout({
    date, mode: all ? 'all' : 'best', sets: all ? state.draft : [{ ...input }], feeling, note: cleanNote($('#note').value), other: $('#other').checked,
    draft: all ? [] : state.draft,
  }, () => {
    dateTouched = false;
    setFeeling(null);
    $('#note').value = '';
    $('#other').checked = false;
    $('#extras').open = false;
  });
}

/** Tarkistaa ja tallentaa uuden treenin, kertoo tuloksesta ja avaa Treenit-välilehden. Palauttaa false, jos treeniä ei tallennettu.
    onSaved tyhjentää lomakkeen ennen kuin sivu piirretään uudelleen. */
async function addWorkout({ id = newId(), date, mode, sets, feeling: felt, note, other, draft = state.draft }, onSaved) {
  const now = Date.now();
  if (!await acceptsResult(sets)) return false;
  const morning = isImpossible({ sets }) ? null : await startedInMorning(date, now);   // kova väite ei tuo merkkejä

  const session = { id, date, createdAt: now, mode, sets, feeling: felt, note, other, bodyWeight: state.bodyWeight, morning };
  const oldBadges = getBadges();
  const previous = state;
  state = { ...addSessions(state, [session]), draft };
  if (!saveState()) { state = previous; return false; }

  onSaved();
  renderAll();
  const max = sessionMax(session);
  // Uusi paino ja uusi arvioitu maksimi ilmoitetaan. Pelkkä toistoennätys näkyy Ennätykset-kortissa.
  const isRecordBy = (metric) => {
    const record = getRecord(metric);
    return record.isNew && record.best.id === session.id;
  };
  const records = [];
  if (isRecordBy(sessionWeight)) records.push(`Nosto ${formatPlain(sessionWeight(session))} kg`);
  if (isRecordBy(sessionMax)) records.push(`${records.length ? 'arvio' : 'Arvio'} ${formatKg(max)} kg`);
  const impossible = isImpossible(session);
  const isRecord = records.length > 0 && !impossible;
  const days = trainingDays();
  const restNote = date >= addDays(toIsoDate(), -1) && trainingStreak(days) >= REST_STREAK_DAYS ? '. Muista myös levätä!' : '';
  showToast(impossible ? 'Tallennettu. Kova väite 🤔 Tulosta ei näytetä muille.' : isRecord ? `Uusi Ennätys! 🔥 ${records.join(', ')}` : `Tallennettu. Arvio ${formatKg(max)} kg${restNote}`, { gold: isRecord, share: isRecord ? () => window.openRecordCard?.() : null });
  window.offerNotify?.();   // notify.js
  location.replace('#treenit');   // Takaisin-painike ei palaa tyhjään lomakkeeseen
  celebrate(newBadges(oldBadges, getBadges()), isRecord ? records : []);
  return true;
}

/** Juhla uusista merkeistä. Pelkästä ennätyksestä kertoo ilmoitus. */
function celebrate(badges, records) {
  if (badges.length === 0 || window.isSimpleView?.()) return;   // yksinkertaisessa näkymässä merkit tulevat esiin myöhemmin (beginner.js)
  $('#celebrate-title').textContent = badges.length === 1 ? 'Uusi merkki!' : `${badges.length} uutta merkkiä!`;
  $('#celebrate-badges').innerHTML = badges.map((badge) => badgeItem(badge)).join('');
  $('#celebrate-record').hidden = records.length === 0;
  $('#celebrate-record').textContent = `Uusi Ennätys! 🔥 ${records.join(', ')}`;
  $('#celebrate-share').hidden = records.length === 0 || !window.openRecordCard;   // jaettava ennätyskortti (card.js)
  const birthday = badges.some((b) => b.kind === 'birthday') ? window.getBirthdaySummary?.() ?? null : null;   // birthday.js
  $('#celebrate-birthday').hidden = $('#celebrate-birthday-share').hidden = birthday === null;
  if (birthday !== null) $('#celebrate-birthday').textContent = birthdayTexts(birthday).sentence;
  $('#confetti').innerHTML = Array.from({ length: 36 }, (_, i) =>
    `<i style="--x: ${Math.round(Math.random() * 100)}%; --drift: ${Math.round(Math.random() * 80 - 40)}px; --spin: ${Math.round(Math.random() * 720 - 360)}deg; --delay: ${(Math.random() * .7).toFixed(2)}s; --color: var(--confetti-${i % 4 + 1})"></i>`).join('');
  $('#celebrate-dialog').showModal();
  $('#celebrate-dialog').focus();
}

function removeSession(id) {
  const removed = state.sessions.find((s) => s.id === id);
  if (!removed) return;
  const { owner } = state;
  state = removeSessions(state, [id]);
  saveState();
  renderAll();
  showToast('Treeni poistettu.', {
    undo: () => {
      if (state.owner !== owner) return;   // käyttäjä on ehtinyt vaihtua
      state = addSessions(state, [removed]);
      saveState();
      renderAll();
      showToast('Treeni palautettu.');
    },
  });
}

/* ---------- Tallennetun treenin muokkaus ---------- */

let editing = null;   // avoinna olevan ikkunan treeni: { id, sets, feeling, before }

function openEdit(id) {
  const session = state.sessions.find((s) => s.id === id);
  if (!session) return;
  editing = { id, sets: session.sets.map((set) => ({ ...set })), feeling: session.feeling };
  $('#edit-date').max = toIsoDate();
  $('#edit-date').value = session.date;
  $('#edit-note').value = session.note;
  $('#edit-other').checked = session.other;
  const record = getRecordHistory().get(id);
  $('#edit-record').hidden = !record;
  $('#edit-record').textContent = record ? `${recordLabel(record)} 🔥` : '';
  const badges = sessionBadges(getBadges()).get(id) ?? [];
  $('#edit-badges').hidden = badges.length === 0;
  $('#edit-badge-list').innerHTML = badges.map((b) => `<li><span class="tile-badge" aria-hidden="true">${b.emoji}</span>${badgeLabel(b)}</li>`).join('');
  markFeeling('#edit-feelings', session.feeling);
  $('#edit-error').hidden = true;
  renderEditSets();
  editing.before = editSnapshot();
  $('#edit-dialog').showModal();
  $('#edit-dialog').focus();   // muuten kohdistus menisi päivään ja avaisi puhelimessa valitsimen
  $('#edit-dialog').scrollTop = 0;
}

function renderEditSets() {
  const { sets } = editing;
  $('#edit-sets').innerHTML = sets.map(({ weight, reps }, i) => `
    <li class="edit-set">
      <span class="row-sub">${i + 1}.</span>
      <input type="text" inputmode="decimal" autocomplete="off" class="text-input" data-edit="weight" data-index="${i}" value="${formatPlain(weight)}" aria-label="Sarja ${i + 1}, paino kiloina">
      <span class="row-sub">kg ×</span>
      <input type="text" inputmode="numeric" autocomplete="off" class="text-input" data-edit="reps" data-index="${i}" value="${reps}" aria-label="Sarja ${i + 1}, toistot">
      <button type="button" class="icon-btn" data-remove-edit-set="${i}" aria-label="Poista sarja ${i + 1}"${sets.length === 1 ? ' hidden' : ''}><i data-lucide="x"></i></button>
    </li>`).join('');
  drawIcons($('#edit-sets'));
  renderEditSummary();
}

function renderEditSummary() {
  $('#edit-summary').textContent = `Arvio ${formatKg(sessionMax(editing))} kg, yhteensä ${formatPlain(totalWeight(editing.sets))} kg`;
}

/** Lukee muutetun kentän. Virheellinen syöte palautuu edelliseen arvoon kuten uuden noston lomakkeella. */
function readEditField(field) {
  const set = editing.sets[Number(field.dataset.index)];
  const key = field.dataset.edit;
  // Koskematonta arvoa ei pyöristetä: varmuuskopiosta voi tulla muitakin kuin 2,5 kg:n välein olevia painoja.
  if (field.value !== formatPlain(set[key])) {
    const value = parseNumber(field.value);
    if (Number.isFinite(value)) set[key] = snap(value, LIMITS[key]);
  }
  field.value = formatPlain(set[key]);
  renderEditSummary();
}

/** Ikkunan sisältö tekstinä. Lukee myös kentän, jossa kohdistus on vielä. */
function editSnapshot() {
  $('#edit-sets').querySelectorAll('[data-edit]').forEach(readEditField);
  return JSON.stringify([editing.sets, editing.feeling, $('#edit-date').value, cleanNote($('#edit-note').value), $('#edit-other').checked]);
}

/** Rasti ja Esc: sulkee heti, jos mitään ei ole muutettu. Muuten kysyy, ettei muutos katoa vahingossa. */
async function closeEdit() {
  if (editSnapshot() !== editing.before
    && !await confirmDialog('Hylätäänkö muutokset?', 'Muutoksia ei ole tallennettu.', 'Hylkää', 'Jatka muokkausta')) return;
  $('#edit-dialog').close();
}

async function saveEdit(event) {
  event.preventDefault();
  $('#edit-sets').querySelectorAll('[data-edit]').forEach(readEditField);   // myös kenttä, jossa kohdistus on vielä
  const date = $('#edit-date').value;
  if (!isIsoDate(date) || date > toIsoDate()) {
    $('#edit-error').hidden = false;
    $('#edit-date').focus();
    return;
  }
  const { id, sets } = editing;
  const changed = JSON.stringify(sets) !== JSON.stringify(state.sessions.find((s) => s.id === id)?.sets);
  if (changed && !await acceptsResult(sets, id)) return;
  const original = state.sessions.find((s) => s.id === id);
  const edited = original && {
    ...original, date, sets, mode: sets.length > 1 ? 'all' : original.mode, feeling: editing.feeling, note: cleanNote($('#edit-note').value),
    other: $('#edit-other').checked,
    morning: date === original.date ? original.morning : null,   // toiselle päivälle siirretty ei ole enää aamutreeni
  };
  $('#edit-dialog').close();
  if (!original) {
    showToast('Treeni on ehtinyt muuttua tai poistua muualla, joten muutosta ei tallennettu.');
    return;
  }
  if (JSON.stringify(edited) === JSON.stringify(original)) return;

  const previous = state;
  const { owner } = state;
  state = replaceSession(state, id, edited);
  const savedId = state.sessions[state.sessions.length - 1].id;
  if (!saveState()) { state = previous; return; }
  renderAll();
  showToast(`Treeni päivitetty. Arvio ${formatKg(sessionMax(edited))} kg`, {
    undo: () => {
      if (state.owner !== owner || !state.sessions.some((s) => s.id === savedId)) return;
      state = replaceSession(state, savedId, original);
      saveState();
      renderAll();
      showToast('Muutos kumottu.');
    },
  });
}

function bindEditEvents() {
  $('#edit-form').addEventListener('submit', saveEdit);
  // Näppäimistön Valmis- tai Siirry-painike sulkee näppäimistön eikä tallenna keskeneräistä muokkausta.
  $('#edit-form').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('.text-input')) return;
    e.preventDefault();
    e.target.blur();
  });
  $('#edit-cancel').addEventListener('click', () => $('#edit-dialog').close());
  $('#edit-close').addEventListener('click', closeEdit);
  $('#edit-dialog').addEventListener('cancel', (e) => { e.preventDefault(); closeEdit(); });
  $('#edit-date').addEventListener('change', () => { $('#edit-error').hidden = true; });
  $('#edit-sets').addEventListener('change', (e) => { if (e.target.dataset.edit) readEditField(e.target); });
  $('#edit-sets').addEventListener('focusin', (e) => { if (e.target.dataset.edit) e.target.select(); });
  $('#edit-sets').addEventListener('click', (e) => {
    const button = e.target.closest('[data-remove-edit-set]');
    if (!button) return;
    editing.sets.splice(Number(button.dataset.removeEditSet), 1);
    renderEditSets();
  });
  $('#edit-add-set').addEventListener('click', () => {
    editing.sets.push({ ...editing.sets[editing.sets.length - 1] });   // useimmiten sama paino kuin edellisessä
    renderEditSets();
  });
  $('#edit-feelings').addEventListener('click', (e) => {
    const button = e.target.closest('[data-feeling]');
    if (!button) return;
    editing.feeling = button.dataset.feeling === editing.feeling ? null : button.dataset.feeling;
    markFeeling('#edit-feelings', editing.feeling);
  });
}

function exportData() {
  // Synkronoinnin tiedot koskevat vain tätä laitetta ja tiliä, joten ne jäävät pois.
  const { owner, seq, deleted, unsent, unsentProfile, skipDevice, ...own } = state;
  const data = JSON.stringify({ app: 'penkista-nousee', version: 1, ...own }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `penkista-nousee-${toIsoDate()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lisää varmuuskopion treenit nykyisten joukkoon. Samaa treeniä ei lisätä kahdesti. */
async function importData(file) {
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    raw = null;
  }
  if (raw === null || raw.app !== 'penkista-nousee') {
    showToast('Tiedosto ei ole Penkistä Nousee -varmuuskopio.');
    return;
  }
  const incoming = normalizeState(raw);
  const isEmpty = state.sessions.length === 0;
  const previous = state;
  state = setProfileFields(addMarks(addSessions(state, incoming.sessions), incoming), {
    name: state.name || incoming.name,
    goal: isEmpty ? incoming.goal : state.goal,
    sex: state.sex ?? incoming.sex,
    birthYear: state.birthYear ?? incoming.birthYear,
    bodyWeight: state.bodyWeight ?? incoming.bodyWeight,
  }, Date.now());
  const added = state.sessions.length - previous.sessions.length;
  if (!saveState()) { state = previous; return; }
  renderAll();
  showToast(added === 0 ? 'Varmuuskopion treenit ovat jo tallessa.'
    : `Palautettu ${added} ${added === 1 ? 'treeni' : 'treeniä'}.`);
}

/* ---------- Tapahtumat ---------- */

function bindEvents() {
  window.addEventListener('hashchange', () => showView());
  $('#progress-compare-open').addEventListener('click', () => { openComparisons = true; });
  window.addEventListener('themechange', renderChart);   // theme.js: kaavion värit eivät vaihdu tyyleistä

  for (const key of ['weight', 'reps']) {
    $(`#${key}`).addEventListener('change', (e) => setInput(key, parseNumber(e.target.value)));
    $(`#${key}`).addEventListener('focus', (e) => e.target.select());
    document.querySelectorAll(`[data-stepper="${key}"] [data-step]`).forEach((button) => {
      holdToRepeat(button, () => setInput(key, input[key] + Number(button.dataset.step) * LIMITS[key].step));
    });
  }

  $('#lift-form').addEventListener('submit', saveLift);
  $('#date').addEventListener('change', () => { dateTouched = $('#date').value !== toIsoDate(); });
  document.querySelectorAll('input[name="mode"]').forEach((radio) => {
    radio.addEventListener('change', () => { state.mode = radio.value; saveState(); renderForm(); });
  });
  $('#add-set').addEventListener('click', () => {
    state.draft = [...state.draft, { ...input }];
    saveState();
    renderForm();
  });
  $('#feelings').addEventListener('click', (e) => {
    const button = e.target.closest('[data-feeling]');
    // Uusi napautus samaan poistaa valinnan.
    if (button) setFeeling(button.dataset.feeling === feeling ? null : button.dataset.feeling);
  });
  // Näppäimistön Valmis-painike sulkee näppäimistön eikä tallenna treeniä vahingossa.
  $('#note').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.target.blur();
  });
  $('#draft-sets').addEventListener('click', (e) => {
    const button = e.target.closest('[data-remove-set]');
    if (!button) return;
    state.draft = state.draft.filter((_, i) => i !== Number(button.dataset.removeSet));
    saveState();
    renderForm();
  });

  $('#history').addEventListener('click', (e) => {
    const button = e.target.closest('[data-remove-session], [data-edit-session]');
    if (!button) return;
    if (button.dataset.editSession !== undefined) openEdit(button.dataset.editSession);
    else removeSession(button.dataset.removeSession);
  });
  bindEditEvents();
  $('#history-more').addEventListener('click', () => { showAllHistory = !showAllHistory; renderHistory(); });

  $('#profile-form').addEventListener('input', () => { profileFormEdited = true; });
  $('#profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const goal = parseNumber($('#goal').value);
    if (!isValidGoal(goal)) {
      showToast('Anna tavoite väliltä 20–500 kg.');
      $('#goal').focus();
      return;
    }
    // Vertailutiedot ovat vapaaehtoisia: tyhjä kenttä poistaa tiedon.
    const readOptional = (selector) => ($(selector).value.trim() === '' ? null : parseNumber($(selector).value));
    const birthYear = readOptional('#birth-year');
    const bodyWeight = readOptional('#body-weight');
    if (birthYear !== null && !isValidBirthYear(birthYear)) {
      showToast('Tarkista syntymävuosi. Anna se neljällä numerolla.');
      $('#birth-year').focus();
      return;
    }
    if (bodyWeight !== null && !isValidBodyWeight(bodyWeight)) {
      showToast('Anna oma paino väliltä 20–300 kg.');
      $('#body-weight').focus();
      return;
    }
    state = setProfileFields(state, {
      name: $('#name').value.trim(), goal, sex: $('#sex').value || null, birthYear, bodyWeight,
    }, Date.now());
    if (saveState()) showToast('Profiili tallennettu.');
    renderAll();
  });

  $('#export').addEventListener('click', exportData);
  $('#import').addEventListener('click', () => $('#import-file').click());
  for (const name of Object.keys(COMPARE_CHOICES)) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((radio) => {
      radio.addEventListener('change', () => setCompareChoice(name, radio.value));
    });
  }
  for (const radio of document.querySelectorAll('input[name="hof-order"]')) radio.addEventListener('change', () => setHofOrder(radio.value));
  $('#import-file').addEventListener('change', async (e) => {
    const [file] = e.target.files;
    if (file) await importData(file);
    e.target.value = '';   // saman tiedoston voi valita uudelleen
  });

  $('#wipe').addEventListener('click', () => {
    $('#wipe-text').textContent = state.owner === null ? 'Poistoa ei voi perua, ellei sinulla ole varmuuskopiota.'
      : 'Treenit poistuvat tililtäsi ja kaikilta laitteilta, joilla olet kirjautuneena. Poistoa ei voi perua, ellei sinulla ole varmuuskopiota.';
    $('#wipe-dialog').returnValue = ''; $('#wipe-dialog').showModal();
  });
  $('#wipe-dialog').addEventListener('close', (e) => {
    if (e.target.returnValue !== 'wipe') return;
    // Poistetaan myös kumoamisvaihtoehto, ettei yksi treeni palaa vahingossa.
    state = { ...removeMarks(removeSessions(state, state.sessions.map((s) => s.id))), draft: [] };
    saveState();
    renderAll();
    showToast('Kaikki treenit poistettu.');
  });

  $('#celebrate-share').addEventListener('click', () => {
    $('#celebrate-dialog').close();
    window.openRecordCard?.();
  });

  $('#celebrate-birthday-share').addEventListener('click', () => {
    $('#celebrate-dialog').close();
    window.openBirthdayCard?.();
  });

  $('#toast-undo').addEventListener('click', () => { if (toastAction) toastAction(); });

  // Toisessa välilehdessä tehdyt muutokset näkyviin.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY || e.key === null) { state = loadState(); renderAll(); }
  });
  // Jos sovellus on ollut auki yön yli, vaihdetaan päivä tähän päivään ja päivitetään päivästä riippuvat tiedot.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const dayChanged = $('#date').max !== toIsoDate();
    resetDate();
    renderReminder();
    renderNextDay();
    window.renderSuggestion?.();
    window.renderBeginner?.();
    renderStreak();
    renderFrequency();
    if (dayChanged) { renderHero(); renderChart(); }
  });
}

/* ---------- Käynnistys ---------- */

// Aloitetaan viimeisimmän treenin parhaasta sarjasta, jolloin säädettävää on vähän.
const lastSession = sortedSessions().pop();
if (lastSession) Object.assign(input, bestSet(lastSession.sets));

renderFeelings();
bindEvents();
renderAll();
drawIcons();
showView({ scroll: false });
watchBadgeTile();
// Kaavio ei piirry itsestään uudelleen, kun lipun fontti on latautunut.
document.fonts.load('15px "Suomen lippu"', '🇫🇮').then((loaded) => { if (loaded.length > 0) renderChart(); }).catch(() => {});
