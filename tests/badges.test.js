'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BADGES, weekStreak, badgeProgress, newBadges, needsSpotter } = require('../badges.js');

const session = (week, values = {}) => ({ date: `v${week}`, week, max: 30, total: 100, bodyWeight: null, ...values });
const earned = (sessions) => badgeProgress(sessions).filter((b) => b.date !== null).map((b) => b.id);

test('putki laskee peräkkäiset viikot, ja saman viikon treenit ovat yksi viikko', () => {
  assert.deepEqual(weekStreak([10, 10, 11, 12], 12), { current: 3, longest: 3, doneThisWeek: true });
});

test('kesken oleva viikko ei katkaise putkea, mutta väliin jäänyt katkaisee', () => {
  assert.deepEqual(weekStreak([10, 11], 12), { current: 2, longest: 2, doneThisWeek: false });
  assert.deepEqual(weekStreak([10, 11], 13), { current: 0, longest: 2, doneThisWeek: false });
});

test('uusi putki alkaa tauon jälkeen ja pisin säilyy', () => {
  assert.deepEqual(weekStreak([1, 2, 3, 7], 7), { current: 1, longest: 3, doneThisWeek: true });
});

test('ilman treenejä putkea ei ole, eikä tuleva viikko laske', () => {
  assert.deepEqual(weekStreak([], 5), { current: 0, longest: 0, doneThisWeek: false });
  assert.deepEqual(weekStreak([4, 6], 5), { current: 1, longest: 1, doneThisWeek: false });
});

test('ilman treenejä ei ole merkkejä', () => {
  assert.equal(badgeProgress([]).length, BADGES.length);
  assert.deepEqual(earned([]), []);
});

test('painorajan saa teoreettisella maksimilla, ja päivä on ensimmäinen kerta', () => {
  const badges = badgeProgress([session(1), session(2, { max: 60 }), session(3, { max: 70 })]);
  assert.equal(badges.find((b) => b.id === 'kg60').date, 'v2');
  assert.equal(badges.find((b) => b.id === 'kg80').date, null);
});

test('merkki säilyy, vaikka oma paino myöhemmin nousee', () => {
  assert.ok(earned([session(1, { max: 60, bodyWeight: 60 }), session(2, { max: 60, bodyWeight: 65 })]).includes('body'));
  assert.ok(!earned([session(1, { max: 60 })]).includes('body'));
});

test('kehitys verrataan ensimmäisen treenipäivän parhaaseen', () => {
  const warmup = session(1, { max: 30 });
  const first = session(1, { max: 50 });
  assert.ok(!earned([warmup, first]).includes('growth10'));
  assert.ok(!earned([warmup, first, session(2, { max: 54 })]).includes('growth10'));
  assert.ok(earned([warmup, first, session(2, { max: 55 })]).includes('growth10'));
});

test('neljä viikkoa peräkkäin tuo putkimerkin, katkennut ei', () => {
  assert.ok(earned([1, 2, 3, 4].map((w) => session(w))).includes('streak4'));
  assert.ok(!earned([1, 2, 3, 5].map((w) => session(w))).includes('streak4'));
});

test('kilot kertyvät kaikista treeneistä', () => {
  const ids = earned([session(1, { total: 3000 }), session(3, { total: 2000 })]);
  assert.ok(ids.includes('elephant'));
  assert.ok(!ids.includes('truck'));
});

test('uudet merkit ovat vain ne, joita ei vielä ollut', () => {
  const before = badgeProgress([session(1, { max: 45 })]);
  const after = badgeProgress([session(1, { max: 45 }), session(2, { max: 62 })]);
  assert.deepEqual(newBadges(before, after).map((b) => b.id), ['kg60', 'growth10', 'growth25']);
  assert.deepEqual(newBadges(after, after), []);
});

test('varmistajasta muistutetaan 90 prosentista alkaen', () => {
  assert.equal(needsSpotter(90, 100), true);
  assert.equal(needsSpotter(87.5, 100), false);
  assert.equal(needsSpotter(200, null), false);
});
