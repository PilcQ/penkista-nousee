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
  for (const file of ['app.js', 'guide.js', 'care.js', 'beginner.js', 'technique.js', 'history.js', 'install.js', 'year.js', 'birthday.js', 'summary.js', 'card.js', 'update.js']) {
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

test('maksimilla on yksi nimi: 1RM mainitaan vain sen selityksessä', () => {
  const visible = (file) => read(file).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
  const files = ['index.html', 'tietosuoja.html', 'manifest.webmanifest', ...fs.readdirSync(path.join(__dirname, '..')).filter((f) => f.endsWith('.js'))];
  for (const file of files) assert.doesNotMatch(visible(file), /teoreetti|nyky(inen|isen|istä|isestä) maksimi/i, file);
  const mentions = files.flatMap((file) => [...visible(file).matchAll(/.*1RM.*/g)].map((m) => m[0].trim()));
  assert.equal(mentions.length, 1, mentions.join('\n'));
  assert.match(mentions[0], /Arvioitu maksimi eli 1RM on paino/);
});

test('vieritettävissä ikkunoissa on aina näkyvä sulkurasti', () => {
  const dialogs = [...html.matchAll(/<dialog id="(\w+)-dialog" class="dialog (?:edit|card)-dialog"[\s\S]*?<\/dialog>/g)];
  assert.ok(dialogs.length >= 4);
  for (const [dialog, name] of dialogs) {
    assert.match(dialog, new RegExp(`class="dialog-head">\\s*<h2[^\\n]*\\s*<button type="button" id="${name}-close"[^>]*aria-label="Sulje"`), name);
  }
  assert.match(read('style.css'), /\.dialog-head \{ position: sticky; top: 0;/);
});
