'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { usersText, weeklyUsers } = require('../users.js');

const memory = () => {
  const items = new Map();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
};
const server = (count, calls = []) => async (url, init) => {
  calls.push(JSON.parse(init.body).p_device);
  return { ok: true, json: async () => count };
};
const offline = async () => { throw new Error('ei verkkoa'); };
const DAY1 = new Date('2026-12-24T12:00:00Z');
const DAY2 = new Date('2026-12-25T12:00:00Z');

test('teksti taipuu yksikössä ja monikossa', () => {
  assert.equal(usersText(1), '≈ 1 käyttäjä viimeisen 7 päivän aikana');
  assert.equal(usersText(12), '≈ 12 käyttäjää viimeisen 7 päivän aikana');
});

test('käynti kirjataan kerran päivässä samalla tunnisteella', async () => {
  const storage = memory();
  const calls = [];
  assert.equal(await weeklyUsers(storage, server(3, calls), DAY1), 3);
  assert.equal(await weeklyUsers(storage, server(9, calls), DAY1), 3);
  assert.equal(await weeklyUsers(storage, server(4, calls), DAY2), 4);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
});

test('päivä vaihtuu Suomen ajan mukaan', async () => {
  const storage = memory();
  await weeklyUsers(storage, server(3), new Date('2026-12-24T21:59:00Z'));
  assert.equal(await weeklyUsers(storage, server(4), new Date('2026-12-24T22:01:00Z')), 4);
});

test('ilman verkkoa näytetään edellinen luku tai ei mitään', async () => {
  const storage = memory();
  assert.equal(await weeklyUsers(storage, offline, DAY1), null);
  await weeklyUsers(storage, server(5), DAY1);
  assert.equal(await weeklyUsers(storage, offline, DAY2), 5);
});

test('ilman tallennustilaa käyntiä ei kirjata', async () => {
  const calls = [];
  assert.equal(await weeklyUsers(null, server(5, calls), DAY1), null);
  assert.equal(calls.length, 0);
});
