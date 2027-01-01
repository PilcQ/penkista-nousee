'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { notifyState, shouldAskNow, keyBytes } = require('../notify.js');
const { pushNotification } = require('../sw.js');
const { BADGES, isoDay, holidayWindow } = require('../badges.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const phone = { supported: true, platform: 'android', installed: false, signedIn: true, ready: true, permission: 'default', subscribed: false };

test('kortti kertoo, miksi ilmoituksia ei saa päälle', () => {
  assert.equal(notifyState(phone), 'off');
  assert.equal(notifyState({ ...phone, permission: 'granted', subscribed: true }), 'on');
  assert.equal(notifyState({ ...phone, permission: 'denied', subscribed: true }), 'denied');
  assert.equal(notifyState({ ...phone, signedIn: false }), 'signed-out');
  assert.equal(notifyState({ ...phone, ready: false }), null);
  assert.equal(notifyState({ ...phone, supported: false }), 'unsupported');
  assert.equal(notifyState({ ...phone, supported: false, platform: 'ios' }), 'install');
  assert.equal(notifyState({ ...phone, supported: false, platform: 'ios', installed: true }), 'old-ios');
});

test('lupa kysytään kerran eikä lainkaan, jos ilmoitukset on otettu pois', () => {
  assert.equal(shouldAskNow('off', {}), true);
  assert.equal(shouldAskNow('off', { asked: true }), false);
  assert.equal(shouldAskNow('off', { off: true }), false);
  for (const state of ['on', 'denied', 'signed-out', 'install', null]) assert.equal(shouldAskNow(state, {}), false);
});

test('palvelimen avain muutetaan tavuiksi', () => {
  assert.deepEqual([...keyBytes('-_8B')], [251, 255, 1]);
});

test('ilmoitus näytetään myös rikkinäisestä viestistä, ja se avaa vain oman välilehden', () => {
  const { title, options } = pushNotification('{"title":"Aada tsemppaa","body":"x","url":"#kaverit","tag":"a"}');
  assert.deepEqual([title, options.body, options.data.url, options.tag], ['Aada tsemppaa', 'x', '#kaverit', 'a']);
  for (const text of ['', 'ei jsonia', 'null', '{"url":"https://example.com"}']) {
    const fallback = pushNotification(text);
    assert.ok(fallback.title && fallback.options.body);
    assert.equal(fallback.options.data.url, '#treenit');
  }
  assert.ok(fs.existsSync(path.join(__dirname, '..', options.icon)) && fs.existsSync(path.join(__dirname, '..', options.badge)));
});

test('merkkipäivät ovat palvelimella samat kuin sovelluksessa', () => {
  // Voimassa on uusin migraatio, joka luo funktion badge_days.
  const folder = path.join(__dirname, '..', 'supabase/migrations');
  const latest = fs.readdirSync(folder).sort().filter((file) => read(`supabase/migrations/${file}`).includes('function penkki.badge_days')).pop();
  const sql = read(`supabase/migrations/${latest}`);
  const days = BADGES.filter((b) => b.kind === 'holiday' || b.kind === 'theme');
  assert.equal([...sql.matchAll(/^    \('[^']+', '[^']+', (make_date|easter|midsummer)/gm)].length, days.length);
  for (const { id, name, emoji } of days) {
    const row = sql.split('\n').find((line) => line.includes(`('${name.replaceAll('\u00ad', '')}', '${emoji}', `));
    assert.ok(row, name);
    const [, month, day, before, after] = /(?:make_date\(p_year, (\d+), (\d+)\)|easter|midsummer), (\d), (\d)\)/.exec(row);
    if (!month) continue;   // pääsiäisen ja juhannuksen testaa tests/penkki_push.sql
    const { from, to } = holidayWindow(id, '2027-01-10');
    const year = Number(to.slice(0, 4));
    assert.deepEqual([from, to], [isoDay(year, month, day - before), isoDay(year, month, Number(day) + Number(after))], name);
  }
});

test('selaimen vastausta ei odoteta loputtomiin', async () => {
  const { withTimeout } = require('../notify.js');
  await assert.rejects(withTimeout(new Promise(() => {}), 10), /Ei vastausta/);
  assert.equal(await withTimeout(Promise.resolve(5), 10), 5);
});
