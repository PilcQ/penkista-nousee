'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summaryBadges, summaryTexts } = require('../summary.js');

const badges = (n) => Array.from({ length: n }, (_, i) => ({ id: `b${i}`, emoji: '🔥', count: 1 }));
const summary = { total: 12345.6, lift: 92.5, max: 108, workouts: 24, streak: 6, care: 7, cardio: 1, badges: badges(12) };
const plain = (items) => items.map((item) => item.map((text) => text.replace(/\s/g, ' ')));

test('kuvassa ovat kilot, tulokset, määrät ja merkit', () => {
  const texts = summaryTexts(summary, ' Aino ');
  assert.equal(texts.value.replace(/\s/g, ' '), '12 346');
  assert.equal(texts.comparison, 'Se on 2 norsun paino 🐘');
  assert.deepEqual(plain(texts.results), [['92,5 kg', 'raskain nosto'], ['108,0 kg', 'arvioitu maksimi']]);
  assert.deepEqual(plain(texts.counts), [['24', 'treeniä'], ['6 vk', 'putki'], ['7', 'huoltoa'], ['1', 'aerobinen']]);
  assert.equal(texts.badgeTitle, '12 merkkiä');
  assert.equal(texts.name, 'Aino');
});

test('nollia ei näytetä, ja nimi näkyy vain annettuna', () => {
  const texts = summaryTexts({ ...summary, total: 600, workouts: 1, streak: 1, care: 0, cardio: 0, badges: [] });
  assert.deepEqual(plain(texts.counts), [['1', 'treeni']]);
  assert.equal(texts.comparison, '');
  assert.equal(texts.badgeTitle, '');
  assert.equal(texts.name, '');
  assert.equal(summaryTexts({ ...summary, badges: badges(1) }).badgeTitle, '1 merkki');
});

test('ylimääräiset merkit lasketaan viimeiselle paikalle', () => {
  assert.equal(summaryBadges(badges(16)).more, 0);
  assert.equal(summaryBadges(badges(16)).shown.length, 16);
  assert.equal(summaryBadges(badges(17)).more, 2);
  assert.equal(summaryBadges(badges(17)).shown.length, 15);
});
