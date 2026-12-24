'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pageFiles, fontFiles } = require('../sw.js');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'vendor/fontit/fontit.css'), 'utf8');

test('sivu ei lataa kirjastoja eikä fontteja ulkopuolelta', () => {
  assert.deepEqual([...html.matchAll(/<(?:script|img)[^>]*src="https?:[^"]*"/g)], []);
  assert.deepEqual([...html.matchAll(/<link[^>]*rel="(?:stylesheet|preconnect|preload)"[^>]*href="https?:[^"]*"/g)], []);
});

test('ilman verkkoa tarvittavat tiedostot ovat repossa', () => {
  const files = [...pageFiles(html), ...fontFiles(css)];
  assert.ok(files.length > 25);
  for (const file of files) assert.ok(fs.existsSync(path.join(root, file.split('?')[0])), file);
});

test('omien tiedostojen osoitteessa on v-numero', () => {
  const own = pageFiles(html).filter((f) => /\.(js|css)(\?|$)/.test(f) && !/^vendor\/[^/]+\.js$/.test(f));
  for (const file of own) assert.match(file, /\?v=\d+$/);
});
