'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SYNC_BATCH, addSessions, removeSessions, replaceSession, addCare, removeCare, addCardio, removeCardio, addMarks, removeMarks, setProfileFields, adoptState, releaseState, nextBatch, applySync } = require('../sync.js');

const defaults = () => ({
  name: '', goal: 100, sex: null, birthYear: null, bodyWeight: null, sessions: [], care: [], cardio: [],
  owner: null, seq: 0, deleted: [], unsent: [], unsentProfile: {}, skipDevice: false,
});
const w = (...ids) => ids.map((id) => ({ id }));
const ids = (state) => state.sessions.map((s) => s.id).sort();
const clean = (raw) => ({ ...defaults(), ...raw, sessions: (raw.sessions ?? []).filter(Boolean), care: raw.care ?? [], cardio: raw.cardio ?? [] });
const device = (sessions = [], own = {}) => adoptState({ ...defaults(), ...own, sessions: w(...sessions) }, 'antti', defaults());

/** Palvelin, joka noudattaa samoja sääntöjä kuin migraatio penkki_workouts.sql. */
function server() {
  let seq = 0;
  const rows = new Map();
  const profile = {};
  return ({ add, remove, profile: sent }, since) => {
    if (add.length + remove.length + Object.keys(sent).length) seq += 1;
    for (const s of add) if (!rows.has(s.id)) rows.set(s.id, { id: s.id, data: s, seq });
    for (const id of remove) if (rows.get(id)?.data !== null) rows.set(id, { id, data: null, seq });
    for (const [key, field] of Object.entries(sent)) if (!profile[key] || field.at > profile[key].at) profile[key] = field;
    const acked = new Set([...add.map((s) => s.id), ...remove]);
    return { seq, rows: [...rows.values()].filter((r) => r.seq > since || acked.has(r.id)), profile: { ...profile } };
  };
}
function sync(state, call) {
  const batch = nextBatch(state);
  return applySync(state, batch, call(batch, state.seq), clean);
}

test('kahden laitteen treenit yhdistyvät eikä yhteinen monistu', () => {
  const call = server();
  let a = sync(device(['1', '2']), call);
  const b = sync(device(['2', '3']), call);
  a = sync(a, call);
  assert.deepEqual(ids(a), ['1', '2', '3']);
  assert.deepEqual(ids(b), ['1', '2', '3']);
  assert.deepEqual(a.unsent, []);
});

test('poistettu treeni ei palaa toiselta laitteelta', () => {
  const call = server();
  let a = sync(device(['1', '2']), call);
  let b = sync(device(['1']), call);
  a = sync(removeSessions(a, ['1']), call);
  b = sync(b, call);
  assert.deepEqual(ids(b), ['2']);
  assert.deepEqual(ids(sync(a, call)), ['2']);
});

test('poiston kumoaminen palauttaa treenin molemmille laitteille', () => {
  const call = server();
  let a = sync(device(['1']), call);
  let b = sync(device(), call);
  a = sync(removeSessions(a, ['1']), call);
  a = sync(addSessions(a, w('1')), call);
  b = sync(b, call);
  assert.deepEqual(ids(a), ['1~2']);
  assert.deepEqual(ids(b), ['1~2']);
  assert.deepEqual(ids(addSessions(a, w('1'))), ['1~2'], 'sama varmuuskopio kahdesti ei monista');
  assert.deepEqual(ids(addSessions(removeSessions(a, ['1~2']), w('1'))), ['1~3']);
});

const reps = (state) => state.sessions.map((s) => s.reps);

test('muokattu treeni korvaa vanhan molemmilla laitteilla', () => {
  const call = server();
  let a = sync(device(['1', '2']), call);
  let b = sync(device(), call);
  a = sync(replaceSession(a, '1', { reps: 5 }), call);
  b = sync(b, call);
  for (const s of [a, b]) {
    assert.deepEqual(ids(s), ['1~2', '2']);
    assert.equal(s.sessions.find((x) => x.id === '1~2').reps, 5);
    assert.deepEqual(s.unsent, []);
  }
  assert.deepEqual(ids(addSessions(a, w('1'))), ['1~2', '2'], 'vanha varmuuskopio ei tuo muokkaamatonta takaisin');
});

test('kahdella laitteella ilman verkkoa muokattu treeni ei monistu', () => {
  const call = server();
  let a = sync(device(['1']), call);
  let b = sync(device(), call);
  a = replaceSession(a, '1', { reps: 5 });
  b = replaceSession(b, '1', { reps: 6 });
  a = sync(a, call);
  b = sync(b, call);
  a = sync(a, call);
  assert.deepEqual([ids(a), ids(b)], [['1~2'], ['1~2']]);
  assert.deepEqual([reps(a), reps(b)], [[5], [5]]);
});

