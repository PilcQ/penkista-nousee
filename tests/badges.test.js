'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BADGES, EVENT_BADGES, weekStreak, badgeProgress, eventProgress, CARE_BADGES, CARDIO_BADGES, periodProgress, badgeCodes, badgesFromCodes, newBadges, latestBadges, unseenBadges, badgeGroups, sessionBadges, needsSpotter, morningStart } = require('../badges.js');

const session = (week, values = {}) => ({ date: `v${week}`, week, max: 30, total: 100, bodyWeight: null, ...values });
const earned = (sessions) => badgeProgress(sessions).filter((b) => b.date !== null).map((b) => b.id);

test('putki laskee peräkkäiset viikot, ja saman viikon treenit ovat yksi viikko', () => {
  assert.deepEqual(weekStreak([10, 10, 11, 12], 12), { current: 3, longest: 3, doneThisWeek: true });
});

test('kesken oleva viikko ei katkaise putkea, mutta väliin jäänyt katkaisee', () => {
  assert.deepEqual(weekStreak([10, 11], 12), { current: 2, longest: 2, doneThisWeek: false });
  assert.deepEqual(weekStreak([10, 11], 13), { current: 0, longest: 2, doneThisWeek: false });
});

test('uusi putki alkaa tauon jälkeen ja pisin säilyy', () => {
  assert.deepEqual(weekStreak([1, 2, 3, 7], 7), { current: 1, longest: 3, doneThisWeek: true });
});

test('ilman treenejä putkea ei ole, eikä tuleva viikko laske', () => {
  assert.deepEqual(weekStreak([], 5), { current: 0, longest: 0, doneThisWeek: false });
  assert.deepEqual(weekStreak([4, 6], 5), { current: 1, longest: 1, doneThisWeek: false });
});

test('ilman treenejä ei ole merkkejä', () => {
  assert.equal(badgeProgress([]).length, BADGES.length);
  assert.deepEqual(earned([]), []);
});

test('painorajan saa teoreettisella maksimilla, ja päivä on ensimmäinen kerta', () => {
  const badges = badgeProgress([session(1), session(2, { max: 60 }), session(3, { max: 70 })]);
  assert.equal(badges.find((b) => b.id === 'kg60').date, 'v2');
  assert.equal(badges.find((b) => b.id === 'kg80').date, null);
});

test('merkki säilyy, vaikka oma paino myöhemmin nousee', () => {
  assert.ok(earned([session(1, { max: 60, bodyWeight: 60 }), session(2, { max: 60, bodyWeight: 65 })]).includes('body'));
  assert.ok(!earned([session(1, { max: 60 })]).includes('body'));
});

test('kehitys verrataan ensimmäisen treenipäivän parhaaseen', () => {
  const warmup = session(1, { max: 30 });
  const first = session(1, { max: 50 });
  assert.ok(!earned([warmup, first]).includes('growth10'));
  assert.ok(!earned([warmup, first, session(2, { max: 54 })]).includes('growth10'));
  assert.ok(earned([warmup, first, session(2, { max: 55 })]).includes('growth10'));
});

test('neljä viikkoa peräkkäin tuo putkimerkin, katkennut ei', () => {
  assert.ok(earned([1, 2, 3, 4].map((w) => session(w))).includes('streak4'));
  assert.ok(!earned([1, 2, 3, 5].map((w) => session(w))).includes('streak4'));
});

test('kilot kertyvät kaikista treeneistä', () => {
  const ids = earned([session(1, { total: 3000 }), session(3, { total: 2000 })]);
  assert.ok(ids.includes('elephant'));
  assert.ok(!ids.includes('truck'));
});

test('uudet merkit ovat vain ne, joita ei vielä ollut', () => {
  const before = badgeProgress([session(1, { max: 45 })]);
  const after = badgeProgress([session(1, { max: 45 }), session(2, { max: 62 })]);
  assert.deepEqual(newBadges(before, after).map((b) => b.id), ['kg60', 'growth10', 'growth25']);
  assert.deepEqual(newBadges(after, after), []);
});

test('varmistajasta muistutetaan 90 prosentista alkaen', () => {
  assert.equal(needsSpotter(90, 100), true);
  assert.equal(needsSpotter(87.5, 100), false);
  assert.equal(needsSpotter(200, null), false);
});

