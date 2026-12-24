'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { liftRecord } = require('../records.js');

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
