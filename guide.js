'use strict';

/* Treeniehdotuksen, lämmittelyn ja levyjen ikkuna sekä lepoajastin. Laskenta on workout.js:ssä.
   Molemmat pysyvät poissa tieltä: ikkuna avautuu vain napauttamalla ja ajastin on oletuksena pois päältä.
   Tangon paino ja ajastimen valinta muistetaan laitteella, koska ne riippuvat salista eivätkä tilistä. */

const BAR_KEY = 'penkista-nousee:tanko';
const TIMER_KEY = 'penkista-nousee:lepoajastin';
const REST_SECONDS = 120;
const REST_EXTRA = 30;

const readSetting = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeSetting = (key, value) => { try { localStorage.setItem(key, value); } catch { /* valinta kestää tämän käynnin */ } };

let bar = BARS.includes(Number(readSetting(BAR_KEY))) ? Number(readSetting(BAR_KEY)) : BARS[0];
let guide = null;   // avoin ikkuna: { weight, reps, sets, why, picked }

/** Ehdotus seuraavaan penkkipäivään, tai null, kun treenejä on liian vähän nykyisen maksimin laskemiseen. */
function getSuggestion() {
  const today = toIsoDate();
  const sessions = sortedSessions().filter((s) => s.date <= today && !isImpossible(s));
  const lastDate = sessions.at(-1)?.date;
  const daysOff = lastDate === undefined ? 0 : daysBetween(lastDate, nextTrainingDay(trainingDays(), today).date);
  const age = ageThisYear();
  const adult = age !== null && age > 18;

  // Ohjatusti aloittanut jatkaa löytyneestä painosta heti ensimmäisestä treenistä.
  const start = sessions.findIndex((s) => s.id.startsWith(FIRST.id));
  if (start >= 0) {
    const dates = [...new Set(sessions.slice(start).map((s) => s.date))];
    const days = dates.map((date) => sessions.filter((s) => s.date === date)).map((day) => ({ sets: day.flatMap((s) => s.sets), feelings: day.map((s) => s.feeling) }));
    const beginner = adult && dates.length >= FIRST.adultDays ? null : suggestBeginner({ days, daysOff, bar });
    if (beginner) return beginner;
  }

  const recent = sessions.filter((s) => daysBetween(s.date, today) < TREND.currentDays);
  if (new Set(recent.map((s) => s.date)).size < TREND.minCurrentDays) return null;
  const last = sessions.filter((s) => s.date === lastDate);
  const earlier = sessions.filter((s) => s.date !== lastDate);
  return suggestWorkout({
    best: Math.max(...recent.map(sessionMax)),
    last: {
      sets: last.flatMap((s) => s.sets),
      feelings: last.map((s) => s.feeling),
      record: Math.max(...last.map(sessionMax)) > Math.max(...earlier.map(sessionMax)) + 1e-9,
    },
    daysOff,
    adult,
    bar,
  });
}

const WHY = {
  base: 'Sopiva peruspaino viime viikkojen tulostesi mukaan.',
  more: 'Edellinen treeni kulki hyvin, joten 2,5 kg lisää.',
  same: 'Sama paino kuin viimeksi. Kun se tuntuu hyvältä, paino nousee.',
  tired: 'Edellinen treeni tuntui raskaalta, joten nyt kevyemmin.',
  break: 'Pitkän tauon jälkeen aloitetaan kevyemmin.',
};

function renderSuggestion() {
  const suggestion = getSuggestion();
  $('#suggest-open').hidden = suggestion === null;
  if (suggestion) $('#suggest-text').textContent = `Treeniehdotus: ${suggestion.sets} × ${suggestion.reps}, ${formatPlain(suggestion.weight)} kg`;
}

/** Tangon toinen pää. Levyt ovat oikeassa järjestyksessä, isoin lähinnä nostajaa. */
function barSvg(plates) {
  const heights = { 25: 132, 20: 132, 15: 114, 10: 94, 5: 70, 2.5: 54, 1.25: 42 };
  const width = 31;
  const drawn = plates.map((kg, i) => {
    const x = 74 + i * (width + 2);
    const h = heights[kg];
    return `<rect class="plate plate-${String(kg).replace('.', '-')}" x="${x}" y="${70 - h / 2}" width="${width}" height="${h}" rx="5"/>
      <text class="plate-text plate-text-${String(kg).replace('.', '-')}" x="${x + width / 2}" y="75" text-anchor="middle">${formatPlates(kg)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 320 140" aria-hidden="true">
    <rect class="bar-metal" x="0" y="66" width="62" height="8"/>
    <rect class="bar-metal" x="62" y="54" width="10" height="32" rx="2"/>
    <rect class="bar-metal" x="72" y="61" width="246" height="18" rx="3"/>${drawn}</svg>`;
}
const platesFormat = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 2 });
const formatPlates = (kg) => platesFormat.format(kg);

