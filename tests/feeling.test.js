'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { FEELINGS, NOTE_MAX, cleanFeeling, cleanNote, feelingLines } = require('../feeling.js');

test('valittavana on viisi fiilistä parhaasta huonoimpaan', () => {
  assert.deepEqual(FEELINGS.map((f) => f.emoji), ['🤩', '😊', '😐', '😴', '😖']);
});

test('tunnettu fiilis säilyy', () => {
  assert.equal(cleanFeeling('tired'), 'tired');
});

test('puuttuva tai tuntematon fiilis on null', () => {
  for (const value of [undefined, null, '', 'toString', 3, {}]) assert.equal(cleanFeeling(value), null);
});

test('muistiinpanosta siistitään välit ja rivinvaihdot', () => {
  assert.equal(cleanNote('  nukuin\n  huonosti '), 'nukuin huonosti');
});

test('puuttuva muistiinpano on tyhjä teksti', () => {
  for (const value of [undefined, null, 5, {}]) assert.equal(cleanNote(value), '');
});

test('liian pitkä muistiinpano katkaistaan rikkomatta emojia', () => {
  const note = cleanNote('a'.repeat(NOTE_MAX - 1) + '💪💪');
  assert.equal(note, 'a'.repeat(NOTE_MAX - 1));
});

test('treeni ilman fiilistä ja muistiinpanoa ei tuota rivejä', () => {
  assert.deepEqual(feelingLines({}), []);
});

test('fiilis ja muistiinpano näkyvät samalla rivillä', () => {
  assert.deepEqual(feelingLines({ feeling: 'tired', note: 'nukuin huonosti' }), ['😴 Väsynyt: nukuin huonosti']);
});

test('pelkkä fiilis tai pelkkä muistiinpano riittää', () => {
  assert.deepEqual(feelingLines({ feeling: 'great', note: '' }), ['🤩 Superhienoa']);
  assert.deepEqual(feelingLines({ feeling: null, note: 'uusi sali' }), ['uusi sali']);
});

test('pitkä muistiinpano rivittyy ja mikään sana ei katoa', () => {
  const note = 'nukuin huonosti ja olkapää oli vähän kipeä koko treenin ajan';
  const lines = feelingLines({ feeling: null, note }, 20);
  assert.ok(lines.length > 1 && lines.every((line) => line.length <= 20));
  assert.equal(lines.join(' '), note);
});

test('riviä pidempi sana katkaistaan', () => {
  assert.deepEqual(feelingLines({ note: 'a'.repeat(25) }, 10), ['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(5)]);
});
