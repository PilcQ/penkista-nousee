'use strict';

/* Penkistä Nousee, vaihe 1.
   Tiedot ovat selaimen localStoragessa, palvelinta ei ole.

   Tietomalli:
     session = { id, date: 'VVVV-KK-PP', createdAt: ms, mode: 'best' | 'all', sets: [{ weight, reps }] } */

/* ---------- Asetukset ---------- */

const STORAGE_KEY = 'penkista-nousee:v1';
const FREQUENCY_DAYS = 28;   // treenitiheyden keskiarvo lasketaan näiltä päiviltä
const FREQUENCY_WEEKS = 8;   // pylväinä näytettävät kalenteriviikot
const BREAK_DAYS = 8;        // yli viikko edellisestä treenistä: kevyt muistutus
const LONG_BREAK_DAYS = 21;  // voima alkaa heiketä noin 3 viikon jälkeen (https://pubmed.ncbi.nlm.nih.gov/23529287/)
// Kolme treenipäivää peräkkäin: lepomuistutus. Penkin voima palautuu tutkimuksissa 1–2 päivässä ja
// lihasarkuus 2–3 päivässä (https://pubmed.ncbi.nlm.nih.gov/20625191/, https://pubmed.ncbi.nlm.nih.gov/30779596/).
const REST_STREAK_DAYS = 3;
const MAX_WEEKLY_DAYS = 3;   // seuraavaa penkkipäivää ehdotettaessa tavoitellaan 2–3 treeniä viikossa
const LIMITS = {
  weight: { min: 20, max: 250, step: 2.5 },
  reps: { min: 1, max: 20, step: 1 },
};
const HISTORY_PREVIEW = 5;
const VIEWS = ['treenit', 'hall-of-fame', 'kaverit', 'profiili'];

// Esimerkkidata, joka havainnollistaa vaiheen 2 kaverivahvistusta.
const DEMO_HOF = [
  { name: 'Antti', handle: '@antti', kg: 142.5, by: '@sanna' },
  { name: 'Mikko', handle: '@mikko', kg: 127.5, by: '@antti' },
  { name: 'Sanna', handle: '@sanna', kg: 82.5, by: '@mikko' },
];
const DEMO_REQUEST = { name: 'Ville', handle: '@ville', weight: 105, reps: 5 };

/* ---------- Apufunktiot ---------- */

const $ = (selector) => document.querySelector(selector);

const kgFormat = new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const plainFormat = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 1 });
const formatKg = (n) => kgFormat.format(n);        // 118,5 / 120,0
const formatPlain = (n) => plainFormat.format(n);  // 102,5 / 100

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
  sessions: [],
  draft: [],              // keskeneräisen treenin sarjat
  mode: 'best',
  demoConfirmed: false,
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