function renderGuide() {
  const { weight, reps, sets, why } = guide;
  const steps = [
    ...warmupSets(weight, bar).map((s) => ({ label: 'Lämmittely', value: repsLabel(s.reps), weight: s.weight })),
    { label: sets ? 'Treeni' : 'Tavoitepaino', value: sets ? `${sets} × ${repsLabel(reps)}` : repsLabel(reps), weight, main: true },
  ];
  const mainIndex = steps.length - 1;
  const finisher = why ? finisherWeight(guide, bar) : null;
  if (finisher !== null) steps.push({ label: 'Loppusarja', sub: 'Niin monta kuin jaksat', value: '', weight: finisher, finisher: true });
  guide.picked = Math.min(guide.picked ?? mainIndex, steps.length - 1);
  const shown = steps[guide.picked];
  guide.useFinisher = shown.finisher === true;
  const plates = barPlates(shown.weight, bar);

  $('#guide-title').textContent = why ? 'Treeniehdotus' : 'Levyt ja lämmittely';
  $('#guide-why').hidden = !why;
  if (why) $('#guide-why').textContent = WHY[why];
  $('#guide-bar').innerHTML = barSvg(plates ?? []);
  $('#guide-plates').innerHTML = plates === null ? `${formatPlain(shown.weight)} kg ei onnistu ${bar} kg:n tangolla.`
    : plates.length === 0 ? `<strong>${formatPlain(shown.weight)} kg</strong> on pelkkä tanko`
    : `<strong>${formatPlain(shown.weight)} kg:</strong> molempiin päihin <strong>${plates.map(formatPlates).join(' + ')}</strong>`;
  $('#guide-steps').innerHTML = steps.map((s, i) => `
    <li><button type="button" class="guide-step${s.main ? ' guide-main' : ''}" data-step-index="${i}" aria-pressed="${i === guide.picked}">
      <span class="text-left">${s.label}${s.sub ? `<span class="row-sub block">${s.sub}</span>` : ''}</span><span class="row-sub ml-auto">${s.value}</span><strong>${formatPlain(s.weight)} kg</strong>
    </button></li>`).join('');
  document.querySelectorAll('input[name="bar"]').forEach((radio) => { radio.checked = Number(radio.value) === bar; });
  $('#guide-use').hidden = !why;

  const age = ageThisYear();
  const best = getSharedRecord().best;
  const max = currentMax(trendSets(), toIsoDate()).value ?? (best && sessionMax(best));
  const young = age !== null && age <= 18;
  const heavy = needsSpotter(weight, max);
  $('#guide-note').hidden = !young && !heavy && finisher === null;
  $('#guide-note').textContent = young ? 'Pyydä osaava aikuinen valvomaan. Lopeta sarja, jos tekniikka hajoaa.'
    : [heavy ? 'Raskas paino sinulle.' : '', 'Pyydä varmistaja viereen.', finisher === null ? '' : 'Lopeta loppusarja, kun tekniikka pettää.'].filter(Boolean).join(' ');
}

function openGuide(next) {
  guide = next;
  renderGuide();
  $('#guide-dialog').showModal();
  $('#guide-dialog').scrollTop = 0;
}

/* ---------- Lepoajastin ---------- */

let restEnd = 0;
let restTick = 0;

const timerOn = () => readSetting(TIMER_KEY) === '1';

/** Aika lasketaan päättymishetkestä, joten se pitää paikkansa myös näytön oltua pimeänä. */
function renderTimer() {
  const left = Math.ceil((restEnd - Date.now()) / 1000);
  $('#rest-timer').classList.toggle('done', left <= 0);
  $('#rest-time').textContent = left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Seuraava sarja!';
  $('#rest-label').hidden = left <= 0;
  $('#rest-more').hidden = left <= 0;
  $('#rest-skip').textContent = left > 0 ? 'Ohita' : 'Selvä';
  if (left > 0) return;
  clearInterval(restTick);
  navigator.vibrate?.([200, 100, 200]);   // iPhonen selain ei tue värinää
}

function stopTimer() {
  clearInterval(restTick);
  $('#rest-timer').hidden = true;
}

function startTimer() {
  if (!timerOn()) return;
  restEnd = Date.now() + REST_SECONDS * 1000;
  clearInterval(restTick);
  restTick = setInterval(renderTimer, 250);
  $('#rest-timer').hidden = false;
  renderTimer();
}

/* ---------- Tapahtumat ---------- */

$('#suggest-open').addEventListener('click', () => { const s = getSuggestion(); if (s) openGuide({ ...s }); });
$('#plates-open').addEventListener('click', () => openGuide({ ...input }));
$('#guide-close').addEventListener('click', () => $('#guide-dialog').close());
$('#guide-steps').addEventListener('click', (e) => {
  const button = e.target.closest('[data-step-index]');
  if (!button) return;
  guide.picked = Number(button.dataset.stepIndex);
  renderGuide();
  $(`[data-step-index="${guide.picked}"]`).focus();
});
document.querySelectorAll('input[name="bar"]').forEach((radio) => radio.addEventListener('change', () => {
  bar = Number(radio.value);
  writeSetting(BAR_KEY, radio.value);
  guide.picked = null;
  renderGuide();
}));
$('#guide-use').addEventListener('click', () => {
  // Loppusarjan toistot tietää vasta sarjan jälkeen, joten siitä viedään vain paino.
  setInput('weight', guide.useFinisher ? finisherWeight(guide, bar) : guide.weight);
  if (!guide.useFinisher) setInput('reps', guide.reps);
  $('#guide-dialog').close();
  location.hash = '#kirjaa';
});

$('#timer-on').checked = timerOn();
$('#timer-on').addEventListener('change', (e) => { writeSetting(TIMER_KEY, e.target.checked ? '1' : '0'); if (!e.target.checked) stopTimer(); });
$('#add-set').addEventListener('click', startTimer);
$('#lift-form').addEventListener('submit', stopTimer);
$('#rest-more').addEventListener('click', () => { restEnd += REST_EXTRA * 1000; renderTimer(); });
$('#rest-skip').addEventListener('click', stopTimer);

renderSuggestion();
