'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalCdf, populationGroup, populationShare } = require('../population.js');

test('normaalijakauman kertymä vastaa taulukkoarvoja', () => {
  for (const [z, p] of [[0, 0.5], [1, 0.841345], [-1.96, 0.024998], [2.5, 0.99379]]) {
    assert.ok(Math.abs(normalCdf(z) - p) < 1e-5, `z = ${z}`);
  }
});

test('ikäryhmien rajat: alle 18 ja yli 64 jäävät pois', () => {
  assert.equal(populationGroup(17), null);
  assert.equal(populationGroup(18).min, 18);
  assert.equal(populationGroup(41).min, 41);
  assert.equal(populationGroup(64).max, 64);
  assert.equal(populationGroup(65), null);
  assert.equal(populationShare({ sex: 'male', age: 15, ratio: 1 }), null);
});

test('arvio kasvaa tuloksen mukana ja pysyy välin sisällä', () => {
  for (const sex of ['male', 'female']) {
    for (const age of [25, 45, 60]) {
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
  for (const sex of ['male', 'female']) {
    for (const ratio of [0.5, 0.75, 1, 1.25]) {
      for (let age = 18; age < 64; age += 1) {
        const change = populationShare({ sex, age: age + 1, ratio }).mid - populationShare({ sex, age, ratio }).mid;
        assert.ok(Math.abs(change) < 8, `${sex} ${age} ${ratio}: ${change}`);
      }
    }
  }
});

test('ilman tulosta tai sukupuolta ei arvioida', () => {
  assert.equal(populationShare({ sex: 'male', age: 30, ratio: 0 }), null);
  assert.equal(populationShare({ sex: null, age: 30, ratio: 1 }), null);
});
