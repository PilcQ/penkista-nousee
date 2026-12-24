'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BADGES, badgeProgress, badgeCodes, badgesFromCodes, newBadges, sessionBadges, birthdayStart, birthdayWindow, birthdayYears, openBirthday } = require('../badges.js');
const { birthdaySummary, birthdayTexts } = require('../birthday.js');

const START = '2026-12-24';
const at = (...parts) => new Date(...parts).getTime();   // paikallinen aika

/* ---------- Käytön aloitus ---------- */

test('käyttö alkaa ensimmäisestä tallennuksesta, ei treenin päivästä eikä järjestyksestä', () => {
  assert.equal(birthdayStart([at(2027, 0, 5, 12), at(2026, 11, 24, 23, 59), at(2027, 3, 1)]), START);
});

test('puuttuva tallennushetki ja ennen julkaisua oleva kello eivät kelpaa aloitukseksi', () => {
  assert.equal(birthdayStart([0, at(2020, 0, 1), at(2027, 0, 5, 12)]), '2027-01-05');
  assert.equal(birthdayStart([0]), null);
  assert.equal(birthdayStart([]), null);
});

/* ---------- Synttäriviikko ---------- */

test('synttäriviikko on synttäripäivä ja kuusi seuraavaa päivää', () => {
  assert.deepEqual(birthdayWindow(START, '2027-01-10'), { years: 1, from: '2027-12-24', to: '2027-12-30' });
  assert.deepEqual(['2027-12-23', '2027-12-24', '2027-12-30', '2027-12-31'].map((d) => birthdayYears(START, d)), [null, 1, 1, null]);
  assert.equal(birthdayYears(START, '2029-12-26'), 3);
});

test('ohi menneen viikon jälkeen seuraava on vuoden päästä', () => {
  assert.deepEqual(birthdayWindow(START, '2027-12-31'), { years: 2, from: '2028-12-24', to: '2028-12-30' });
});

test('aloituspäivänä, sen viikolla ja sitä ennen ei ole synttäreitä', () => {
  for (const date of ['2025-12-24', '2026-12-24', '2026-12-28']) assert.equal(birthdayYears(START, date), null, date);
  assert.equal(birthdayWindow(START, '2020-01-01').from, '2027-12-24');
});

test('vuodenvaihteen yli jatkuva viikko kuuluu oikeaan vuoteen', () => {
  assert.equal(birthdayYears('2026-12-29', '2028-01-04'), 1);
  assert.equal(birthdayYears('2026-12-29', '2028-01-05'), null);
});

test('karkauspäivänä aloittaneen vuosi täyttyy 1.3., karkausvuonna 29.2.', () => {
  assert.deepEqual(birthdayWindow('2028-02-29', '2028-06-01'), { years: 1, from: '2029-03-01', to: '2029-03-07' });
  assert.deepEqual(birthdayWindow('2028-02-29', '2032-01-01'), { years: 4, from: '2032-02-29', to: '2032-03-06' });
});

test('ilman aloituspäivää ei ole synttäreitä', () => {
  assert.equal(birthdayYears(null, '2027-12-24'), null);
  assert.equal(openBirthday(badgeProgress([]), null, '2027-12-24'), null);
});

/* ---------- Merkki ---------- */

const progress = (...dates) => badgeProgress(dates.map((date, i) => ({
  id: `${date}/${i}`, date, week: 1, max: 30, total: 1, bodyWeight: null, birthday: birthdayYears(START, date) })));
const cake = (...dates) => progress(...dates).find((b) => b.id === 'birthday');

test('merkin saa synttäriviikon ensimmäisestä treenistä, kerran vuodessa', () => {
  assert.equal(BADGES.filter((b) => b.kind === 'birthday').length, 1);
  assert.equal(cake('2026-12-24', '2027-12-23', '2027-12-31').count, 0);
  assert.deepEqual(cake('2027-12-25', '2027-12-25', '2027-12-30').dates, ['2027-12-25']);
  assert.equal(cake('2027-12-25', '2028-12-24').count, 2);
});

