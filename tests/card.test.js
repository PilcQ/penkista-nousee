'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { platesPerSide, cardTexts } = require('../card.js');

test('levyt vastaavat tangon painoa', () => {
  assert.deepEqual(platesPerSide(20), []);
  assert.deepEqual(platesPerSide(62.5), [20, 1.25]);
  assert.deepEqual(platesPerSide(100), [25, 15]);
  for (let weight = 20; weight <= 250; weight += 2.5) {
    assert.equal(20 + 2 * platesPerSide(weight).reduce((a, b) => a + b, 0), weight);
  }
});

const lift = { metric: 'lift', value: 102.5, set: { weight: 102.5, reps: 1 }, previous: 100, isNew: true };

test('uusi raskain nosto kertoo parannuksen', () => {
  const texts = cardTexts(lift);
  assert.equal(texts.badge, 'Uusi ennätys! 🔥');
  assert.equal(texts.value, '102,5');
  assert.equal(texts.basis, '1 toisto');
  assert.equal(texts.gain, '+2,5 kg edelliseen ennätykseen');
});

test('laskettu maksimi ei näytä nostetulta painolta', () => {
  const texts = cardTexts({ metric: 'max', value: 120, set: { weight: 100, reps: 6 }, previous: null, isNew: true });
  assert.equal(texts.title, 'Teoreettinen maksimi');
  assert.equal(texts.value, '120,0');
  assert.equal(texts.basis, 'Laskettu: 100 kg × 6 toistoa');
  assert.equal(texts.gain, '');
});

test('vanha ennätys ei ole uusi, ja nimi näkyy vain annettuna', () => {
  const texts = cardTexts({ ...lift, isNew: false });
  assert.equal(texts.badge, 'Oma ennätys 🏆');
  assert.equal(texts.gain, '');
  assert.equal(texts.name, '');
  assert.equal(cardTexts({ ...lift, name: ' Aino ' }).name, 'Aino');
});
