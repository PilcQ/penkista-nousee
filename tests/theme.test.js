'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { validTheme, THEME_BARS } = require('../theme.js');

const read = (file) => readFileSync(join(__dirname, '..', file), 'utf8');

test('puuttuva tai tuntematon valinta on oletus', () => {
  assert.equal(validTheme(null), 'kirkas');
  assert.equal(validTheme('toString'), 'kirkas');
  assert.equal(validTheme('neonyo'), 'neonyo');
});

test('valikossa on kaikki ulkoasut', () => {
  const values = [...read('index.html').matchAll(/name="theme" value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(values, Object.keys(THEME_BARS));
});

test('yläpalkin väri on sama kuin ulkoasun tausta', () => {
  assert.match(read('style.css'), new RegExp(`--canvas: ${THEME_BARS.kirkas}`));
  for (const name of ['neonyo', 'raakarauta']) {
    const block = read('themes.css').split(`[data-theme="${name}"] {`)[1].split('}')[0];
    assert.match(block, new RegExp(`--canvas: ${THEME_BARS[name]}`));
  }
});
