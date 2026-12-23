'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { currentMax, goalForecast } = require('../trend.js');

const TODAY = '2026-12-23';
const ago = (days) => new Date(Date.UTC(2026, 11, 23 - days)).toISOString().slice(0, 10);
const lift = (days, max, reps = 5) => ({ date: ago(days), max, reps });
/** Yksi treeni viikossa: tänään `now` kg, ja viikossa `perWeek` kg lisää. */
const weekly = (weeks, now, perWeek) => Array.from({ length: weeks }, (_, i) => lift(i * 7, now - i * perWeek));
const near = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ei ole ${expected} ± ${tolerance}`);

test('tasaiset tulokset antavat saman nykyisen maksimin', () => {
  const now = currentMax(weekly(6, 100, 0), TODAY);
  near(now.value, 100);
  assert.equal(now.days, 6);
});

test('nykyinen maksimi tarvitsee kolme treenipäivää', () => {
  assert.deepEqual(currentMax([lift(0, 100), lift(0, 101), lift(7, 99)], TODAY), { value: null, days: 2 });
});

test('yli 6 viikon takaiset ja tulevat treenit eivät vaikuta', () => {
  const sets = [lift(0, 100), lift(7, 100), lift(14, 100)];
  const now = currentMax([...sets, lift(42, 150), lift(-1, 150)], TODAY);
  near(now.value, 100);
  assert.equal(now.days, 3);
});

test('41 päivää vanha treeni on vielä mukana', () => {
  assert.equal(currentMax([lift(0, 100), lift(7, 100), lift(41, 100)], TODAY).days, 3);
});

test('tuore tulos painaa enemmän kuin vanha', () => {
  const rising = currentMax([lift(0, 110), lift(14, 100), lift(28, 100)], TODAY).value;
  const falling = currentMax([lift(0, 100), lift(14, 100), lift(28, 110)], TODAY).value;
  assert.ok(rising > falling);
  near(rising, (110 + 50 + 25) / 1.75);   // paino puolittuu kahdessa viikossa
});

test('yli 10 toiston sarja painaa puolet lyhyen sarjan painosta', () => {
  const short = [lift(14, 100), lift(28, 100)];
  near(currentMax([lift(0, 110, 11), ...short], TODAY).value, (55 + 50 + 25) / 1.25);
  near(currentMax([lift(0, 110, 10), ...short], TODAY).value, (110 + 50 + 25) / 1.75);
});

test('saman viikon kevyt päivä ei laske nykyistä maksimia', () => {
  const heavy = weekly(5, 100, 0);
  const light = [3, 10, 17].map((d) => lift(d, 75));
  near(currentMax([...heavy, ...light], TODAY).value, 100);
});

test('ennuste laskee suunnan ja ajan tavoitteeseen', () => {
  const sets = weekly(8, 95, 1);
  const forecast = goalForecast(sets, 100, TODAY);
  const current = currentMax(sets, TODAY).value;
  assert.equal(forecast.status, 'rising');
  near(forecast.perWeek, 1);
  assert.equal(forecast.daysToGoal, Math.ceil((100 - current) * 7));
});

test('ennuste tarvitsee neljä treeniviikkoa vähintään kolmen viikon ajalta', () => {
  assert.equal(goalForecast(weekly(3, 95, 1), 100, TODAY).status, 'too-few');
  assert.equal(goalForecast(weekly(4, 95, 1), 100, TODAY).status, 'rising');
});

test('kesken treenitauon ei ennusteta', () => {
  const old = weekly(8, 95, 1).map((s, i) => lift(50 + i * 7, s.max));
  assert.equal(goalForecast(old, 100, TODAY).status, 'too-few');
});

test('tasainen, vaihteleva ja laskeva suunta eivät anna tavoitepäivää', () => {
  const noisy = [100, 90, 101, 89, 100, 91].map((max, i) => lift(i * 7, max));
  assert.equal(goalForecast(weekly(8, 95, 0), 100, TODAY).status, 'flat');
  assert.equal(goalForecast(noisy, 120, TODAY).status, 'flat');
  const falling = goalForecast(weekly(8, 90, -1), 100, TODAY);
  assert.equal(falling.status, 'falling');
  assert.equal(falling.daysToGoal, null);
});

test('jo ylitetty tavoite on saavutettu', () => {
  assert.equal(goalForecast([lift(0, 101)], 100, TODAY).status, 'reached');
});

test('kesäajan vaihtuminen ei siirrä viikkorajoja', () => {
  const sets = ['2026-10-26', '2026-10-19', '2026-10-12', '2026-10-05'].map((date, i) => ({ date, reps: 5, max: 95 - i }));
  near(goalForecast(sets, 100, '2026-10-26').perWeek, 1);
});
