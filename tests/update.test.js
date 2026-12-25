'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isNewVersion, canReload } = require('../update.js');

const now = ['app.js?v=65', 'style.css?v=70', 'vendor/chart-4.6.3.min.js'];

test('uusi versio tunnistetaan muuttuneesta tiedostoluettelosta', () => {
  assert.equal(isNewVersion(now, [...now]), false);
  assert.equal(isNewVersion(now, ['app.js?v=66', ...now.slice(1)]), true);
  assert.equal(isNewVersion(now, [...now, 'uusi.js?v=1']), true);
  assert.equal(isNewVersion(now, now.slice(0, 2)), true);
});

test('vieras sivu, esimerkiksi salin verkon kirjautuminen, ei ole uusi versio', () => {
  assert.equal(isNewVersion(now, []), false);
  assert.equal(isNewVersion(now, ['portal.js']), false);
});

const HOUR = 3600000;
const T = 100 * HOUR;
const idle = { now: T, returnedAt: T - 500, touchedAt: 0, entryAt: 0, unsaved: false };

test('sovellus päivittyy, kun mitään ei ole kesken', () => {
  assert.equal(canReload(idle), true);
});

test('tallentamaton syöte estää päivityksen, vaikka siitä olisi kauan', () => {
  assert.equal(canReload({ ...idle, unsaved: true }), false);
});

test('päivitys odottaa, jos käyttäjä ehti jo koskea näyttöön palattuaan', () => {
  assert.equal(canReload({ ...idle, touchedAt: T - 100 }), false);
  assert.equal(canReload({ ...idle, touchedAt: T - 5000 }), true);
});

test('päivitys odottaa treenin aikana, mutta ei seuraavana päivänä', () => {
  assert.equal(canReload({ ...idle, entryAt: T - HOUR }), false);
  assert.equal(canReload({ ...idle, entryAt: T - 12 * HOUR }), true);
});

test('service worker ei vastaa versiokyselyyn muistista', () => {
  const read = (file) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', file), 'utf8');
  assert.match(read('update.js'), /fetch\('\.\/\?versio', \{ cache: 'no-store'/);
  assert.match(read('sw.js'), /url\.search === '\?versio'\) return/);
});
