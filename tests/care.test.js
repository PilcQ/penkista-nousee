'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isCareDay, CARE_MOVES } = require('../care.js');

test('huoltoa ehdotetaan treenittöminä päivinä viikon ajan treenistä', () => {
  assert.equal(isCareDay('2026-12-23', '2026-12-24'), true);
  assert.equal(isCareDay('2026-12-23', '2026-12-30'), true);
  assert.equal(isCareDay('2026-12-23', '2026-12-31'), false);
  assert.equal(isCareDay('2026-12-28', '2027-01-02'), true, 'vuodenvaihteen yli');
});

test('treenipäivänä huoltoa ei ehdoteta', () => {
  assert.equal(isCareDay('2026-12-24', '2026-12-24'), false);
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
