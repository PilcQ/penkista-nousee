'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

test('jokainen tunniste on sivulla vain kerran', () => {
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});

test('koodin käyttämät tunnisteet ovat sivulla', () => {
  for (const file of ['app.js', 'guide.js', 'care.js', 'install.js', 'year.js', 'card.js']) {
    for (const [, id] of read(file).matchAll(/\$\('#([\w-]+)'\)/g)) assert.ok(ids.includes(id), `${file}: #${id}`);
  }
});

test('jokaisella välilehdellä on näkymä, ja sisäiset linkit vievät niihin', () => {
  const views = [...read('app.js').match(/const VIEWS = \[(.*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...html.matchAll(/data-view="([^"]+)"/g)].map((m) => m[1]).sort(), [...views].sort());
  for (const [, hash] of html.matchAll(/<a[^>]*href="#([^"]+)"/g)) assert.ok(views.includes(hash), hash);
});

test('huollon varoitus näkyy kaikenikäisille', () => {
  // app.js piilottaa .youth-note-ohjeet aikuisilta
  const dialog = html.slice(html.indexOf('id="care-dialog"'), html.indexOf('id="care-finish"'));
  assert.match(dialog, /Lopeta, jos olkapäähän sattuu/);
  assert.doesNotMatch(dialog, /youth-note/);
});
