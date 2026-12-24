'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isRestDay, CARE_MOVES } = require('../care.js');

test('välipäivä on treenin ja seuraavan penkkipäivän välissä', () => {
  assert.equal(isRestDay('2026-12-23', '2026-12-25', '2026-12-24'), true);
});

test('treenipäivänä huoltoa ei ehdoteta', () => {
  assert.equal(isRestDay('2026-12-24', '2026-12-26', '2026-12-24'), false);
});

test('kun seuraava penkkipäivä on tänään, huoltoa ei ehdoteta', () => {
  assert.equal(isRestDay('2026-12-22', '2026-12-24', '2026-12-24'), false);
});

test('kolme liikettä kuuluu huoltoon ja venytys on vapaaehtoinen', () => {
  assert.deepEqual(CARE_MOVES.map((m) => Boolean(m.optional)), [false, false, false, true]);
});

test('jokaisella liikkeellä on määrä, ohje ja piirros', () => {
  for (const { id, name, amount, tip, drawing } of CARE_MOVES) {
    assert.ok(id && name && amount && tip, id);
    assert.match(drawing, /<path/, id);
  }
});