test('käyrällä lähekkäiset merkit yhdistyvät, ja kaukana olevat pysyvät erillään', () => {
  const day = (x, ...ids) => ({ x, badges: ids.map((id) => BADGES.find((b) => b.id === id)) });
  const groups = badgeGroups([day(0, 'kg40', 'kg60', 'body'), day(20, 'car'), day(34, 'streak4'), day(100, 'growth10', 'elephant')], 34);
  assert.deepEqual(groups.map(({ x, main, count }) => [x, main.id, count]), [[0, 'kg60', 4], [34, 'streak4', 1], [100, 'elephant', 2]]);
  assert.deepEqual(badgeGroups([], 34), []);
});

test('120 ja 140 kg ovat omat merkkinsä', () => {
  const weights = (max) => earned([session(1, { max })]).filter((id) => id.startsWith('kg'));
  assert.deepEqual(weights(139.9), ['kg40', 'kg60', 'kg80', 'kg100', 'kg120']);
  assert.deepEqual(weights(140), ['kg40', 'kg60', 'kg80', 'kg100', 'kg120', 'kg140']);
});

test('kehitysmerkin saa uudelleen, kun edellisestä merkistä on kehitytty saman verran', () => {
  const growth = (...maxes) => badgeProgress(maxes.map((max, i) => session(i + 1, { max }))).filter((b) => b.kind === 'growth');
  const [ten, quarter] = growth(100, 112, 122, 124);
  assert.deepEqual(ten.dates, ['v2', 'v4'], 'toinen lasketaan 112 kilosta: 123,2 kg');
  assert.equal(ten.count, 2);
  assert.equal(ten.date, 'v4');
  assert.equal(ten.value, 0);
  assert.equal(quarter.count, 0);
  assert.equal(growth(100, 150)[0].count, 1, 'yksi iso harppaus on yksi merkki');
  assert.deepEqual(growth(100, 111, 90, 111).map((b) => b.count), [1, 0], 'paluu samalle tasolle ei tuo merkkiä');
  assert.deepEqual(growth(100, 125, 157).map((b) => b.count), [2, 2]);
});

test('uudelleen saatu merkki on uusi, ja muut merkit saa vain kerran', () => {
  const before = [session(1, { max: 100 }), session(2, { max: 110 })];
  const after = [...before, session(3, { max: 121 })];
  assert.deepEqual(newBadges(badgeProgress(before), badgeProgress(after)).map((b) => [b.id, b.count]), [['kg120', 1], ['growth10', 2]]);
  assert.ok(badgeProgress(after).filter((b) => b.kind !== 'growth' && b.kind !== 'streak').every((b) => b.count <= 1));
});

test('tapahtumamerkit tulevat palvelimelta', () => {
  const none = eventProgress(null, 0);
  assert.equal(none.length, EVENT_BADGES.length);
  assert.ok(none.every((b) => b.date === null));
  const some = eventProgress({ friends1: { count: 1, date: '2026-12-01' }, challenge: { count: 3, date: '2026-12-02' } }, 3);
  assert.equal(some.find((b) => b.id === 'friends5').value, 3);
  assert.deepEqual(newBadges(none, some).map((b) => [b.id, b.count]), [['friends1', 1], ['challenge', 3]]);
});

test('kaverille lähtevä merkkilista palautuu samoiksi merkeiksi ilman oman painon merkkiä', () => {
  const badge = (id, count) => ({ id, count });
  const codes = badgeCodes([badge('kg40', 1), badge('body', 1), badge('growth10', 12), badge('kg60', 0), badge('challenge', 2)]);
  assert.deepEqual(codes, ['kg40', 'growth10', 'growth10x12', 'challenge', 'challengex2']);
  assert.deepEqual(badgesFromCodes(codes).map((b) => [b.id, b.count]), [['kg40', 1], ['growth10', 12], ['challenge', 2]]);
  assert.deepEqual(badgesFromCodes(undefined), []);
});

test('putkimerkin saa uudelleen aina, kun putkeen kertyy yhtä monta viikkoa lisää', () => {
  const weeks = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => session(from + i));
  const streaks = (sessions) => badgeProgress(sessions).filter((b) => b.kind === 'streak').map((b) => b.count);
  assert.deepEqual(streaks(weeks(1, 12)), [3, 1, 0]);
  assert.deepEqual(streaks(weeks(1, 26)), [6, 2, 1]);
  assert.deepEqual(streaks(weeks(1, 7)), [1, 0, 0]);
  assert.deepEqual(streaks([...weeks(1, 7), ...weeks(9, 11)]), [1, 0, 0], 'katkennut putki alkaa alusta');
  assert.deepEqual(streaks([...weeks(1, 7), ...weeks(9, 12)]), [2, 0, 0], 'ansaittu merkki säilyy');
  assert.deepEqual(streaks([...weeks(1, 4), session(4), session(4)]), [1, 0, 0], 'saman viikon treenit eivät tuo lisää');
  assert.deepEqual(badgeProgress(weeks(1, 8)).find((b) => b.id === 'streak4').dates, ['v4', 'v8']);
});

