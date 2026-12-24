'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { historyText, mailAddresses, historyMail, MAIL_LIMIT } = require('../history.js');

const workout = {
  date: '2026-12-03', sets: [{ weight: 80, reps: 5 }, { weight: 82.5, reps: 8 }], max: 104.5, total: 1060,
  claim: false, other: false, feeling: '😊 Hyvä fiilis', note: 'nukuin hyvin',
};
const data = {
  today: '2026-12-24', workouts: [workout], best: 104.5, heaviest: { weight: 82.5, reps: 8 }, total: 1060,
  care: ['2026-12-01', '2026-12-04'], cardio: [{ date: '2026-12-05', name: 'Kävely' }], feelings: true,
};

test('historiassa ovat yhteenveto, treenit, huollot ja aerobiset', () => {
  assert.equal(historyText(data), [
    'Penkkitreenini 24.12.2026', 'Treenejä: 1', 'Paras arvioitu maksimi: 104,5 kg', 'Raskain nosto: 82,5 kg × 8', 'Nostettu yhteensä: 1 060 kg',
    '', 'TREENIT (paino kg × toistot)',
    '', '3.12.2026', '80 × 5, 82,5 × 8', 'Arvio 104,5 kg, yhteensä 1 060 kg', '😊 Hyvä fiilis: nukuin hyvin',
    '', 'VÄLIPÄIVÄN HUOLLOT', '4.12.2026, 1.12.2026',
    '', 'AEROBISET', '5.12.2026 Kävely',
    '', 'Lähetetty Penkistä Nousee -sovelluksesta: https://www.kulppalabs.fi/penkki/',
  ].join('\n'));
});

test('fiilikset ja muistiinpanot voi jättää pois, ja tyhjät osat puuttuvat', () => {
  const text = historyText({ ...data, best: null, heaviest: null, care: [], cardio: [], feelings: false });
  assert.doesNotMatch(text, /Hyvä fiilis|nukuin|HUOLLOT|AEROBISET|Raskain|Paras|false|null/);
});

test('osoitteet: useampi, tyhjä ja virheellinen', () => {
  assert.deepEqual(mailAddresses('a@b.fi; c@d.fi'), ['a@b.fi', 'c@d.fi']);
  assert.deepEqual(mailAddresses(' '), []);
  assert.equal(mailAddresses('a@b'), null);
  assert.equal(mailAddresses('a@b.fi?bcc=x@y.fi'), null);
});

test('lyhyt historia tulee linkkiin kokonaan, pitkä kopioidaan', () => {
  const text = historyText(data);
  const short = historyMail(['a+b@c.fi'], text, MAIL_LIMIT.computer);
  assert.equal(short.long, false);
  assert.ok(short.href.startsWith('mailto:a%2Bb@c.fi?subject='));
  assert.equal(new URL(short.href).searchParams.get('body'), text.replace(/\n/g, '\r\n'));

  const long = historyMail([], historyText({ ...data, workouts: Array(300).fill(workout) }), MAIL_LIMIT.phone);
  assert.equal(long.long, true);
  assert.ok(long.href.length < 300);
});
