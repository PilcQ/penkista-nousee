'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { periodSums } = require('../periods.js');

const items = (...rows) => rows.map(([date, value]) => ({ date, value }));

test('viikko, kuukausi ja vuosi lasketaan kalenterin mukaan', () => {
  const rows = items(['2025-12-31', 1], ['2026-01-01', 10], ['2026-11-30', 100], ['2026-12-01', 1000], ['2026-12-20', 10000], ['2026-12-21', 100000], ['2026-12-24', 1000000]);
  assert.deepEqual(periodSums(rows, '2026-12-21', '2026-12-24'), { week: 1100000, month: 1111000, year: 1111110 });
});

test('vuodenvaihteessa viikko jatkuu edellisestä vuodesta, kuukausi ja vuosi alkavat alusta', () => {
  assert.deepEqual(periodSums(items(['2026-12-29', 500], ['2027-01-01', 300]), '2026-12-28', '2027-01-02'), { week: 800, month: 300, year: 300 });
});

test('tuleva päivä ei ole mukana, ja tyhjästä tulee nolla', () => {
  assert.deepEqual(periodSums(items(['2026-12-25', 500]), '2026-12-21', '2026-12-24'), { week: 0, month: 0, year: 0 });
  assert.deepEqual(periodSums([], '2026-12-21', '2026-12-24'), { week: 0, month: 0, year: 0 });
});
