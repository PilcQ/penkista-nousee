'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isCareDay, CARE_PROGRAMS, CARE_EXTRA, careProgram, careLabel, CARDIO_TYPES } = require('../care.js');

test('huoltoa ehdotetaan treenittöminä päivinä viikon ajan treenistä', () => {
  assert.equal(isCareDay('2026-12-23', '2026-12-24'), true);
  assert.equal(isCareDay('2026-12-23', '2026-12-30'), true);
  assert.equal(isCareDay('2026-12-23', '2026-12-31'), false);
  assert.equal(isCareDay('2026-12-28', '2027-01-02'), true, 'vuodenvaihteen yli');
});

test('treenipäivänä huoltoa ei ehdoteta', () => {
  assert.equal(isCareDay('2026-12-24', '2026-12-24'), false);
});

const names = (done, today) => careProgram(done, today).map((m) => m.id);
const programs = CARE_PROGRAMS.map((moves) => moves.map((m) => m.id));

test('ohjelma vaihtuu, kun huolto on tehty, ja alkaa kolmen jälkeen alusta', () => {
  assert.deepEqual(names([], '2026-12-24'), programs[0]);
  assert.deepEqual(names(['2026-12-24'], '2026-12-26'), programs[1]);
  assert.deepEqual(names(['2026-12-24', '2026-12-26'], '2026-12-28'), programs[2]);
  assert.deepEqual(names(['2026-12-24', '2026-12-26', '2026-12-28'], '2026-12-30'), programs[0]);
});

test('väliin jäänyt päivä ei vaihda ohjelmaa', () => {
  assert.deepEqual(names(['2026-12-24'], '2027-01-20'), programs[1]);
});

test('tänään tehty huolto näyttää vielä saman ohjelman', () => {
  assert.deepEqual(names(['2026-12-24'], '2026-12-24'), programs[0]);
});

test('ohjelmissa on kolme liikettä, eikä sama liike toistu niissä', () => {
  assert.deepEqual(programs.map((moves) => moves.length), [3, 3, 3]);
  assert.equal(new Set([...programs.flat(), CARE_EXTRA.id]).size, 10);
});

test('jokaisella liikkeellä on määrä, ohje ja piirros', () => {
  for (const { id, name, amount, tip, drawing } of [...CARE_PROGRAMS.flat(), CARE_EXTRA]) {
    assert.ok(id && name && amount && tip, id);
    assert.match(drawing, /<path/, id);
  }
});

test('kortin rivi kertoo, mikä on tehty ja mitä on jäljellä', () => {
  assert.equal(careLabel(false, false), 'Välipäivän huolto, noin 5 min');
  assert.equal(careLabel(true, false), 'Välipäivän huolto tehty ✓');
  assert.equal(careLabel(false, true), 'Aerobinen tehty ✓ Huolto, noin 5 min');
  assert.equal(careLabel(true, true), 'Huolto ja aerobinen tehty ✓');
});

test('lajeilla on nimi ja ohje, ja jo tallennetut tunnisteet säilyvät', () => {
  for (const [id, { name, tip }] of Object.entries(CARDIO_TYPES)) assert.ok(name && tip && id.length <= 20, id);
  for (const id of ['walk', 'bike', 'swim', 'ski', 'alpine', 'orienteering', 'other']) assert.ok(CARDIO_TYPES[id], id);
  assert.equal(Object.keys(CARDIO_TYPES).length, 13);
  assert.equal(Object.keys(CARDIO_TYPES).at(-1), 'other', 'Muu on viimeisenä');
});
