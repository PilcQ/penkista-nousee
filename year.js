'use strict';

/* Penkkivuosi: jaettava kooste vuoden treeneistä. Laskenta, tekstit ja kuvan piirto. Kortin avaa card.js.
   Ladataan app.js:n jälkeen ja ennen card.js:ää. Mitään ei tallenneta eikä lähetetä, vaan kaikki lasketaan treeneistä.

   Vasta aloittanut saa oman version: tyhjien kuukausien ja nollakehityksen tilalla on tanko ja lähtötaso seuraavaan vuoteen. */

const YEAR = {
  opens: '12-27',    // kortti näkyy tästä päivästä ...
  closes: '01-15',   // ... seuraavan vuoden tähän päivään
  minDays: 8,        // vähintään näin monta treenipäivää ...
  minMonths: 2,      // ... ja kuukautta, muuten aloittajan versio
};
// Samat painot kuin merkeissä (badges.js)
const CAR_KG = 1500;
const ELEPHANT_KG = 5000;

/** Vuosi, jonka kooste on nyt esillä, tai null. */
function recapYear(today) {
  const year = Number(today.slice(0, 4));
  const day = today.slice(5);
  if (day >= YEAR.opens) return year;
  return day <= YEAR.closes ? year - 1 : null;
}

/** Vuoden luvut tai null, jos treenejä ei ole.
    Syöte vanhimmasta uusimpaan: { date, week, max: paras 1RM, lift: raskain paino, total: nostetut kilot, reps: toistot } */
function yearSummary(sessions, year) {
  const own = sessions.filter((s) => s.date.startsWith(`${year}-`));
  if (own.length === 0) return null;
  const days = [...new Set(own.map((s) => s.date))];
  const months = Array(12).fill(0);
  days.forEach((date) => { months[Number(date.slice(5, 7)) - 1] += 1; });
  const sum = (key) => own.reduce((total, s) => total + s[key], 0);
  const top = (key, list = own) => Math.max(...list.map((s) => s[key]));
  const weeks = own.map((s) => s.week);
  return {
    year,
    months,
    days: days.length,
    total: sum('total'),
    reps: sum('reps'),
    lift: top('lift'),
    growth: Math.floor((top('max') / top('max', own.filter((s) => s.date === days[0])) - 1) * 100 + 1e-9),
    streak: weekStreak(weeks, Math.max(...weeks)).longest,
    starter: days.length < YEAR.minDays || months.filter(Boolean).length < YEAR.minMonths,
  };
}

/** Kilot johonkin tuttuun verrattuna. */
function yearComparison(total) {
  if (total >= 2 * ELEPHANT_KG) return `Se on ${Math.floor(total / ELEPHANT_KG)} norsun paino 🐘`;
  if (total >= ELEPHANT_KG) return 'Enemmän kuin norsu painaa 🐘';
  if (total >= 2 * CAR_KG) return `Se on ${Math.floor(total / CAR_KG)} auton paino 🚗`;
  if (total >= CAR_KG) return 'Enemmän kuin auto painaa 🚗';
  return 'Ensimmäiset kilot kasassa 💪';
}

/** Kuvan tekstit. tiles: [arvo, selite]. */
function yearTexts(summary, name = '') {
  const number = (n) => n.toLocaleString('fi-FI', { maximumFractionDigits: 1 });
  const count = (n, one, many) => [number(n), n === 1 ? one : many];
  const { days, reps, streak, lift, growth, starter, year } = summary;
  const training = count(days, 'treeni', 'treeniä');
  const repetitions = count(reps, 'toisto', 'toistoa');
  return {
    badge: `Penkkivuosi ${year}`,
    value: number(Math.round(summary.total)),
    title: 'nostettu penkistä',
    comparison: yearComparison(summary.total),
    tiles: starter ? [training, repetitions] : [
      training,
      [count(streak, 'viikko', 'viikkoa').join(' '), 'pisin treeniputki'],
      [`${number(lift)} kg`, 'raskain nosto'],
      growth > 0 ? [`+${growth} %`, 'kehitys maksimissa'] : repetitions,   // nollakehitystä ei näytetä
    ],
    start: starter ? [`Tästä vuoteen ${year + 1}: ${number(lift)} kg`, 'raskain nosto tähän mennessä'] : null,
    name: name.trim(),
  };
}

