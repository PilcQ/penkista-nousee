'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { extraRestReason } = require('../rest.js');

/** Treenipäivä, jossa mikään ei poikkea tavallisesta. */
const day = (n, own = {}) => ({ day: n, max: 100, weight: 85, total: 2000, feelings: [], other: false, ...own });
const usual = [day(0, { max: 105, weight: 90 }), day(7), day(14)];   // vanha ennätys on ensimmäisenä päivänä
const after = (own) => extraRestReason([...usual, day(21, own)]);

test('tavallisen treenin jälkeen riittää yksi lepopäivä', () => {
  assert.equal(after({}), null);
  assert.equal(after({ feelings: ['great', 'good', 'ok'] }), null);
});

test('ensimmäinen treeni ei ole ennätys', () => {
  assert.equal(extraRestReason([day(0)]), null);
});

test('ennätys kummallakin mittarilla, tasatulos ei ole ennätys', () => {
  assert.equal(after({ max: 106 }), 'record');
  assert.equal(after({ weight: 92.5 }), 'record');
  assert.equal(after({ max: 105, weight: 90 }), null);
});

test('raskas on vähintään 20 % tavallista enemmän kiloja', () => {
  assert.equal(after({ total: 2399 }), null);
  assert.equal(after({ total: 2400 }), 'heavy');
});

test('kiloja verrataan vain, kun kaikki sarjat on kirjattu vähintään kolmena päivänä', () => {
  assert.equal(extraRestReason([...usual.slice(1), day(21, { total: 5000, max: 90 })]), null);
  assert.equal(extraRestReason([...usual.map((d) => ({ ...d, total: null })), day(21, { total: 5000 })]), null);
  assert.equal(after({ total: null }), null);
});

test('yli 6 viikon takaiset kilot eivät ole vertailussa', () => {
  assert.equal(extraRestReason([...usual, day(42, { total: 5000 })]), 'heavy');
  assert.equal(extraRestReason([...usual, day(43, { total: 5000 })]), null);
});

test('väsynyt fiilis ja muut liikkeet antavat kaksi lepopäivää', () => {
  assert.equal(after({ feelings: ['tired'] }), 'tired');
  assert.equal(after({ feelings: ['good', 'bad'] }), 'tired');
  assert.equal(after({ other: true }), 'other');
});

test('neljäs treeni 7 päivään siirtyy päivällä', () => {
  const old = day(-30, { max: 105, weight: 90 });
  assert.equal(extraRestReason([old, day(0), day(2), day(4)]), 'frequent');
  assert.equal(extraRestReason([old, day(0), day(3), day(6)]), null);
});
