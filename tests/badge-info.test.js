'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BADGES, EVENT_BADGES, CARE_BADGES, CARDIO_BADGES, holidayWindow, holidaySpan } = require('../badges.js');
const { BADGE_INFO, badgeStatus } = require('../badge-info.js');

const all = [...BADGES, ...EVENT_BADGES, ...CARE_BADGES, ...CARDIO_BADGES];

test('jokaisella merkillä on selitys, eikä poistetuille merkeille jää sellaista', () => {
  assert.deepEqual(Object.keys(BADGE_INFO).sort(), all.map((b) => b.id).sort());
  for (const [id, { how }] of Object.entries(BADGE_INFO)) assert.ok(how.length > 10, id);
});

test('juhlien ja teemapäivien selitys kertoo saman päivän kuin sääntö', () => {
  for (const { id, kind } of BADGES) {
    if (!['holiday', 'theme'].includes(kind)) continue;
    assert.ok(BADGE_INFO[id].about, id);
    if (id === 'easter' || id === 'midsummer') continue;   // päivä vaihtuu vuosittain
    const span = holidaySpan(holidayWindow(id, '2027-01-10'));
    assert.ok(BADGE_INFO[id].how.includes(` ${span}`), `${id}: ${span}`);
  }
});

test('painon ja putken raja on selityksessä', () => {
  for (const { id, kind, target } of BADGES) {
    if (['weight', 'streak', 'growth'].includes(kind)) assert.match(BADGE_INFO[id].how, new RegExp(`\\b${target}\\b`), id);
    if (kind === 'total') assert.ok(BADGE_INFO[id].how.replace(/\s/g, '').includes(`${target}kg`), id);
  }
});

test('oma tilanne ja seuraava mahdollisuus', () => {
  const status = (id, kind, date, count, today) => badgeStatus({ id, kind, date, count }, today);
  assert.equal(status('kg40', 'weight', null, 0, '2026-12-25'), 'Et ole vielä saanut tätä.');
  assert.equal(status('streak4', 'streak', '2026-12-20', 3, '2026-12-25'), 'Saatu 3 kertaa, viimeksi 20.12.2026.');
  assert.equal(status('birthday', 'birthday', '2028-12-24', 2, '2028-12-25'), 'Saatu 24.12.2028.');
  assert.equal(status('runeberg', 'theme', null, 0, '2026-12-25'), 'Et ole vielä saanut tätä. Seuraava mahdollisuus: 5.2.2027.');
  assert.equal(status('christmas', 'holiday', null, 0, '2026-12-25'), 'Et ole vielä saanut tätä. Mahdollisuus on juuri nyt.');
  assert.equal(status('christmas', 'holiday', '2026-12-24', 1, '2026-12-25'), 'Saatu 24.12.2026. Seuraava mahdollisuus: 23.–27.12.2027.');
  assert.equal(status('independence', 'holiday', '2026-12-05', 1, '2026-12-25'), 'Saatu 5.12.2026. Seuraava mahdollisuus: 4.–8.12.2027.');
  assert.equal(status('newyear', 'holiday', null, 0, '2026-12-25'), 'Et ole vielä saanut tätä. Seuraava mahdollisuus: 30.12.–3.1.2027.');
});