if (typeof window !== 'undefined') {
  const CLOSED_KEY = 'penkista-nousee:penkkivuosi-suljettu';   // arvona suljetun koosteen vuosi
  let closedNow = null;   // sulkeminen toimii, vaikka tallennustila ei olisi käytössä

  const closedYear = () => {
    if (closedNow !== null) return closedNow;
    try { return Number(localStorage.getItem(CLOSED_KEY)); } catch { return 0; }
  };

  /** Esillä olevan vuoden luvut tai null. Kova väite ja tulevat päivät jäävät pois. */
  window.getYearSummary = () => {
    const today = toIsoDate();
    const year = recapYear(today);
    if (year === null) return null;
    return yearSummary(sortedSessions().filter((s) => s.date <= today && !isImpossible(s)).map((s) => ({
      date: s.date,
      week: weekIndex(s.date),
      max: sessionMax(s),
      lift: sessionWeight(s),
      total: totalWeight(s.sets),
      reps: s.sets.reduce((sum, { reps }) => sum + reps, 0),
    })), year);
  };

  /** Kortti Treenit-välilehdellä. app.js kutsuu tätä, kun treenit muuttuvat. */
  window.renderYear = () => {
    const summary = getYearSummary();
    const show = summary !== null && closedYear() !== summary.year;
    $('#year-card').hidden = !show;
    if (show) $('#year-title').textContent = `Penkkivuosi ${summary.year}`;
  };

  /** Piirtää koosteen. brush on card.js:n piirtovälineet. */
  window.drawYearCard = ({ ctx, fill, box, line, amount, barbell, link }, summary, texts, style) => {
    const left = 120;
    const right = 960;
    const panel = 'rgba(255, 255, 255, .08)';
    const bold = { weight: style.weight };

    ctx.font = `${style.weight} 54px "${style.font}", system-ui, sans-serif`;
    const badgeWidth = ctx.measureText(texts.badge).width + 96;
    ctx.fillStyle = fill(style.badge, 0, 1080);
    box(540 - badgeWidth / 2, 345, badgeWidth, 96, Math.min(style.radius, 48));
    line(texts.badge, 412, 54, { ...bold, color: style.onBadge });

    amount(texts.value, 665, 230, 90);
    line(texts.title, 745, 56, bold);
    line(texts.comparison, 822, 48, { ...bold, color: style.gain });

    if (summary.starter) {
      barbell(summary.lift, 1010);
    } else {
      const most = Math.max(...summary.months);
      line('Treenit kuukausittain', 910, 38, { color: style.muted });
      summary.months.forEach((days, i) => {
        const x = left + i * 70 + 8;
        const height = Math.max(6, (days / most) * 150);
        ctx.fillStyle = days === 0 ? panel : days === most ? fill(style.badge, x, x + 54) : fill(style.accent, left, right);
        box(x, 1100 - height, 54, height, Math.min(10, style.radius, height / 2));
        line('THMHTKHESLMJ'[i], 1144, 32, { x: x + 27, color: style.muted });
      });
    }

    const tile = ([value, label], x, y, width, size) => {
      const at = { x: x + width / 2, max: width - 40 };
      ctx.fillStyle = panel;
      box(x, y, width, 168, Math.min(style.radius, 32));
      line(value, y + 86, size, { ...at, ...bold, font: style.title });
      line(label, y + 138, 38, { ...at, color: style.muted });
    };
    texts.tiles.forEach((item, i) => tile(item, left + (i % 2) * 430, 1180 + Math.floor(i / 2) * 188, 410, 74));
    if (texts.start) tile(texts.start, left, 1368, right - left, 62);

    if (texts.name) line(texts.name, 1598, 48, bold);
    link(texts.name ? 1630 : 1580);
  };

  $('#year-open').addEventListener('click', () => openYearCard());
  $('#year-close').addEventListener('click', () => {
    closedNow = recapYear(toIsoDate());
    try { localStorage.setItem(CLOSED_KEY, String(closedNow)); } catch { /* tallennustila ei käytössä */ }
    renderYear();
  });
  renderYear();
}

if (typeof module !== 'undefined') {
  globalThis.weekStreak ??= require('./badges.js').weekStreak;
  module.exports = { recapYear, yearSummary, yearComparison, yearTexts };
}