test('ilman tiliä muokattu treeni säilyttää tunnisteensa', () => {
  const s = replaceSession(addSessions(defaults(), w('1')), '1', { reps: 5 });
  assert.deepEqual([ids(s), reps(s), s.deleted, s.unsent], [['1'], [5], [], []]);
});

test('lähetyksen aikana tehdyt muutokset eivät katoa', () => {
  const call = server();
  let a = device(['1', '2']);
  const batch = nextBatch(a);
  const answer = call(batch, 0);
  a = addSessions(removeSessions(a, ['1']), w('3'));
  a = applySync(a, batch, answer, clean);
  assert.deepEqual(ids(a), ['2', '3']);
  assert.deepEqual([...a.unsent].sort(), ['1', '3']);
  a = sync(a, call);
  assert.deepEqual(a.unsent, []);
  assert.deepEqual(ids(sync(device(), call)), ['2', '3']);
});

test('iso määrä lähtee erissä', () => {
  const call = server();
  let a = device(Array.from({ length: SYNC_BATCH + 5 }, (_, i) => `t${i}`));
  a = sync(a, call);
  assert.equal(a.unsent.length, 5);
  a = sync(a, call);
  assert.equal(a.unsent.length, 0);
  assert.equal(sync(device(), call).sessions.length, SYNC_BATCH + 5);
});

test('kuittaamaton treeni jää odottamaan', () => {
  const a = device(['1']);
  const next = applySync(a, nextBatch(a), { seq: 1, rows: [], profile: {} }, clean);
  assert.deepEqual(next.unsent, ['1']);
  assert.deepEqual(ids(next), ['1']);
});

test('tyhjä tieto ei korvaa toisella laitteella täytettyä', () => {
  for (const emptyFirst of [true, false]) {
    const call = server();
    let phone = device();
    let computer = device([], { name: 'Jukka', bodyWeight: 80, goal: 120 });
    if (emptyFirst) phone = sync(phone, call);
    computer = sync(computer, call);
    phone = sync(phone, call);
    computer = sync(computer, call);
    for (const s of [phone, computer]) assert.deepEqual([s.name, s.bodyWeight, s.goal], ['Jukka', 80, 120]);
  }
});

test('uusin muutos voittaa, ja myös tarkoituksella tyhjennetty siirtyy', () => {
  const call = server();
  let a = sync(device([], { bodyWeight: 80, sex: 'male' }), call);
  let b = sync(device(), call);
  b = sync(setProfileFields(b, { bodyWeight: 82, sex: null, goal: 100 }, 50), call);
  a = sync(a, call);
  assert.equal(a.bodyWeight, 82);
  assert.equal(a.sex, null);
  assert.deepEqual(a.unsentProfile, {});
});

test('lähetyksen aikana muutettu tieto säilyy', () => {
  const call = server();
  let a = setProfileFields(device(), { bodyWeight: 80 }, 10);
  const batch = nextBatch(a);
  const answer = call(batch, 0);
  a = applySync(setProfileFields(a, { bodyWeight: 81 }, 20), batch, answer, clean);
  assert.equal(a.bodyWeight, 81);
  assert.equal(sync(a, call).bodyWeight, 81);
});

test('ilman tiliä mitään ei merkitä lähetettäväksi', () => {
  let s = addSessions(defaults(), w('1', '2'));
  s = setProfileFields(removeSessions(s, ['1']), { name: 'Antti' }, 5);
  assert.deepEqual([s.unsent, s.deleted, s.unsentProfile], [[], [], {}]);
  assert.deepEqual(ids(s), ['2']);
  assert.deepEqual(ids(releaseState(device(['1']))), ['1']);
});

const careDates = (state) => state.care.map((c) => c.date).sort();

test('huollot siirtyvät laitteiden välillä sekoittumatta treeneihin', () => {
  const call = server();
  let a = sync(addCare(device(['1']), ['2026-12-24']), call);
  let b = sync(addCare(device(), ['2026-12-26']), call);
  a = sync(a, call);
  assert.deepEqual(careDates(a), ['2026-12-24', '2026-12-26']);
  assert.deepEqual(careDates(b), ['2026-12-24', '2026-12-26']);
  assert.deepEqual(ids(b), ['1']);
  assert.deepEqual(a.unsent, []);
});

