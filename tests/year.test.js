'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recapYear, yearSummary, yearComparison, yearTexts } = require('../year.js');

const session = (date, week, extra = {}) => ({ date, week, max: 60, lift: 50, total: 500, reps: 10, ...extra });
/** Kahdeksan treenipäivää tammi- ja helmikuussa, viikko välissä. */
const regular = () => [1, 2, 3, 4, 6, 7, 8, 9].map((week, i) => session(`2026-0${i < 4 ? 1 : 2}-${10 + i}`, week, { max: 60 + i }));

test('kooste on esillä vuodenvaihteessa', () => {
  assert.equal(recapYear('2026-12-26'), null);
  assert.equal(recapYear('2026-12-27'), 2026);
  assert.equal(recapYear('2026-12-31'), 2026);
  assert.equal(recapYear('2027-01-01'), 2026);
  assert.equal(recapYear('2027-01-15'), 2026);
  assert.equal(recapYear('2027-01-16'), null);
});

test('mukana ovat vain vuoden omat treenit', () => {
  assert.equal(yearSummary([], 2026), null);
  assert.equal(yearSummary([session('2025-12-31', 1), session('2027-01-01', 1)], 2026), null);
  assert.equal(yearSummary([session('2025-12-31', 1, { lift: 200 }), session('2026-01-02', 1)], 2026).lift, 50);
});

test('vuoden luvut', () => {
  const summary = yearSummary(regular(), 2026);
  assert.deepEqual(summary.months, [4, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(summary.days, 8);
  assert.equal(summary.total, 4000);
  assert.equal(summary.streak, 4);
  assert.equal(summary.growth, 11);   // 60 → 67
  assert.equal(summary.starter, false);
});

test('saman päivän treenit ovat yksi treenipäivä, ja kehitystä verrataan ensimmäisen päivän parhaaseen', () => {
  const summary = yearSummary([session('2026-12-20', 1), session('2026-12-20', 1, { max: 80 }), session('2026-12-22', 2, { max: 80 })], 2026);
  assert.equal(summary.days, 2);
  assert.equal(summary.growth, 0);
});

test('aloittaja: vähän päiviä tai vain yksi kuukausi', () => {
  assert.equal(yearSummary(regular().slice(1), 2026).starter, true);
  const december = Array.from({ length: 9 }, (_, i) => session(`2026-12-${10 + i}`, 1));
  assert.equal(yearSummary(december, 2026).starter, true);
});

test('vertailu ei liioittele', () => {
  assert.equal(yearComparison(1499), 'Ensimmäiset kilot kasassa 💪');
  assert.equal(yearComparison(2999), 'Enemmän kuin auto painaa 🚗');
  assert.equal(yearComparison(4999), 'Se on 3 auton paino 🚗');
  assert.equal(yearComparison(9999), 'Enemmän kuin norsu painaa 🐘');
  assert.equal(yearComparison(14999), 'Se on 2 norsun paino 🐘');
});

test('aloittajan tekstit', () => {
  const texts = yearTexts(yearSummary([session('2026-12-27', 1, { lift: 37.5, reps: 1 })], 2026));
  assert.deepEqual(texts.tiles, [['1', 'treeni'], ['1', 'toisto']]);
  assert.deepEqual(texts.start, ['Tästä vuoteen 2027: 37,5 kg', 'raskain nosto tähän mennessä']);
  assert.equal(texts.name, '');
});

test('koko vuoden tekstit, ja nollakehityksen tilalla ovat toistot', () => {
  const summary = yearSummary(regular(), 2026);
  assert.deepEqual(yearTexts(summary, ' Aino ').tiles, [['8', 'treeniä'], ['4 viikkoa', 'pisin viikkoputki'], ['50 kg', 'raskain nosto'], ['+11 %', 'kehitys maksimissa']]);
  assert.equal(yearTexts(summary, ' Aino ').name, 'Aino');
  assert.equal(yearTexts(summary).start, null);
  assert.deepEqual(yearTexts({ ...summary, growth: 0 }).tiles[3], ['80', 'toistoa']);
  assert.equal(yearTexts({ ...summary, streak: 1 }).tiles[1][0], '1 viikko');
});
