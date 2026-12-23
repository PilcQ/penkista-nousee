'use strict';

/* Kuukauden kaverihaaste. Pelkkää laskentaa, ei sivun käsittelyä.

   Voittaja on se, jonka teoreettinen maksimi kehittyy kuukauden aikana eniten prosentteina. Pitkätkin sarjat
   nostavat teoreettista maksimia, joten haasteessa pärjää ilman maksiminostoja. Rajat ovat harkittuja arvoja. */

const CHALLENGE = {
  baseMonths: 3,    // lähtötaso on paras tulos haastetta edeltäviltä kuukausilta
  maxGrowth: 30,    // % enintään, jotta kevyt ensimmäinen kirjaus ei ratkaise haastetta (sama raja tietokannassa)
};

/** Kuukauden 1. päivä muodossa VVVV-KK-01, siirrettynä annetun määrän kuukausia. */
function monthStart(iso, shift = 0) {
  const [year, month] = iso.split('-').map(Number);
  const n = year * 12 + month - 1 + shift;
  return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}-01`;
}

/** Kehitys prosentteina kuukauden aikana yhdellä desimaalilla, tai null, jos kuukaudelta ei ole treenejä.
    Jos aiempia tuloksia ei ole, lähtötaso on kuukauden ensimmäisen treenipäivän paras tulos.
    results: [{ date: 'VVVV-KK-PP', max: teoreettinen maksimi }] missä järjestyksessä tahansa. */
function monthlyGrowth(results, month) {
  const between = (from, to) => results.filter((r) => r.date >= from && r.date < to);
  const best = (list) => Math.max(...list.map((r) => r.max));
  const current = between(month, monthStart(month, 1));
  if (current.length === 0) return null;
  const before = between(monthStart(month, -CHALLENGE.baseMonths), month);
  const firstDay = current.reduce((first, r) => (r.date < first ? r.date : first), current[0].date);
  const base = best(before.length > 0 ? before : current.filter((r) => r.date === firstDay));
  const growth = Math.round((best(current) / base - 1) * 1000) / 10;
  return Math.min(CHALLENGE.maxGrowth, Math.max(0, growth));
}

/** Haasteen järjestys. Tasatuloksessa sija on sama. rows: [{ growth, … }], growth null = ei mukana. */
function rankChallenge(rows) {
  const sorted = rows.filter((r) => (r.growth ?? null) !== null).sort((a, b) => b.growth - a.growth);
  return sorted.map((r) => ({ ...r, rank: 1 + sorted.findIndex((other) => other.growth === r.growth) }));
}

/** Voittajat, tai tyhjä lista, jos osallistujia oli alle kaksi tai kukaan ei kehittynyt. */
function challengeWinners(rows) {
  const ranked = rankChallenge(rows);
  return ranked.length < 2 || ranked[0].growth === 0 ? [] : ranked.filter((r) => r.rank === 1);
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { monthStart, monthlyGrowth, rankChallenge, challengeWinners };