const care = (dates, today = dates.at(-1), badges = CARE_BADGES) => {
  const week = (iso) => Math.floor((Date.parse(iso) / 86400000 + 3) / 7);   // maanantaista alkava viikko
  return periodProgress(badges, dates.map((date) => ({ date, week: week(date) })), { date: today, week: week(today) });
};
const counts = (...args) => care(...args).map((b) => b.count);
const december = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `2026-12-${String(from + i).padStart(2, '0')}`);

test('ensimmäisestä huollosta saa merkin vain kerran', () => {
  assert.deepEqual(care([], '2026-12-24').map((b) => b.count), [0, 0, 0]);
  assert.deepEqual(counts(['2026-12-24']), [1, 0, 0]);
  assert.equal(care(['2026-12-24', '2026-12-31'])[0].date, '2026-12-24');
});

test('viikkomerkin saa kerran viikossa, kun kalenteriviikolla on 2 huoltoa', () => {
  assert.equal(counts(['2026-12-20', '2026-12-21'])[1], 0, 'sunnuntai ja maanantai ovat eri viikkoja');
  assert.equal(counts(['2026-12-21', '2026-12-27'])[1], 1);
  assert.equal(counts(december(21, 24))[1], 1, 'neljä huoltoa samalla viikolla on yksi merkki');
  assert.equal(counts(['2026-12-21', '2026-12-23', '2026-12-29', '2027-01-02'])[1], 2, 'viikko jatkuu vuodenvaihteen yli');
});

test('kuukausimerkin saa kerran kuukaudessa, kun kalenterikuukaudessa on 8 huoltoa', () => {
  assert.equal(counts(december(1, 7))[2], 0);
  assert.equal(counts(december(1, 8))[2], 1);
  assert.equal(counts(december(1, 25))[2], 1);
  assert.equal(counts([...december(28, 31), ...december(1, 4).map((d) => d.replace('2026-12', '2027-01'))])[2], 0);
  const january = december(1, 8).map((d) => d.replace('2026-12', '2027-01'));
  assert.equal(counts([...december(1, 8), ...january])[2], 2);
});

test('tilanne lasketaan tältä viikolta ja kuukaudelta', () => {
  assert.deepEqual(care(december(1, 3), '2026-12-24').map((b) => b.value), [3, 0, 3]);
  assert.deepEqual(care(december(1, 3), '2027-01-02').map((b) => b.value), [3, 0, 0]);
});

test('kaveri näkee huoltomerkit numeroineen', () => {
  const codes = badgeCodes(care([...december(1, 10), '2026-12-15', '2026-12-16']));
  assert.ok(codes.every((code) => /^[a-z0-9]{1,20}$/.test(code)), 'palvelin hyväksyy tunnisteet');
  assert.deepEqual(badgesFromCodes(codes).map((b) => b.count), care([...december(1, 10), '2026-12-15', '2026-12-16']).map((b) => b.count));
});

test('viimeksi saadut merkit ovat uusin ensin, saman päivän merkeistä isompi ensin', () => {
  const badges = [['kg40', '2026-12-01'], ['kg60', '2026-12-01'], ['kg80', null], ['streak4', '2026-12-20'], ['car', '2026-11-02']]
    .map(([id, date]) => ({ id, date }));
  assert.deepEqual(latestBadges(badges, 3).map((b) => b.id), ['streak4', 'kg60', 'kg40']);
  assert.deepEqual(latestBadges([{ id: 'kg40', date: null }], 3), []);
});

test('merkki on uusi, kunnes se on katsottu, ja uudelleen, kun sen saa toisen kerran', () => {
  const unseen = (badge, seen) => unseenBadges([{ id: 'streak4', ...badge }], seen, '2026-12-10').length;
  assert.equal(unseen({ date: '2026-12-20', count: 1 }, {}), 1);
  assert.equal(unseen({ date: '2026-12-20', count: 1 }, { streak4: 1 }), 0);
  assert.equal(unseen({ date: '2026-12-20', count: 2 }, { streak4: 1 }), 1);
  assert.equal(unseen({ date: '2026-12-09', count: 1 }, {}), 0, 'vanha merkki ei ole uusi uudella laitteella');
  assert.equal(unseen({ date: null, count: 0 }, {}), 0);
});