test('perutun huollon voi merkitä uudelleen, ja peruminen siirtyy', () => {
  const call = server();
  let a = sync(addCare(device(), ['2026-12-24']), call);
  let b = sync(device(), call);
  a = sync(removeCare(a, '2026-12-24'), call);
  b = sync(b, call);
  assert.deepEqual(careDates(b), []);
  b = sync(addCare(b, ['2026-12-24']), call);
  assert.deepEqual(careDates(sync(a, call)), ['2026-12-24']);
});

test('saman päivän huolto on yksi, vaikka sen merkitsee kahdesti tai kahdella laitteella', () => {
  const call = server();
  let a = sync(addCare(addCare(device(), ['2026-12-24']), ['2026-12-24']), call);
  const b = sync(addCare(device(), ['2026-12-24']), call);
  a = sync(a, call);
  assert.deepEqual(careDates(a), ['2026-12-24']);
  assert.deepEqual(careDates(b), ['2026-12-24']);
});

test('tiliin liitettäessä laitteen huollot lähtevät mukaan', () => {
  const attached = adoptState(addCare(defaults(), ['2026-12-24']), 'antti', defaults());
  assert.equal(nextBatch(attached).add.length, 1);
});

const cardio = (state) => state.cardio.map((c) => `${c.date} ${c.type}`).sort();

test('aerobinen siirtyy laitteiden välillä sekoittumatta huoltoihin', () => {
  const call = server();
  let a = sync(addCare(addCardio(device(['1']), '2026-12-24', 'walk'), ['2026-12-24']), call);
  let b = sync(addCardio(device(), '2026-12-26', 'bike'), call);
  a = sync(a, call);
  assert.deepEqual(cardio(a), ['2026-12-24 walk', '2026-12-26 bike']);
  assert.deepEqual(cardio(b), cardio(a));
  assert.deepEqual(careDates(b), ['2026-12-24']);
  assert.deepEqual(ids(b), ['1']);
  assert.deepEqual(a.unsent, []);
});

test('perutun aerobisen voi merkitä uudelleen toisella lajilla', () => {
  const call = server();
  let a = sync(addCardio(device(), '2026-12-24', 'walk'), call);
  let b = sync(device(), call);
  a = sync(addCardio(removeCardio(a, '2026-12-24'), '2026-12-24', 'bike'), call);
  assert.deepEqual(cardio(sync(b, call)), ['2026-12-24 bike']);
  assert.deepEqual(cardio(a), ['2026-12-24 bike']);
});

test('kerran päivässä: toinen merkintä samalle päivälle ei muuta mitään', () => {
  assert.deepEqual(cardio(addCardio(addCardio(defaults(), '2026-12-24', 'walk'), '2026-12-24', 'bike')), ['2026-12-24 walk']);
});

test('merkinnät liitetään ja poistetaan yhdessä', () => {
  const from = addCardio(addCare(defaults(), ['2026-12-24']), '2026-12-25', 'other');
  const both = addMarks(addCare(device(), ['2026-12-23', '2026-12-24']), from);
  assert.deepEqual(careDates(both), ['2026-12-23', '2026-12-24']);
  assert.deepEqual(cardio(both), ['2026-12-25 other']);
  const none = removeMarks(both);
  assert.deepEqual([none.care, none.cardio], [[], []]);
  assert.equal(none.deleted.length, 3);
});

test('tallennetut kaverit näytetään vain omalle käyttäjälle, ja vanhentuneet tiedot poistetaan', () => {
  const { savedAccount } = require('../sync.js');
  const saved = { user: 'u1', day: '2026-12-31', profile: { friends_today: 2 }, friends: [{ id: 'a', lift: 90, growth: 3, growth_before: 1 }], everyone: [], invite: { token: 't' } };
  assert.equal(savedAccount(saved, 'u2', '2026-12-31'), null);
  for (const broken of [null, {}, { ...saved, friends: undefined }, { ...saved, invite: null }]) assert.equal(savedAccount(broken, 'u1', '2026-12-31'), null);
  assert.deepEqual(savedAccount(saved, 'u1', '2026-12-31'), saved);
  const next = savedAccount(saved, 'u1', '2027-01-01');
  assert.equal(next.profile.friends_today, 0);
  assert.deepEqual(next.friends, [{ id: 'a', lift: 90, growth: null, growth_before: 3 }]);
  assert.equal(savedAccount(saved, 'u1', '2027-02-01').friends[0].growth_before, null);
});
