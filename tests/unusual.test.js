'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { possibleMax, unusualResult, unusualFriendLift } = require('../unusual.js');

const result = (own) => unusualResult({ max: 100, previous: null, sex: null, age: null, topKg: null, ...own });

test('tavallista tulosta ei kysytä', () => {
  assert.equal(result({}), null);
  assert.equal(result({ max: 105, previous: 100 }), null);
  assert.equal(result({ max: 90, previous: 100 }), null);
});

test('iso hyppy omasta ennätyksestä kysytään', () => {
  assert.equal(result({ max: 416.7, previous: 105 }), 'jump');
  assert.equal(result({ max: 116, previous: 100 }), 'jump');
});

test('aloittelijan pienet kilot eivät ole hyppy', () => {
  assert.equal(result({ max: 40, previous: 30 }), null);
});

test('kova ensimmäinen tulos kysytään sukupuolen ja iän mukaan', () => {
  assert.equal(result({ max: 416.7 }), 'hard');
  assert.equal(result({ max: 150 }), null);
  assert.equal(result({ max: 110, sex: 'female', age: 30 }), 'hard');
  assert.equal(result({ max: 130, sex: 'male', age: 15 }), 'hard');
});

test('oma paino tarkentaa rajan', () => {
  assert.equal(result({ max: 150, sex: 'male', age: 30, topKg: 137 }), 'hard');
  assert.equal(result({ max: 200, sex: 'male', age: 30, topKg: 235 }), null);
});

test('rajan jo ylittänyttä ei kysytä joka ennätyksestä', () => {
  assert.equal(result({ max: 205, previous: 200 }), null);
});

test('kaverin nosto kysytään jaettujen painojen perusteella', () => {
  assert.equal(unusualFriendLift(250, null), 'hard');
  assert.equal(unusualFriendLift(100, null), null);
  assert.equal(unusualFriendLift(150, 100), 'jump');
  assert.equal(unusualFriendLift(105, 100), null);
  assert.equal(unusualFriendLift(205, 200), null);
});

test('mahdoton raja on 10 % yli maailmanennätyksen', () => {
  assert.ok(250 * (1 + 20 / 30) > possibleMax(null, null));
  assert.ok(355 < possibleMax(null, null));
  assert.ok(207.5 < possibleMax('female', null) && 250 > possibleMax('female', null));
  assert.ok(300 > possibleMax('male', 70) && 250.5 < possibleMax('male', 70));
  assert.equal(possibleMax('male', 200), possibleMax('male', null));
});

test('sukupuolen puuttuessa oma paino ei kiristä rajaa', () => {
  assert.equal(possibleMax(null, 50), possibleMax(null, null));
});
