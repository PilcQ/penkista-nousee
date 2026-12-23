'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { monthStart, monthlyGrowth, rankChallenge, challengeWinners } = require('../challenge.js');

const r = (date, max) => ({ date, max });

test('kuukausi vaihtuu oikein vuoden yli', () => {
  assert.equal(monthStart('2026-12-23'), '2026-12-01');
  assert.equal(monthStart('2026-12-23', 1), '2027-01-01');
  assert.equal(monthStart('2026-01-31', -3), '2025-10-01');
});

test('kehitys lasketaan edeltävien kuukausien parhaasta', () => {
  const list = [r('2026-12-10', 105), r('2026-11-30', 100), r('2026-10-01', 98), r('2026-08-31', 140), r('2027-01-01', 150)];
  assert.equal(monthlyGrowth(list, '2026-12-01'), 5);
  assert.equal(monthlyGrowth(list, '2026-11-01'), 0);   // elokuun 140 kg on vielä vertailussa
});

test('ilman aiempia tuloksia lähtötaso on ensimmäinen treenipäivä', () => {
  assert.equal(monthlyGrowth([r('2026-12-20', 66), r('2026-12-02', 60), r('2026-12-02', 50)], '2026-12-01'), 10);
  assert.equal(monthlyGrowth([r('2026-12-02', 60)], '2026-12-01'), 0);
});

test('ilman kuukauden treenejä ei olla mukana, ja kehitys on 0–30 %', () => {
  assert.equal(monthlyGrowth([r('2026-11-02', 60)], '2026-12-01'), null);
  assert.equal(monthlyGrowth([], '2026-12-01'), null);
  assert.equal(monthlyGrowth([r('2026-11-02', 60), r('2026-12-02', 50)], '2026-12-01'), 0);
  assert.equal(monthlyGrowth([r('2026-12-01', 20), r('2026-12-02', 60)], '2026-12-01'), 30);
});

test('tasatuloksessa sija on sama', () => {
  const rows = rankChallenge([{ n: 'a', growth: 2 }, { n: 'b', growth: 5 }, { n: 'c', growth: 2 }, { n: 'd', growth: null }, { n: 'e', growth: 0 }, { n: 'f' }]);
  assert.deepEqual(rows.map((x) => [x.n, x.rank]), [['b', 1], ['a', 2], ['c', 2], ['e', 4]]);
});

test('voittaja tarvitsee vastustajan ja kehitystä', () => {
  assert.deepEqual(challengeWinners([{ growth: 5 }, { growth: null }]), []);
  assert.deepEqual(challengeWinners([{ growth: 0 }, { growth: 0 }]), []);
  assert.deepEqual(challengeWinners([{ n: 'a', growth: 5 }, { n: 'b', growth: 5 }, { n: 'c', growth: 1 }]).map((x) => x.n), ['a', 'b']);
});