/** Rakentaa ehjän tilan mistä tahansa JSON-datasta ja ohittaa vialliset rivit. */
function normalizeState(raw) {
  const state = defaultState();
  if (raw === null || typeof raw !== 'object') return state;
  if (typeof raw.name === 'string') state.name = raw.name.trim().slice(0, 30);
  if (isValidGoal(raw.goal)) state.goal = raw.goal;
  if (Array.isArray(raw.sessions)) {
    state.sessions = raw.sessions.filter(isValidSession).map((s) => ({
      id: s.id,
      date: s.date,
      createdAt: Number.isFinite(s.createdAt) ? s.createdAt : 0,
      mode: s.mode === 'all' ? 'all' : 'best',
      sets: s.sets.map(({ weight, reps }) => ({ weight, reps })),
    }));
  }
  if (Array.isArray(raw.draft)) state.draft = raw.draft.filter(isValidSet);
  if (raw.mode === 'all') state.mode = 'all';
  state.demoConfirmed = raw.demoConfirmed === true;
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

/* ---------- Tila ja siitä johdetut tiedot ---------- */

let state = loadState();
let showAllHistory = false;
let dateTouched = false;    // true, kun käyttäjä on itse valinnut päivän
const input = { weight: 60, reps: 5 };

/** Treenit vanhimmasta uusimpaan. */
const sortedSessions = () =>
  [...state.sessions].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

/** Päivät, joina on treenattu, vanhimmasta uusimpaan. Saman päivän treenit ovat yksi käynti. */
const trainingDays = () =>
  [...new Set(state.sessions.map((s) => s.date))].filter((date) => date <= toIsoDate()).sort();

/** Montako päivää peräkkäin on treenattu viimeisimpään treenipäivään asti. */
function trainingStreak(days) {
  let streak = 1;
  while (streak < days.length && daysBetween(days[days.length - 1 - streak], days[days.length - 1]) === streak) streak += 1;
  return streak;
}

/** Ehdotus seuraavaksi penkkipäiväksi: yksi lepopäivä väliin, tai kaksi, jos 7 päivään tulisi muuten yli 3 treeniä. */
function nextTrainingDay(days, today = toIsoDate()) {
  const last = days[days.length - 1];
  const earliest = addDays(last, 2);
  const recent = days.filter((date) => daysBetween(date, earliest) < 7).length;
  const restDays = recent >= MAX_WEEKLY_DAYS ? 2 : 1;
  const date = addDays(last, restDays + 1);
  return { date: date > today ? date : today, restDays };
}

/** Käynnit viikossa viimeisten 28 päivän ajalta. Alussa jaetaan vain kuluneilla viikoilla. */
function trainingFrequency(days, today = toIsoDate()) {
  const recent = days.filter((date) => daysBetween(date, today) < FREQUENCY_DAYS).length;
  const weeksSinceStart = Math.ceil((daysBetween(days[0], today) + 1) / 7);
  return recent / Math.min(FREQUENCY_DAYS / 7, weeksSinceStart);
}

/** Ennätystreeni valitulla mittarilla (sessionMax tai sessionWeight) ja tieto siitä, onko uusin treeni ennätys. */
function getRecord(metric = sessionMax) {
  const sessions = sortedSessions();
  let best = null;
  for (const session of sessions) {
    // Tasatuloksessa ennätys pysyy ensin tehdyllä.
    if (!best || metric(session) > metric(best) + 1e-9) best = session;
  }
  return { best, isNew: best !== null && best === sessions[sessions.length - 1] };
}

/** Taso nousee 20 kg:n välein: alle 60 kg = 1, 60 = 2, 80 = 3, 100 = 4 ja niin edelleen. */
const levelFor = (max) => 1 + Math.max(0, Math.floor((max - 40) / 20));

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

function renderNextDay() {
  const days = trainingDays();
  $('#next-day').hidden = days.length === 0;
  if (days.length === 0) return;
  const today = toIsoDate();
  const { date, restDays } = nextTrainingDay(days, today);
  const inDays = daysBetween(today, date);
  const dayName = parseIsoDate(date).toLocaleDateString('fi-FI', { weekday: 'long' });
  const shortDate = parseIsoDate(date).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' });
  $('#next-day-value').textContent = inDays === 0 ? 'Tänään' : inDays === 1 ? `Huomenna ${shortDate}` : `${dayName} ${shortDate}`;
  $('#next-day-text').textContent = inDays === 0 ? 'Olet ehtinyt palautua edellisestä treenistä.'
    : restDays === 1 ? 'Yksi lepopäivä väliin, niin voima ehtii palautua.'
    : 'Treenejä on kertynyt tiheään, joten kaksi lepopäivää väliin.';
}

function renderHero() {
  const { best, isNew } = getRecord();
  const max = best ? sessionMax(best) : 0;
  const pct = Math.floor((max / state.goal) * 100 + 1e-9);

  $('#hero-value').textContent = best ? formatKg(max) : '–';
  $('#hero-unit').hidden = !best;
  $('#hero-basis').textContent = best
    ? `Laskettu: ${setLabel(bestSet(best.sets))}`
    : 'Tallenna ensimmäinen nostosi.';
  $('#hero-pr').hidden = !isNew;

  const heavy = getRecord(sessionWeight);
  $('#lift-value').textContent = heavy.best ? `${formatPlain(sessionWeight(heavy.best))} kg` : '–';
  $('#lift-basis').textContent = heavy.best
    ? `${repsLabel(heaviestSet(heavy.best.sets).reps)}, ${formatDate(heavy.best.date)}`
    : 'Suurin paino, jonka olet nostanut.';
  $('#lift-pr').hidden = !heavy.isNew;
  $('#ring').setAttribute('stroke-dasharray', `${Math.min(100, pct)} 100`);
  $('#ring').style.visibility = pct > 0 ? 'visible' : 'hidden';
  $('#ring-pct').textContent = `${pct} %`;
  $('#ring-goal').textContent = `/ ${formatPlain(state.goal)} kg`;
}

/** Päivittää lomakkeen kentät ja liukusäätimet input-muuttujan arvoihin. */
function renderInputs() {
  for (const key of ['weight', 'reps']) {
    const { min, max } = LIMITS[key];
    const range = $(`#${key}-range`);
    $(`#${key}`).value = formatPlain(input[key]);
    range.value = input[key];
    range.style.setProperty('--fill', `${((input[key] - min) / (max - min)) * 100}%`);
    range.setAttribute('aria-valuetext', key === 'weight' ? `${formatPlain(input[key])} kg` : `${input[key]} toistoa`);
  }
  $('#estimate').textContent = `${formatKg(oneRepMax(input))} kg`;
  $('#estimate-note').textContent = input.reps > 10 ? ' (yli 10 toistolla arvio on epätarkempi)' : '';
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
      <span class="row-sub">1RM ${formatKg(oneRepMax(set))}</span>
      <button type="button" class="icon-btn" data-remove-set="${i}" aria-label="Poista sarja ${i + 1}"><i data-lucide="x"></i></button>
    </li>`).join('');
  drawIcons($('#draft-sets'));
}

function resetDate() {
  const today = toIsoDate();
  $('#date').max = today;
  if (!dateTouched) $('#date').value = today;
}

function renderHistory() {
  const sessions = sortedSessions().reverse();
  const visible = showAllHistory ? sessions : sessions.slice(0, HISTORY_PREVIEW);
  const list = $('#history');

  list.innerHTML = visible.map((session) => {
    // Kaikki sarjat -treenistä näytetään jokainen sarja, muuten vain paras.
    const sets = session.sets.map((s) => `${formatPlain(s.weight)} × ${s.reps}`).join(', ');
    return `
    <li class="row">
      <div class="row-main">
        <p class="font-semibold">${formatDate(session.date)}</p>
        <p class="row-sub">${session.mode === 'all' ? 'Sarjat' : 'Paras sarja'}: ${sets}</p>
      </div>
      <span class="row-value"><span class="row-sub font-normal">1RM</span> ${formatKg(sessionMax(session))} kg</span>
      <button type="button" class="icon-btn" data-remove-session="${escapeHtml(session.id)}" aria-label="Poista treeni ${formatDate(session.date)}"><i data-lucide="trash-2"></i></button>
    </li>`;
  }).join('') || '<li class="row row-sub">Tallentamasi treenit näkyvät tässä.</li>';
  drawIcons(list);

  const more = $('#history-more');
  more.hidden = sessions.length <= HISTORY_PREVIEW;
  more.textContent = showAllHistory ? 'Näytä vähemmän' : `Näytä kaikki (${sessions.length})`;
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

const formatChange = (n) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${formatPlain(Math.abs(n))} kg`;

function renderChart() {
  const points = chartPoints(sessionMax);
  const lifts = chartPoints(sessionWeight);   // samat päivät kuin points
  const box = $('#chart-box');
  const canvas = $('#chart');
  const sub = $('#chart-sub');

  box.hidden = points.length === 0 || !window.Chart;
  $('#chart-legend').hidden = box.hidden;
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
    `Kehitys, ${points.length} treenipäivää. Teoreettinen 1RM: ensin ${formatKg(first.y)} kg, viimeksi ${formatKg(last.y)} kg. `
    + `Raskain nosto: ensin ${formatPlain(firstLift)} kg, viimeksi ${formatPlain(lastLift)} kg.`);

  const DAY = 86400000;
  const pad = points.length === 1 ? DAY : 0;
  const shortDate = (ms) => new Date(ms).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' });
  const longDate = (ms) => new Date(ms).toLocaleDateString('fi-FI');
  const spansYears = new Date(first.x).getFullYear() !== new Date(last.x).getFullYear();

  const line = (label, data, color) => ({
    label,
    data,
    borderColor: color,
    clip: 8,                              // reunimmaiset pisteet näkyvät kokonaan
    borderWidth: 2.5,
    cubicInterpolationMode: 'monotone',   // käyrä ei ylitä todellisia arvoja
    pointRadius: points.length > 30 ? 0 : 4,
    pointHoverRadius: 6,
    pointBackgroundColor: color,
    pointBorderColor: '#fff',
    pointBorderWidth: 2,
  });
  const allValues = [...points, ...lifts].map((p) => p.y);

  if (chart) chart.destroy();
  Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
  chart = new Chart(canvas, {
    type: 'line',
    data: {
      datasets: [
        line('Teoreettinen 1RM', points, '#007AFF'),
        line('Raskain nosto', lifts, '#111827'),
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 400 },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          usePointStyle: true,
          backgroundColor: '#111827',
          padding: 10,
          callbacks: {
            title: ([item]) => longDate(item.parsed.x),
            label: (item) => ` ${item.dataset.label}: ${formatPlain(item.parsed.y)} kg`,
          },
        },
      },
      scales: {
        x: {
          type: 'linear',     // aika-akseli: välit vastaavat oikeita päiviä
          min: first.x - pad,
          max: last.x + pad,
          grid: { display: false },
          border: { color: '#E6E9ED' },
          // Enintään neljä päivämäärää tasavälein kokonaisille päiville.
          afterBuildTicks: (axis) => {
            const days = Math.round((last.x - first.x) / DAY);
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
            color: '#5B6472',
            callback: (value) => (spansYears
              ? new Date(value).toLocaleDateString('fi-FI', { month: 'numeric', year: 'numeric' })
              : shortDate(value)),
          },
        },
        y: {
          suggestedMin: Math.min(...allValues) - 5,
          suggestedMax: Math.max(...allValues) + 5,
          grid: { color: '#EEF1F4' },
          border: { display: false },
          ticks: { maxTicksLimit: 5, color: '#5B6472', callback: (value) => `${formatPlain(value)} kg` },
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

/* ---------- Hall of Fame ja kaverit (demo) ---------- */

function hallOfFame() {
  const list = [...DEMO_HOF];
  if (state.demoConfirmed) {
    list.push({ name: DEMO_REQUEST.name, handle: DEMO_REQUEST.handle, kg: oneRepMax(DEMO_REQUEST), by: 'sinä' });
  }
  return list.sort((a, b) => b.kg - a.kg);
}

const hofRow = (entry, i) => `
  <li class="row">
    <span class="medal medal-${i + 1}" aria-label="Sija ${i + 1}">${i + 1}</span>
    <div class="row-main">
      <p class="font-semibold">${escapeHtml(entry.name)}</p>
      <p><span class="badge">1RM Vahvistettu ✓</span></p>
      <p class="row-sub mt-1">Vahvistaja: ${escapeHtml(entry.by)}</p>
    </div>
    <span class="row-value text-lg">${formatKg(entry.kg)} kg</span>
  </li>`;

function renderSocial() {
  const list = hallOfFame();
  $('#hof-mini').innerHTML = list.slice(0, 3).map(hofRow).join('');
  $('#hof-full').innerHTML = list.map(hofRow).join('');

  const latest = sortedSessions().pop();
  $('#own-latest').innerHTML = latest ? `
    <p class="text-3xl font-extrabold tracking-tight">${formatKg(sessionMax(latest))} kg</p>
    <p class="row-sub">${setLabel(bestSet(latest.sets))}, ${formatDate(latest.date)}</p>
    <p class="mt-3"><span class="badge badge-pending">Odottaa kaverin vahvistusta</span></p>
    <p class="row-sub mt-3">Kun kaverivahvistus tulee käyttöön, tulos nousee listalle kaverin hyväksynnän jälkeen.</p>`
    : '<p class="row-sub">Et ole vielä tallentanut nostoja. <a href="#treenit" class="font-semibold text-accent-dark underline">Lisää ensimmäinen nosto</a></p>';

  const r = DEMO_REQUEST;
  $('#friend-request').innerHTML = state.demoConfirmed
    ? `<p class="font-semibold">Vahvistit tuloksen: ${r.name}, ${formatKg(oneRepMax(r))} kg.</p>
       <p class="row-sub mt-1">Se näkyy nyt <a href="#hall-of-fame" class="font-semibold text-accent-dark underline">Hall of Famessa</a>.</p>
       <button type="button" class="btn-secondary mt-4" data-demo="reset">Kokeile uudelleen</button>`
    : `<div class="flex items-center justify-between gap-3">
         <div><p class="font-semibold">${r.name} <span class="row-sub">${r.handle}</span></p>
         <p class="row-sub">${setLabel(r)}</p></div>
         <p class="row-value text-lg">${formatKg(oneRepMax(r))} kg</p>
       </div>
       <button type="button" class="btn-primary mt-4" data-demo="confirm">Vahvista tulos</button>`;

  const friends = [...DEMO_HOF, DEMO_REQUEST];
  $('#friends').innerHTML = friends.map((f) => `
    <li class="row">
      <span class="medal" aria-hidden="true">${f.name[0]}</span>
      <p class="row-main font-semibold">${f.name} <span class="row-sub font-normal">${f.handle}</span></p>
    </li>`).join('');
}

/* ---------- Profiili ---------- */

function renderProfile() {
  $('#name').value = state.name;
  $('#goal').value = formatPlain(state.goal);
  const { best } = getRecord();
  const max = best ? sessionMax(best) : 0;
  const heavy = getRecord(sessionWeight).best;
  const level = levelFor(max);
  const stats = [
    ['Paras teoreettinen 1RM', best ? `${formatKg(max)} kg` : '–'],
    ['Raskain nosto', heavy ? `${formatPlain(sessionWeight(heavy))} kg` : '–'],
    ['Treenejä', state.sessions.length],
    ['Taso', `${level} (seuraava: ${40 + level * 20} kg)`],
  ];
  $('#stats').innerHTML = stats.map(([label, value]) =>
    `<div class="row"><dt class="row-main text-muted">${label}</dt><dd class="font-bold">${value}</dd></div>`).join('');
}

function renderAll() {
  renderHeader();
  renderReminder();
  renderNextDay();
  renderHero();
  renderInputs();
  renderForm();
  renderHistory();
  renderChart();
  renderFrequency();
  renderSocial();
  renderProfile();
  resetDate();
}

/* ---------- Ilmoitukset ---------- */

let toastTimer = 0;
let undoAction = null;

function showToast(text, { gold = false, undo = null } = {}) {
  const toast = $('#toast');
  $('#toast-text').textContent = text;
  $('#toast-undo').hidden = undo === null;
  undoAction = undo;
  toast.classList.toggle('gold', gold);
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), undo ? 7000 : 3500);
}

/* ---------- Välilehdet ---------- */

function showView({ scroll = true } = {}) {
  const hash = location.hash.slice(1);
  const current = VIEWS.includes(hash) ? hash : 'treenit';
  document.querySelectorAll('.view').forEach((view) => { view.hidden = view.dataset.view !== current; });
  document.querySelectorAll('.bottom-nav a').forEach((link) => {
    if (link.hash === `#${current}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (scroll) window.scrollTo(0, 0);
}

/* ---------- Toiminnot ---------- */

function setInput(key, value) {
  if (Number.isFinite(value)) input[key] = snap(value, LIMITS[key]);
  renderInputs();   // virheellinen syöte palautuu edelliseen arvoon
}

function saveLift(event) {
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

  const session = {
    id: newId(),
    date,
    createdAt: Date.now(),
    mode: state.mode,
    sets: all ? state.draft : [{ ...input }],
  };
  const oldBest = getRecord().best;
  const previous = state;
  state = { ...state, sessions: [...state.sessions, session], draft: all ? [] : state.draft };
  if (!saveState()) { state = previous; return; }

  dateTouched = false;
  renderAll();
  const max = sessionMax(session);
  // Ennätykset ilmoitetaan samoilla ehdoilla kuin pääkortin merkit.
  const isRecordBy = (metric) => {
    const record = getRecord(metric);
    return record.isNew && record.best.id === session.id;
  };
  const records = [];
  if (isRecordBy(sessionWeight)) records.push(`Nosto ${formatPlain(sessionWeight(session))} kg`);
  if (isRecordBy(sessionMax)) records.push(`1RM ${formatKg(max)} kg`);
  const isRecord = records.length > 0;
  // Lomakkeelta ei näe yläreunan lepomuistutusta, joten siitä kerrotaan myös tässä.
  const days = trainingDays();
  const restNote = date >= addDays(toIsoDate(), -1) && trainingStreak(days) >= REST_STREAK_DAYS ? '. Muista myös levätä!' : '';
  showToast(isRecord ? `Uusi Ennätys! 🔥 ${records.join(', ')}` : `Tallennettu. 1RM ${formatKg(max)} kg${restNote}`, { gold: isRecord });
  // Pääkortti on lomakkeen yläpuolella: näytetään uusi ennätys heti.
  if (isRecord && oldBest) window.scrollTo({ top: 0, behavior: 'smooth' });
}

function removeSession(id) {
  const removed = state.sessions.find((s) => s.id === id);
  if (!removed) return;
  state.sessions = state.sessions.filter((s) => s.id !== id);
  saveState();
  renderAll();
  showToast('Treeni poistettu.', {
    undo: () => {
      state.sessions = [...state.sessions, removed];
      saveState();
      renderAll();
      showToast('Treeni palautettu.');
    },
  });
}

function exportData() {
  const data = JSON.stringify({ app: 'penkista-nousee', version: 1, ...state }, null, 2);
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
  const known = new Set(state.sessions.map((s) => s.id));
  const added = incoming.sessions.filter((s) => !known.has(s.id) && known.add(s.id));
  const isEmpty = state.sessions.length === 0;
  const previous = state;
  state = {
    ...state,
    sessions: [...state.sessions, ...added],
    name: state.name || incoming.name,
    goal: isEmpty ? incoming.goal : state.goal,
  };
  if (!saveState()) { state = previous; return; }
  renderAll();
  showToast(added.length === 0 ? 'Varmuuskopion treenit ovat jo tallessa.'
    : `Palautettu ${added.length} ${added.length === 1 ? 'treeni' : 'treeniä'}.`);
}

/* ---------- Tapahtumat ---------- */

function bindEvents() {
  window.addEventListener('hashchange', () => showView());

  for (const key of ['weight', 'reps']) {
    $(`#${key}-range`).addEventListener('input', (e) => setInput(key, Number(e.target.value)));
    $(`#${key}`).addEventListener('change', (e) => setInput(key, parseNumber(e.target.value)));
    $(`#${key}`).addEventListener('focus', (e) => e.target.select());
    $(`[data-stepper="${key}"]`).addEventListener('click', (e) => {
      const button = e.target.closest('[data-step]');
      if (button) setInput(key, input[key] + Number(button.dataset.step) * LIMITS[key].step);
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
  $('#draft-sets').addEventListener('click', (e) => {
    const button = e.target.closest('[data-remove-set]');
    if (!button) return;
    state.draft = state.draft.filter((_, i) => i !== Number(button.dataset.removeSet));
    saveState();
    renderForm();
  });

  $('#history').addEventListener('click', (e) => {
    const button = e.target.closest('[data-remove-session]');
    if (button) removeSession(button.dataset.removeSession);
  });
  $('#history-more').addEventListener('click', () => { showAllHistory = !showAllHistory; renderHistory(); });

  $('#friend-request').addEventListener('click', (e) => {
    const button = e.target.closest('[data-demo]');
    if (!button) return;
    state.demoConfirmed = button.dataset.demo === 'confirm';
    saveState();
    renderSocial();
  });

  $('#profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const goal = parseNumber($('#goal').value);
    if (!isValidGoal(goal)) {
      showToast('Anna tavoite väliltä 20–500 kg.');
      $('#goal').focus();
      return;
    }
    state.name = $('#name').value.trim();
    state.goal = goal;
    if (saveState()) showToast('Profiili tallennettu.');
    renderAll();
  });

  $('#export').addEventListener('click', exportData);
  $('#import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async (e) => {
    const [file] = e.target.files;
    if (file) await importData(file);
    e.target.value = '';   // saman tiedoston voi valita uudelleen
  });

  $('#wipe').addEventListener('click', () => { $('#wipe-dialog').returnValue = ''; $('#wipe-dialog').showModal(); });
  $('#wipe-dialog').addEventListener('close', (e) => {
    if (e.target.returnValue !== 'wipe') return;
    // Poistetaan myös kumoamisvaihtoehto, ettei yksi treeni palaa vahingossa.
    state.sessions = [];
    state.draft = [];
    saveState();
    renderAll();
    showToast('Kaikki treenit poistettu.');
  });

  $('#toast-undo').addEventListener('click', () => { if (undoAction) undoAction(); });

  // Toisessa välilehdessä tehdyt muutokset näkyviin.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY || e.key === null) { state = loadState(); renderAll(); }
  });
  // Jos sovellus on ollut auki yön yli, vaihdetaan päivä tähän päivään ja päivitetään päivästä riippuvat tiedot.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    resetDate();
    renderReminder();
    renderNextDay();
    renderFrequency();
  });
}

/* ---------- Käynnistys ---------- */

// Aloitetaan viimeisimmän treenin parhaasta sarjasta, jolloin säädettävää on vähän.
const lastSession = sortedSessions().pop();
if (lastSession) Object.assign(input, bestSet(lastSession.sets));

bindEvents();
renderAll();
drawIcons();
showView({ scroll: false });
