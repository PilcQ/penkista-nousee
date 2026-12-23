'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalCdf, populationModel, populationShare } = require('../population.js');

test('normaalijakauman kertymä vastaa taulukkoarvoja', () => {
  for (const [z, p] of [[0, 0.5], [1, 0.841345], [-1.96, 0.024998], [2.5, 0.99379]]) {
    assert.ok(Math.abs(normalCdf(z) - p) < 1e-5, `z = ${z}`);
  }
});

test('ikärajat: pojat 12, tytöt 13, yläraja 64', () => {
  for (const [sex, age, known] of [['male', 11, false], ['male', 12, true], ['female', 12, false], ['female', 13, true],
    ['male', 17, true], ['male', 18, true], ['female', 64, true], ['female', 65, false]]) {
    assert.equal(populationModel(sex, age) !== null, known, `${sex} ${age}`);
    assert.equal(populationShare({ sex, age, ratio: 0.6 }) !== null, known, `${sex} ${age}`);
  }
});

test('nuorten arvio osuu mitattujen ryhmien keskitulosten lähelle', () => {
  const mid = (sex, age, ratio) => populationShare({ sex, age, ratio }).mid;
  // Voimaa harjoittelemattomat 14-vuotiaat ovat keskitasoa, urheilevat sen yläpuolella mutta eivät huipulla.
  for (const [value, low, high] of [[mid('male', 14, 0.58), 25, 60], [mid('female', 14, 0.50), 30, 65],
    [mid('male', 14, 0.70), 50, 90], [mid('female', 16, 0.64), 60, 95]]) {
    assert.ok(value > low && value < high, String(value));
  }
});

test('arvio kasvaa tuloksen mukana ja pysyy välin sisällä', () => {
  for (const sex of ['male', 'female']) {
    for (const age of [14, 17, 25, 45, 60]) {
      let previous = 0;
      for (let ratio = 0.2; ratio < 2.5; ratio += 0.1) {
        const { low, mid, high } = populationShare({ sex, age, ratio });
        assert.ok(low >= 0 && low <= mid && mid <= high && high <= 100);
        assert.ok(mid >= previous);
        previous = mid;
      }
    }
  }
});

test('sama tulos on vanhemmalla harvinaisempi', () => {
  const mid = (age) => populationShare({ sex: 'male', age, ratio: 1 }).mid;
  assert.ok(mid(30) < mid(45) && mid(45) < mid(60));
});

test('arvio ei hyppää vuodesta toiseen', () => {
  for (const [sex, first] of [['male', 12], ['female', 13]]) {
    for (const ratio of [0.5, 0.75, 1, 1.25]) {
      for (let age = first; age < 64; age += 1) {
        const change = populationShare({ sex, age: age + 1, ratio }).mid - populationShare({ sex, age, ratio }).mid;
        // Pojilla murrosikä nostaa vertailutasoa nopeasti, aikuisilla muutos on hidas.
        assert.ok(Math.abs(change) < (age < 18 ? 20 : 8), `${sex} ${age} ${ratio}: ${change}`);
      }
    }
  }
});

test('ilman tulosta tai sukupuolta ei arvioida', () => {
  assert.equal(populationShare({ sex: 'male', age: 30, ratio: 0 }), null);
  assert.equal(populationShare({ sex: null, age: 30, ratio: 1 }), null);
});