test('numero kertoo vuodet, vaikka synttäreitä olisi jäänyt väliin', () => {
  const before = progress('2027-12-24');
  const after = progress('2027-12-24', '2029-12-30');
  const badge = after.find((b) => b.id === 'birthday');
  assert.equal(badge.count, 3);
  assert.deepEqual(newBadges(before, after).map((b) => [b.id, b.count]), [['birthday', 3]]);
  assert.deepEqual([...sessionBadges(after)].map(([, badges]) => badges.map((b) => b.count)), [[1], [3]]);
  assert.deepEqual(badgesFromCodes(badgeCodes([badge])).map((b) => [b.id, b.count]), [['birthday', 3]]);
});

test('synttäriviikolla muistutetaan, kunnes merkki on saatu', () => {
  const open = (today, ...dates) => openBirthday(progress(...dates), START, today);
  assert.equal(open('2027-12-23'), null);
  assert.deepEqual(open('2027-12-24', '2027-12-20'), { years: 1, from: '2027-12-24', to: '2027-12-30' });
  assert.equal(open('2027-12-30').years, 1);
  assert.equal(open('2027-12-31'), null);
  assert.equal(open('2027-12-26', '2027-12-25'), null);
  assert.equal(open('2028-12-24', '2027-12-25').years, 2);
});

/* ---------- Yhteenveto ---------- */

const row = (date, max, total = 500, reps = 10) => ({ date, max, total, reps });

test('yhteenvedossa ovat treenit käytön aloituksesta merkin päivään', () => {
  const rows = [row('2026-01-01', 90), row('2026-12-24', 60), row('2026-12-24', 62), row('2027-06-01', 75.5), row('2027-12-25', 70), row('2027-12-29', 99)];
  assert.deepEqual(birthdaySummary(rows, START, { count: 1, date: '2027-12-25' }), { years: 1, days: 3, total: 2000, reps: 40, gain: 13.5, care: 0, cardio: 0 });
});

test('huollot ja aerobiset lasketaan samalta ajalta', () => {
  const days = ['2026-12-23', '2026-12-24', '2027-05-01', '2027-12-25', '2027-12-26'];
  const { care, cardio } = birthdaySummary([row('2026-12-24', 60)], START, { count: 1, date: '2027-12-25' }, days, days.slice(3));
  assert.deepEqual([care, cardio], [3, 1]);
});

const summary = { years: 1, days: 96, total: 280000.4, reps: 4000, gain: 12, care: 0, cardio: 0 };
const plain = (text) => text.replace(/\s/g, ' ');

test('yhteenveto lauseena', () => {
  assert.equal(plain(birthdayTexts(summary).sentence), '1 vuosi, 96 treeniä, 280 000 kg nostettu ja arvioitu maksimi +12 kg');
  assert.equal(plain(birthdayTexts({ ...summary, years: 3, days: 1, gain: 0 }).sentence), '3 vuotta, 1 treeni ja 280 000 kg nostettu');
});

test('huollot ja aerobiset ovat lauseessa ja kuvassa, jos niitä on', () => {
  const both = birthdayTexts({ ...summary, care: 40, cardio: 1 });
  assert.equal(plain(both.sentence), '1 vuosi, 96 treeniä, 40 välipäivän huoltoa, 1 aerobinen, 280 000 kg nostettu ja arvioitu maksimi +12 kg');
  assert.deepEqual(both.tiles.slice(2), [['40', 'välipäivän huoltoa'], ['1', 'aerobinen']]);
  assert.deepEqual(birthdayTexts({ ...summary, care: 1 }).tiles.slice(2), [['1', 'välipäivän huolto']]);
  assert.deepEqual(birthdayTexts({ ...summary, cardio: 25 }).tiles.slice(2), [['25', 'aerobista']]);
  assert.equal(birthdayTexts(summary).tiles.length, 2);
});

test('kuvassa nollakehityksen tilalla ovat toistot, ja nimi näkyy vain annettuna', () => {
  const tiles = (s) => birthdayTexts(s).tiles.map((tile) => tile.map(plain));
  assert.deepEqual(tiles(summary), [['96', 'treeniä'], ['+12 kg', 'arvioitu maksimi']]);
  assert.deepEqual(tiles({ ...summary, gain: 0 })[1], ['4 000', 'toistoa']);
  assert.equal(birthdayTexts(summary).name, '');
  assert.equal(birthdayTexts(summary, ' Aino ').name, 'Aino');
  assert.equal(birthdayTexts(summary).time, '1 vuosi täynnä');
});
