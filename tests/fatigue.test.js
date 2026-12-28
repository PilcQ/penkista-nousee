'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { workoutMax } = require('../fatigue.js');

const sets = (text) => text.split(', ').map((s) => s.split('×').map(Number)).map(([weight, reps]) => ({ weight, reps }));
const near = (actual, expected, tolerance = 0.1) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ei ole ${expected} ± ${tolerance}`);

test('aiempien sarjojen väsymys nostaa arviota', () => {
  near(workoutMax(sets('20×20, 60×8, 70×8, 80×8, 90×5, 95×3, 95×2, 80×8, 60×18')), 109.5);   // paras sarja 105,0
});

test('enemmän alkusarjoja antaa suuremman arvion, kevyt lämmittely tuskin muuttaa sitä', () => {
  const light = workoutMax(sets('20×10, 60×5, 90×5'));
  near(light, 105, 0.5);
  assert.ok(workoutMax(sets('70×8, 80×8, 90×5')) > light + 1);
});

test('raskaimman painon jälkeiset kevyet sarjat eivät vaikuta', () => {
  assert.equal(workoutMax(sets('80×8, 90×5, 60×18')), workoutMax(sets('80×8, 90×5')));
});

test('yhdestä sarjasta tai raskaimmasta aloitetusta treenistä ei ole koko treenin arviota', () => {
  assert.equal(workoutMax(sets('90×5')), null);
  assert.equal(workoutMax(sets('95×3, 80×8, 60×18')), null);
});

test('arvio ei ole parasta sarjaa pienempi eikä yli 10 % suurempi', () => {
  near(workoutMax(sets('100×8, 100×6, 100×5')), 100 * (1 + 8 / 30));
  near(workoutMax(sets(Array(10).fill('60×10').join(', '))), 80 * 1.1);
  assert.ok(workoutMax(sets('20×10, 60×5, 100×1')) >= 100);
});
