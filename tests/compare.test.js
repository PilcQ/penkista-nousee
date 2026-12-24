'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { finnishLimits, gymLimits } = require('../compare.js');

const kgs = (limits) => limits.map((l) => Math.round(l.kg * 10) / 10);

test('suomalaisten rajat vertailupainolla ovat taulukon lukuja', () => {
  const { lifters, limits } = finnishLimits('male', 40, 85);
  assert.equal(lifters, 998);
  assert.deepEqual(kgs(limits), [109.5, 122.2, 137.0, 152.9, 167.5]);
});

test('painavamman raja on kiloina suurempi mutta omaan painoon nähden pienempi', () => {
  const [light, heavy] = [70, 110].map((w) => finnishLimits('male', 30, w).limits[2].kg);
  assert.ok(heavy > light && heavy / 110 < light / 70);
});

test('ikäryhmien reunat', () => {
  for (const age of [11, 80]) assert.equal(finnishLimits('female', age, 65), null);
  assert.equal(finnishLimits('female', 17, 65).label, '12–17-vuotiaat');
  assert.equal(finnishLimits('female', 18, 65).label, '18–35-vuotiaat');
});

test('salikävijöiden raja on luokan keskellä taulukon luku ja liukuu luokkien välissä', () => {
  assert.deepEqual(kgs(gymLimits('male', 40, 95)), [53.3, 74.0, 93.3, 114.0]);
  assert.deepEqual(kgs(gymLimits('male', 40, 100)), [53.3, 74.4, 94.2, 117.0]);
  assert.deepEqual(kgs(gymLimits('male', 40, 50)), [37.9, 46.7, 62.6, 72.0]);
  assert.deepEqual(kgs(gymLimits('male', 40, 139)), [57.5, 81.6, 106.3, 137.3]);
});

test('salikävijöistä ei ole lukuja nuorille, yli 64-vuotiaille eikä aineiston ulkopuolisille painoille', () => {
  for (const [age, weight] of [[17, 80], [65, 80], [30, 49.9], [30, 140]]) assert.equal(gymLimits('male', age, weight), null);
  assert.equal(gymLimits('female', 30, 100), null);
});

test('rajat kasvavat aina', () => {
  for (const sex of ['male', 'female']) for (let w = 50; w < 100; w += 1) {
    for (const limits of [gymLimits(sex, 30, w), finnishLimits(sex, 30, w).limits]) {
      for (let i = 1; i < limits.length; i += 1) assert.ok(limits[i].kg > limits[i - 1].kg);
    }
  }
});
