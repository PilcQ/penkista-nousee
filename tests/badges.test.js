'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isoDay, BADGES, EVENT_BADGES, weekStreak, badgeProgress, eventProgress, friendsTodayText, lastDayText, CARE_BADGES, CARDIO_BADGES, periodProgress, badgeCodes, badgesFromCodes, topBadges, newBadges, nextBadge, latestBadges, unseenBadges, badgeGroups, sessionBadges, needsSpotter, morningStart, holidayWindow, holidayDay, holidaysOn, holidaySpan, openHoliday, badgeRows } = require('../badges.js');

const v = (n) => isoDay(2027, 1, n);   // viikon n treenin päivä: vain järjestyksellä on väliä
const session = (week, values = {}) => ({ date: v(week), week, max: 30, total: 100, bodyWeight: null, ...values });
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

test('painorajan saa arvioidulla maksimilla, ja päivä on ensimmäinen kerta', () => {
  const badges = badgeProgress([session(1), session(2, { max: 60 }), session(3, { max: 70 })]);
  assert.equal(badges.find((b) => b.id === 'kg60').date, v(2));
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

/* ---------- Nostetut kilot ---------- */

const kilos = (list, today) => Object.fromEntries(badgeProgress(list.map(([date, total], i) => session(i, { date, total, id: `t${i}` })), today).map((b) => [b.id, b]));

test('auton, norsun ja valaan saa kerran kvartaalissa, ja kilot alkavat alusta kvartaalin vaihtuessa', () => {
  const badges = kilos([['2027-01-10', 5000], ['2027-02-10', 5000], ['2027-03-31', 20000], ['2027-04-01', 1400], ['2027-06-30', 100]]);
  assert.deepEqual(badges.car.dates, ['2027-01-10', '2027-06-30']);
  assert.deepEqual(badges.elephant.dates, ['2027-01-10']);
  assert.deepEqual(badges.whale.dates, ['2027-03-31']);
  assert.equal(badges.whale.value, 1500);
  assert.equal(badges.car.count, 2);
});

test('kvartaalin vaihduttua tilanne on nolla, vaikka uutta treeniä ei vielä ole', () => {
  const list = [['2026-12-28', 4000]];
  assert.equal(kilos(list, '2026-12-31').elephant.value, 4000);
  assert.equal(kilos(list, '2027-01-01').elephant.value, 0);
});

test('rekan saa aina, kun 76 000 kg täyttyy, eivätkä kilot nollaudu', () => {
  const badges = kilos([['2026-11-01', 70000], ['2027-02-01', 7000], ['2027-08-01', 74999], ['2028-01-01', 1]]);
  assert.deepEqual(badges.truck.dates, ['2027-02-01', '2028-01-01']);
  assert.equal(kilos([['2026-11-01', 70000], ['2027-02-01', 7000]]).truck.value, 1000, 'yli jäävät kilot siirtyvät seuraavaan');
});

test('ennen kvartaalisääntöä ansaitut auto ja norsu säilyvät', () => {
  const badges = kilos([['2026-09-29', 1000], ['2026-10-02', 600], ['2026-12-25', 3400]]);
  assert.deepEqual(badges.car.dates, ['2026-10-02'], 'samassa kvartaalissa ei tule toista');
  assert.deepEqual(badges.elephant.dates, ['2026-12-25']);
  assert.equal(kilos([['2026-12-20', 1000], ['2027-01-02', 600]]).car.count, 0, 'uusi sääntö laskee vain kvartaalin kilot');
  assert.equal(kilos([['2026-09-01', 20000], ['2026-10-02', 20000]]).whale.count, 0, 'valasta ei ollut vanhassa säännössä');
});

test('kvartaalimerkin seuraava mahdollisuus on seuraavan kvartaalin alku', () => {
  const list = [['2026-12-20', 2000]];
  const badges = kilos(list, '2026-12-25');
  assert.equal(badges.car.nextFrom, '2027-01-01');
  assert.equal(badges.elephant.nextFrom, null, 'vielä saamatta');
  assert.equal(badges.truck.nextFrom, null);
  assert.equal(kilos(list, '2027-01-01').car.nextFrom, null, 'uusi kvartaali on alkanut');
  assert.equal(kilos([['2027-05-01', 2000]], '2027-06-30').car.nextFrom, '2027-07-01');
});

test('seuraavaksi ehdotetaan lähintä putki- tai kilomerkkiä, myös uudelleen saatavaa', () => {
  const next = (list, today) => nextBadge(Object.values(kilos(list, today)))?.id;
  assert.equal(next([]), 'streak4');
  assert.equal(next([['2027-01-10', 1400]]), 'car');
  assert.equal(next([['2027-01-10', 4000]]), 'elephant', 'auto on jo saatu tässä kvartaalissa');
  assert.equal(next([['2027-01-10', 4000], ['2027-04-02', 1400]]), 'car', 'uusi kvartaali');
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
  assert.deepEqual(ten.dates, [v(2), v(4)], 'toinen lasketaan 112 kilosta: 123,2 kg');
  assert.equal(ten.count, 2);
  assert.equal(ten.date, v(4));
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
  assert.deepEqual(codes, ['kg40', 'growth10x12', 'challengex2']);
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
  assert.deepEqual(badgeProgress(weeks(1, 8)).find((b) => b.id === 'streak4').dates, [v(4), v(8)]);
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
  assert.equal(new Set(ids).size, 51);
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
  assert.deepEqual(bird.dates, [v(1), v(3)]);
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

test('Sisupussin saa, kun koko treenin arvio on vähintään 5 % parhaan sarjan arviota suurempi', () => {
  const grit = (values) => earned([session(1, { max: 100 }), session(2, values)]).includes('grit');
  assert.ok(grit({ max: 100, whole: 105 }));
  assert.ok(!grit({ max: 105, whole: 109.5 }), '4,3 % ei riitä');
  assert.ok(!grit({ max: 100, whole: 104.99 }), 'arvioita ei pyöristetä');
  assert.ok(!grit({ max: 100, whole: null }), 'pelkkä paras sarja');
});

test('Sisupussi vaatii myös parhaan sarjan, joka on vähintään 95 % aiempien päivien parhaasta', () => {
  const grit = (...list) => earned(list).includes('grit');
  assert.ok(grit(session(1, { max: 100 }), session(2, { max: 95, whole: 100 })));
  assert.ok(!grit(session(1, { max: 100 }), session(2, { max: 94, whole: 103 })), 'kevyt treeni');
  assert.ok(!grit(session(1, { max: 25, whole: 27 })), 'ensimmäisellä treenillä ei ole vertailukohtaa');
  assert.ok(!grit(session(1, { max: 25 }), session(1, { max: 25, whole: 27 })), 'saman päivän treeni ei ole vertailukohta');
});

test('Sisupussin saa kerran kvartaalissa, eikä sitä ehdoteta seuraavaksi merkiksi', () => {
  const grit = (list, today) => badgeProgress(list.map(([date, whole], i) => session(i, { id: date, date, max: 100, whole })), today).find((b) => b.id === 'grit');
  const list = [['2026-12-01', null], ['2026-12-28', 106], ['2026-12-30', 110], ['2027-01-02', 104], ['2027-01-05', 106], ['2027-03-31', 106], ['2027-04-01', 106]];
  const badge = grit(list);
  assert.deepEqual(badge.sessionIds, ['2026-12-28', '2027-01-05', '2027-04-01'], '2.1. treeni ei riitä, vaikka edellinen kvartaali riitti');
  assert.deepEqual(badge.numbers, [1, 2, 3]);
  assert.equal(badge.nextFrom, '2027-07-01');
  assert.equal(grit(list.slice(0, 2), '2027-01-01').nextFrom, null, 'uudella kvartaalilla sen voi taas saada');
  assert.notEqual(nextBadge(badgeProgress([session(1, { max: 100 }), session(2, { max: 100, whole: 104.9 })])).id, 'grit');
});

/* ---------- Juhlapyhät ---------- */

const windows = (id, ...years) => years.map((year) => Object.values(holidayWindow(id, `${year}-02-01`)));

test('pääsiäinen lasketaan oikein, myös aikaisin ja myöhäisin mahdollinen', () => {
  // Pääsiäissunnuntait: 5.4.2026, 28.3.2027, 16.4.2028, 1.4.2029, 21.4.2030, 13.4.2031, 28.3.2032, 25.4.2038, 23.3.2008
  assert.deepEqual(windows('easter', 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2038, 2008), [
    ['2026-04-03', '2026-04-07'], ['2027-03-26', '2027-03-30'], ['2028-04-14', '2028-04-18'], ['2029-03-30', '2029-04-03'],
    ['2030-04-19', '2030-04-23'], ['2031-04-11', '2031-04-15'], ['2032-03-26', '2032-03-30'], ['2038-04-23', '2038-04-27'], ['2008-03-21', '2008-03-25']]);
});

test('juhannuspäivä on lauantai 20.–26.6.', () => {
  // Juhannuspäivät: 20.6.2026, 26.6.2027, 24.6.2028, 23.6.2029, 22.6.2030, 21.6.2031, 26.6.2032
  assert.deepEqual(windows('midsummer', 2026, 2027, 2028, 2029, 2030, 2031, 2032).map(([from]) => from),
    ['2026-06-18', '2027-06-24', '2028-06-22', '2029-06-21', '2030-06-20', '2031-06-19', '2032-06-24']);
  assert.deepEqual(windows('midsummer', 2026, 2027).map(([, to]) => to), ['2026-06-20', '2027-06-26'], 'väli päättyy juhannuspäivään');
});

test('uuden vuoden väli ylittää vuodenvaihteen', () => {
  const newYear = { from: '2026-12-30', to: '2027-01-03' };
  for (const date of ['2026-12-24', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-03']) assert.deepEqual(holidayWindow('newyear', date), newYear, date);
  assert.equal(holidayWindow('newyear', '2027-01-04').from, '2027-12-30');
});

test('päivä kuuluu juhlaan vain välin sisällä', () => {
  const id = (date) => holidaysOn(date)[0]?.id ?? null;
  assert.deepEqual(['12-22', '12-23', '12-27', '12-28', '12-29', '12-30'].map((d) => id(`2026-${d}`)), [null, 'christmas', 'christmas', null, null, 'newyear']);
  assert.deepEqual(['2027-04-28', '2027-04-29', '2027-05-02', '2027-05-03'].map(id), [null, 'mayday', 'mayday', null]);
  assert.deepEqual(['2027-12-03', '2027-12-04', '2027-12-08', '2027-12-09'].map(id), [null, 'independence', 'independence', null]);
});

test('juhlapyhien välit eivät mene päällekkäin', () => {
  for (let year = 2020; year < 2060; year += 1) {
    const all = BADGES.filter((b) => b.kind === 'holiday').map((b) => holidayWindow(b.id, `${year}-01-04`)).sort((a, b) => a.from.localeCompare(b.from));
    assert.equal(all.length, 6);
    all.slice(1).forEach((w, i) => assert.ok(w.from > all[i].to, `${w.from}`));
  }
});

const onDate = (date, id = date) => session(1, { date, id, max: 30, total: 1, holidays: holidaysOn(date) });
const holiday = (badgeId, dates) => badgeProgress(dates.map((date) => onDate(date))).find((b) => b.id === badgeId);

test('juhlapyhän merkin saa kerran juhlassa, ensimmäisestä treenistä', () => {
  assert.deepEqual(holiday('christmas', ['2026-12-23', '2026-12-25', '2026-12-27']).dates, ['2026-12-23']);
  assert.deepEqual(holiday('newyear', ['2026-12-31', '2027-01-02']).dates, ['2026-12-31'], 'vuodenvaihde ei tuo toista merkkiä');
  assert.equal(holiday('christmas', ['2026-12-22', '2026-12-28']).count, 0);
});

test('juhlapyhän merkin numero kertoo vuodet', () => {
  assert.deepEqual(holiday('newyear', ['2027-01-02', '2027-12-30', '2030-01-01']).dates, ['2027-01-02', '2027-12-30', '2030-01-01']);
});

test('aikaväli näytetään lyhyesti', () => {
  assert.equal(holidaySpan({ from: '2027-03-26', to: '2027-03-30' }), '26.–30.3.');
  assert.equal(holidaySpan({ from: '2026-12-30', to: '2027-01-03' }), '30.12.–3.1.');
});

test('juhlan aikana muistutetaan merkistä, kunnes se on saatu', () => {
  const open = (today, dates = []) => openHoliday(badgeProgress(dates.map((date) => onDate(date))), today, today);
  assert.equal(open('2026-12-22'), null);
  assert.deepEqual([open('2026-12-24').id, open('2026-12-24').to], ['christmas', '2026-12-27']);
  assert.equal(open('2026-12-24', ['2026-12-23']), null);
  assert.equal(open('2027-12-24', ['2026-12-23']).id, 'christmas', 'seuraavana vuonna uudelleen');
  assert.equal(open('2027-01-02', ['2026-12-30']), null);
});

test('kaikki merkit monta kertaa saatuna mahtuvat palvelimen 50 tunnisteen rajaan', () => {
  const once = ['weight', 'body', 'friends'];
  const all = [...BADGES, ...CARE_BADGES, ...CARDIO_BADGES, ...EVENT_BADGES].map((b) => ({ ...b, count: once.includes(b.kind) || b.period === 'all' ? 1 : 12 }));
  const codes = badgeCodes(all);
  assert.ok(codes.length <= 50, `${codes.length}`);
  assert.ok(codes.every((code) => /^[a-z0-9]{1,20}$/.test(code)));
  const shared = all.filter((b) => b.id !== 'body');
  assert.deepEqual(badgesFromCodes(codes).map((b) => [b.id, b.count]), shared.map((b) => [b.id, b.count]));
});

test('käyrän selitteessä on kaksi merkkiä rivillä, kun ne mahtuvat puhelimen leveyteen', () => {
  assert.deepEqual(badgeRows(['🥉 40 kg', '🥈 60 kg', '🥇 80 kg']), ['🥉 40 kg   🥈 60 kg', '🥇 80 kg']);
  assert.deepEqual(badgeRows(['🇫🇮 Itsenäinen suoritus (2.)', '🔥 4 viikon putki (16.)', '🥉 40 kg']), ['🇫🇮 Itsenäinen suoritus (2.)', '🔥 4 viikon putki (16.)   🥉 40 kg']);
});

/* ---------- Teemapäivät ---------- */

test('teemapäivän merkin saa vain oikeana päivänä', () => {
  const days = { runeberg: '02-05', sami: '02-06', valentine: '02-14', kalevala: '02-28', april: '04-01', force: '05-04', chocolate: '07-07', coffee: '10-01', cinnamon: '10-04', failure: '10-13', singles: '11-11' };
  assert.deepEqual(BADGES.filter((b) => b.kind === 'theme').map((b) => b.id), Object.keys(days));
  for (const [id, day] of Object.entries(days)) {
    const date = `2028-${day}`;   // karkausvuosi
    assert.deepEqual(holidayWindow(id, '2028-01-10'), { from: date, to: date });
    assert.ok(holidaysOn(date).some((h) => h.id === id), id);
    const near = [-1, 1].map((n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10));
    assert.equal(holiday(id, near).count, 0, id);
    assert.equal(holiday(id, [date, `2029-${day}`]).count, 2, id);
  }
  assert.equal(holidaySpan(holidayWindow('runeberg', '2027-01-01')), '5.2.');
});

test('aprillipäivä pääsiäisenä tuo molemmat merkit', () => {
  const earnedIds = badgeProgress([onDate('2029-04-01')]).filter((b) => b.count > 0).map((b) => b.id);
  assert.deepEqual(earnedIds, ['easter', 'april']);
});

test('teemapäivästä muistutetaan edellisenä päivänä ja päivänä, mutta ei lepopäivänä', () => {
  const none = badgeProgress([]);
  const open = (today, nextDay, badges = none) => openHoliday(badges, today, nextDay)?.id ?? null;
  assert.equal(open('2027-02-03', '2027-02-03'), null);
  assert.equal(open('2027-02-04', '2027-02-04'), 'runeberg');
  assert.equal(open('2027-02-04', '2027-02-05'), 'runeberg');
  assert.equal(open('2027-02-04', '2027-02-06'), null, 'huomenna on lepopäivä');
  assert.equal(open('2027-02-05', '2027-02-05'), 'runeberg');
  assert.equal(open('2027-02-05', '2027-02-06'), 'sami', 'tänään levätään, huomenna voi treenata');
  assert.equal(open('2027-02-05', '2027-02-07', badgeProgress([onDate('2027-02-05')])), null, 'treeni tehty, huomenna levätään');
  assert.equal(open('2027-02-28', '2027-02-28', badgeProgress([onDate('2027-02-28')])), null);
});

test('muistutuksista näkyy se, jolla on vähiten aikaa', () => {
  const open = (today, nextDay) => openHoliday(badgeProgress([]), today, nextDay).id;
  assert.equal(open('2029-04-01', '2029-04-01'), 'april');
  assert.equal(open('2029-04-01', '2029-04-02'), 'easter', 'aprillipäivä on lepopäivä');
  assert.equal(open('2029-04-02', '2029-04-02'), 'easter');
});

test('jokaisella merkillä on oma emoji', () => {
  const emojis = [...BADGES, ...CARE_BADGES, ...CARDIO_BADGES, ...EVENT_BADGES].map((b) => b.emoji);
  assert.deepEqual(emojis.filter((e, i) => emojis.indexOf(e) !== i), []);
});

test('yhteisen treenipäivän porukka voi kasvaa: merkki vaihtuu suurempaan ja juhlitaan', () => {
  const at = (awards) => eventProgress(awards, 3);
  const pair = at({ pair: { count: 1, date: '2026-12-24' } });
  const trio = at({ trio: { count: 1, date: '2026-12-24' } });
  assert.deepEqual(newBadges(at({}), pair).map((b) => b.id), ['pair']);
  assert.deepEqual(newBadges(pair, trio).map((b) => b.id), ['trio']);
  assert.deepEqual(badgeCodes(at({ pair: { count: 3, date: '2026-12-24' } })), ['pairx3']);
});

test('kaverin viimeisin treenipäivä', () => {
  assert.equal(lastDayText('2026-12-25', '2026-12-25'), 'Treenasi tänään');
  assert.equal(lastDayText('2026-12-26', '2026-12-25'), 'Treenasi tänään', 'kaveri on toisella aikavyöhykkeellä');
  assert.equal(lastDayText('2026-12-31', '2027-01-01'), 'Treenasi eilen');
  assert.equal(lastDayText('2026-03-28', '2026-03-30'), 'Treenasi viimeksi 28.3.', 'kesäaika alkaa välissä');
  assert.equal(lastDayText('2026-12-05', '2027-01-01'), 'Treenasi viimeksi 5.12.2026');
});

test('rivi kertoo vain treenanneiden kavereiden määrän', () => {
  assert.equal(friendsTodayText(1), '✌️ Kaverisi on jo treenannut tänään');
  assert.equal(friendsTodayText(2), '🔱 2 kaveriasi on jo treenannut tänään');
  assert.equal(friendsTodayText(5), '🍀 5 kaveriasi on jo treenannut tänään');
});

test('saadun juhlapyhämerkin alla on juhlan oma päivä, ei treenin päivä', () => {
  for (const [id, trained, day] of [
    ['independence', '2026-12-05', '2026-12-06'], ['independence', '2026-12-08', '2026-12-06'], ['christmas', '2026-12-23', '2026-12-25'],
    ['newyear', '2026-12-30', '2027-01-01'], ['newyear', '2027-01-03', '2027-01-01'], ['easter', '2027-03-26', '2027-03-28'],
    ['mayday', '2027-05-02', '2027-05-01'], ['midsummer', '2027-06-24', '2027-06-26'], ['april', '2027-04-01', '2027-04-01'],
  ]) assert.equal(holidayDay(id, trained), day, `${id} ${trained}`);
});

test('Hall of Famen rivillä on eri aiheiden ylimmät merkit', () => {
  const top = (codes) => topBadges(badgesFromCodes(codes), 3).map((b) => b.id);
  assert.deepEqual(top(['kg80', 'kg100', 'kg120', 'growth10x3', 'streak12', 'elephant', 'challenge']), ['kg120', 'streak12', 'challenge']);
  assert.deepEqual(top(['kg40', 'kg100', 'growth10', 'streak4', 'car', 'care1', 'confirmed']), ['kg100', 'streak4', 'car']);
  assert.deepEqual(top(['kg40', 'kg60', 'friends1']), ['kg60', 'kg40', 'friends1'], 'yhden aiheen merkeillä täytetään loput');
  assert.deepEqual(top([]), []);
});
