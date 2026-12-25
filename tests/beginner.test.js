'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { firstWorkout, suggestBeginner, finisherWeight } = require('../workout.js');
const { viewState, showsTechniqueNews, SIMPLE_DAYS } = require('../beginner.js');

test('ensimmäinen treeni nostaa painoa, kunnes se tuntuu sopivalta', () => {
  assert.deepEqual(firstWorkout(20, []), { bar: 20, weight: 20, target: null, sets: [], left: 0, stuck: false, add: 5, lighter: null });
  const found = firstWorkout(20, ['light', 'light', 'right']);
  assert.deepEqual([found.target, found.sets, found.left], [30, [20, 25, 30], 2]);
  const done = firstWorkout(20, ['light', 'light', 'right', 'done', 'done', 'done']);
  assert.deepEqual([done.sets, done.left], [[20, 25, 30, 30, 30], 0]);
});

test('liian raskaasta palataan edelliseen painoon, eikä sarjaa kirjata', () => {
  const state = firstWorkout(20, ['light', 'light', 'heavy', 'done', 'done']);
  assert.deepEqual([state.target, state.sets, state.left], [25, [20, 25, 25, 25], 0]);
});

test('liian raskas tanko vaihtuu kevyempään ja lopuksi ohjataan muihin liikkeisiin', () => {
  assert.equal(firstWorkout(20, ['heavy']).weight, 15);
  assert.equal(firstWorkout(20, ['heavy', 'heavy', 'right']).target, 10);
  assert.equal(firstWorkout(20, ['heavy', 'heavy', 'heavy']).stuck, true);
});

test('vahva pääsee painoonsa isommin askelin, ja yläraja pitää', () => {
  assert.equal(firstWorkout(20, Array(6).fill('light')).weight, 60);
  assert.equal(firstWorkout(20, Array(40).fill('light')).target, 250);
});

const day = (weight, reps = 8, feeling = null) => ({ sets: [{ weight: 20, reps: 8 }, { weight, reps }], feelings: [feeling] });
const suggest = (days, daysOff = 2) => suggestBeginner({ days, daysOff });

test('ohjatusti aloittanut jatkaa löytyneestä painosta ja etenee hyvän treenin jälkeen', () => {
  assert.deepEqual(suggest([day(30)]), { sets: 3, reps: 8, weight: 30, why: 'same', beginner: true });
  assert.equal(suggest([day(30), day(30, 8, 'good')]).weight, 32.5);
  assert.equal(suggest([day(40, 8, 'tired')]).weight, 35);
  assert.equal(suggest([day(40)], 21).why, 'break');
});

test('vajaa sarja tai maksimikokeilu ei nosta ehdotusta', () => {
  assert.equal(suggest([day(30), { sets: [{ weight: 50, reps: 1 }], feelings: ['great'] }]).weight, 30);
  assert.equal(suggestBeginner({ days: [{ sets: [{ weight: 50, reps: 1 }], feelings: [] }], daysOff: 2 }), null);
});

test('aloittelijalle ei ehdoteta loppusarjaa uupumukseen asti', () => {
  assert.equal(finisherWeight(suggest([day(60)])), null);
  assert.equal(finisherWeight({ weight: 60, why: 'same' }), 30);
});

test('aloitustapa kysytään vain uudelta, ja neljän viikon päästä tarjotaan loput', () => {
  const view = (over) => viewState({ choice: null, sessions: 0, daysUsed: 0, ready: true, ...over });
  assert.equal(view().ask, true);
  assert.equal(view({ ready: false }).ask, false);
  assert.deepEqual(view({ sessions: 5 }), { simple: false, ask: false, settle: true, more: false });
  assert.equal(view({ choice: 'simple', sessions: 3, daysUsed: SIMPLE_DAYS - 1 }).more, false);
  assert.equal(view({ choice: 'simple', sessions: 3, daysUsed: SIMPLE_DAYS }).more, true);
  assert.deepEqual(view({ choice: 'kept', sessions: 9, daysUsed: 90 }), { simple: true, ask: false, settle: false, more: false });
});

test('uutuuskortti näkyy vain ennestään treenanneelle, kunnes se on nähty', () => {
  const news = (over) => showsTechniqueNews({ seen: false, sessions: 5, simple: false, ...over });
  assert.deepEqual([news(), news({ seen: true }), news({ sessions: 0 }), news({ simple: true })], [true, false, false, false]);
});
