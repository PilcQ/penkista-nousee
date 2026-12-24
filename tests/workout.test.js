'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { suggestWorkout, warmupSets, finisherWeight, barPlates } = require('../workout.js');

const last = (weight, reps, feeling = null, record = false) => ({ sets: [{ weight, reps }], feelings: [feeling], record });
const suggest = (over) => suggestWorkout({ best: 100, last: last(80, 5), daysOff: 2, adult: true, ...over });

test('aikuiselle 3 × 5, nuorelle ja tuntemattomalle iälle kevyempi 3 × 8', () => {
  assert.deepEqual(suggest({ last: last(60, 5) }), { sets: 3, reps: 5, weight: 80, why: 'base' });
  assert.deepEqual(suggest({ last: last(60, 5), adult: false }), { sets: 3, reps: 8, weight: 70, why: 'base' });
});

test('paino nousee vain hyvän fiiliksen jälkeen', () => {
  assert.equal(suggest({ last: last(82.5, 5, 'good') }).weight, 85);
  assert.equal(suggest({ last: last(82.5, 5, 'ok') }).weight, 82.5);
  assert.equal(suggest({ last: last(82.5, 5) }).weight, 82.5);
  assert.equal(suggest({ last: last(95, 1, 'great') }).weight, 80);
});

test('väsymys ja pitkä tauko keventävät, ennätys palauttaa perustasolle', () => {
  assert.deepEqual([suggest({ last: last(85, 5, 'tired') }).weight, suggest({ daysOff: 21 }).weight], [70, 70]);
  assert.equal(suggest({ last: last(87.5, 5, 'great', true) }).why, 'base');
});

test('ehdotuksia seuraamalla paino ei laske eikä karkaa', () => {
  for (const [adult, reps] of [[true, 5], [false, 8]]) {
    let best = 60;
    let prev = last(40, 5);
    const weights = [];
    for (let i = 0; i < 24; i += 1) {
      const { weight } = suggest({ best, last: prev, adult });
      weights.push(weight);
      const max = weight * (1 + reps / 30);
      prev = last(weight, reps, 'good', max > best);
      assert.ok(max <= best + 5);
      best = Math.max(best, max);
    }
    assert.ok(weights.at(-1) > weights[0]);
    assert.ok(best < 85, `${best}`);
  }
});

test('lämmittely nousee eikä yllä treenipainoon', () => {
  assert.deepEqual(warmupSets(80), [{ weight: 20, reps: 10 }, { weight: 40, reps: 5 }, { weight: 60, reps: 3 }]);
  assert.deepEqual(warmupSets(120).map((s) => s.weight), [20, 60, 90, 105]);
  assert.deepEqual(warmupSets(30), [{ weight: 20, reps: 10 }]);
  assert.deepEqual(warmupSets(20), []);
});

test('loppusarja on puolet treenipainosta, muttei tankoa kevyempi', () => {
  const finisher = (weight, why = 'base', bar = 20) => finisherWeight({ weight, why }, bar);
  assert.equal(finisher(75), 37.5);
  assert.equal(finisher(82.5), 40);
  assert.deepEqual([finisher(35), finisher(35, 'base', 15), finisher(20)], [20, 17.5, null]);
  assert.deepEqual([finisher(75, 'tired'), finisher(75, 'break')], [null, null]);
});

test('levyt laskevat aina täsmälleen oikeaan painoon', () => {
  assert.deepEqual(barPlates(82.5), [25, 5, 1.25]);
  assert.deepEqual(barPlates(20), []);
  assert.equal(barPlates(20, 25), null);
  assert.equal(barPlates(81), null);
  for (const bar of [20, 15, 10]) for (let kg = bar; kg <= 250; kg += 2.5) {
    assert.equal(bar + 2 * barPlates(kg, bar).reduce((a, b) => a + b, 0), kg);
  }
});
