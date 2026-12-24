'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { liftRecord, recordHistory, recordLabel } = require('../records.js');

const set = (weight, reps) => ({ weight, reps });

test('ilman treenejä ei ole ennätystä', () => {
  assert.equal(liftRecord([]), null);
});

test('ensimmäinen treeni on uusi ennätys', () => {
  assert.deepEqual(liftRecord([set(60, 5)]), { index: 0, kind: 'weight' });
});

test('viimeisimmän treenin raskaampi paino on uusi ennätys, vaikka toistoja on vähemmän', () => {
  assert.deepEqual(liftRecord([set(90, 7), set(95, 1)]), { index: 1, kind: 'weight' });
});

test('sama paino ja enemmän toistoja viimeisimmässä treenissä on uusi toistoennätys', () => {
  assert.deepEqual(liftRecord([set(90, 5), set(90, 7)]), { index: 1, kind: 'reps' });
});

test('aiemmin tehty ennätys on oma ennätys, ja siitä näytetään eniten toistoja', () => {
  assert.deepEqual(liftRecord([set(90, 5), set(90, 7), set(80, 10)]), { index: 1, kind: 'own' });
});

test('sama paino ja samat toistot: ennätys pysyy ensin tehdyllä', () => {
  assert.deepEqual(liftRecord([set(90, 7), set(90, 7)]), { index: 0, kind: 'own' });
});

const lift = (id, weight, reps, max) => ({ id, set: set(weight, reps), max });
const history = (...lifts) => Object.fromEntries(recordHistory(lifts));

test('treeni pysyy tekohetkensä ennätyksenä, vaikka se on myöhemmin rikottu', () => {
  assert.deepEqual(history(lift('a', 80, 5, 93), lift('b', 85, 5, 99), lift('c', 90, 5, 105)),
    { a: { lift: 'weight', max: true }, b: { lift: 'weight', max: true }, c: { lift: 'weight', max: true } });
});

test('raskain nosto ja arvioitu maksimi ovat eri ennätykset', () => {
  assert.deepEqual(history(lift('a', 80, 8, 101), lift('b', 90, 1, 90), lift('c', 85, 8, 108)),
    { a: { lift: 'weight', max: true }, b: { lift: 'weight', max: false }, c: { lift: null, max: true } });
});

test('enemmän toistoja ennätyspainolla on toistoennätys', () => {
  assert.deepEqual(history(lift('a', 90, 4, 102), lift('b', 90, 6, 108)).b, { lift: 'reps', max: true });
});

test('tasatulos ja kevyempi treeni eivät ole ennätyksiä', () => {
  assert.deepEqual(Object.keys(history(lift('a', 90, 4, 102), lift('b', 90, 4, 102 + 1e-12), lift('c', 70, 10, 93))), ['a']);
});

test('merkinnästä selviää, mikä ennätys on kyseessä', () => {
  assert.equal(recordLabel({ lift: 'weight', max: true }), 'Uusi ennätys: nosto ja arvio');
  assert.equal(recordLabel({ lift: 'weight', max: false }), 'Uusi ennätys: nosto');
  assert.equal(recordLabel({ lift: null, max: true }), 'Uusi ennätys: arvioitu maksimi');
  assert.equal(recordLabel({ lift: 'reps', max: true }), 'Uusi ennätys: toistot ja arvio');
  assert.equal(recordLabel({ lift: 'reps', max: false }), 'Uusi toistoennätys');
});