test('aerobisen merkeissä on samat rajat kuin huollossa', () => {
  const result = (dates) => care(dates, dates.at(-1), CARDIO_BADGES).map((b) => [b.id, b.count]);
  assert.deepEqual(result(['2026-12-24']), [['move1', 1], ['moveweek', 0], ['movemonth', 0]]);
  assert.deepEqual(result(december(1, 8)), [['move1', 1], ['moveweek', 2], ['movemonth', 1]]);
});

test('kaveri näkee aerobisen merkit numeroineen', () => {
  const badges = care(december(1, 8), '2026-12-08', CARDIO_BADGES);
  const codes = badgeCodes(badges);
  assert.ok(codes.every((code) => /^[a-z0-9]{1,20}$/.test(code)), 'palvelin hyväksyy tunnisteet');
  assert.deepEqual(badgesFromCodes(codes).map((b) => [b.id, b.count]), badges.map((b) => [b.id, b.count]));
});

test('merkkien tunnisteet ovat erilaiset', () => {
  const ids = [...BADGES, ...CARE_BADGES, ...CARDIO_BADGES, ...EVENT_BADGES].map((b) => b.id);
  assert.equal(new Set(ids).size, 28);
});

const at = (hours, minutes = 0, day = 24) => new Date(2026, 11, day, hours, minutes).getTime();

test('kello 4–10 tallennettu treeni on aloitettu aamulla', () => {
  assert.equal(morningStart('2026-12-24', at(3, 59)), false);
  assert.equal(morningStart('2026-12-24', at(4)), true);
  assert.equal(morningStart('2026-12-24', at(9, 59)), true);
});

test('kello 10–12 tallennetusta treenistä pitää kysyä', () => {
  assert.equal(morningStart('2026-12-24', at(10)), null);
  assert.equal(morningStart('2026-12-24', at(11, 59)), null);
  assert.equal(morningStart('2026-12-24', at(12)), false);
});

test('toiselle päivälle kirjattu treeni ei ole aamutreeni, eikä treeni ilman tallennushetkeä', () => {
  assert.equal(morningStart('2026-12-23', at(8)), false);
  assert.equal(morningStart('2026-12-23', at(11)), false);
  assert.equal(morningStart('2026-12-24', 0), false);
});

test('Aamuvirkun saa joka aamutreenistä, mutta samana päivänä vain kerran', () => {
  const bird = badgeProgress([session(1, { morning: true }), session(1, { morning: true }), session(2, { morning: false }), session(3, { morning: true })])
    .find((b) => b.id === 'morning');
  assert.deepEqual(bird.dates, ['v1', 'v3']);
  assert.equal(bird.count, 2);
  assert.equal(bird.value, 2);
});

const sessionIds = (sessions) => Object.fromEntries([...sessionBadges(badgeProgress(sessions))].map(([id, badges]) => [id, badges.map((b) => b.id)]));

test('merkki kuuluu sille treenille, joka sen toi, myös kun päivässä on kaksi treeniä', () => {
  const sameDay = { date: '2026-12-01' };
  assert.deepEqual(sessionIds([session(1, { ...sameDay, id: 'aamu', max: 40 }), session(1, { ...sameDay, id: 'ilta', max: 60 }), session(2, { id: 'seuraava' })]),
    { aamu: ['kg40'], ilta: ['kg60'] });
});

test('uudelleen saatu merkki näkyy jokaisessa treenissä järjestysnumeroineen', () => {
  const weeks = Array.from({ length: 8 }, (_, i) => session(i + 1, { id: `t${i + 1}`, total: 1 }));
  const result = sessionBadges(badgeProgress(weeks));
  assert.deepEqual([...result].map(([id, badges]) => [id, badges.map((b) => [b.id, b.count])]), [['t4', [['streak4', 1]]], ['t8', [['streak4', 2]]]]);
});

test('treeni ilman merkkejä ei ole mukana', () => {
  assert.deepEqual(sessionIds([session(1, { id: 'a' })]), {});
});

test('Aamuvirkku näkyy siinä treenissä, josta se tuli', () => {
  const sameDay = { date: '2026-12-01', morning: true };
  assert.deepEqual(sessionIds([session(1, { ...sameDay, id: 'aamu' }), session(1, { ...sameDay, id: 'toinen' })]), { aamu: ['morning'] });
});
