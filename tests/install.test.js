'use strict';
// Aja: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { devicePlatform, installOffer, transferState } = require('../install.js');

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

const visitor = { platform: 'android', installed: false, closed: false, invited: false, sessions: 1 };

test('laite tunnistetaan selaimen tiedoista', () => {
  assert.equal(devicePlatform(IPHONE, 5), 'ios');
  assert.equal(devicePlatform(ANDROID, 5), 'android');
});

test('iPad esiintyy Macina, mutta siinä on kosketusnäyttö', () => {
  assert.equal(devicePlatform(MAC, 5), 'ios');
  assert.equal(devicePlatform(MAC, 0), null);
});

test('kortti tulee ensimmäisen tallennetun treenin jälkeen', () => {
  assert.equal(installOffer({ ...visitor, sessions: 0 }).card, false);
  assert.equal(installOffer(visitor).card, true);
});

test('suljettu kortti ei palaa, mutta profiilin rivi jää', () => {
  assert.deepEqual(installOffer({ ...visitor, closed: true }), { card: false, row: true });
});

test('kortti odottaa, kunnes avattu kutsu on käsitelty', () => {
  assert.deepEqual(installOffer({ ...visitor, invited: true }), { card: false, row: true });
});

test('tallennetussa sovelluksessa ei näytetä kumpaakaan', () => {
  assert.deepEqual(installOffer({ ...visitor, installed: true }), { card: false, row: false });
});

test('tietokoneella ei näytetä kumpaakaan', () => {
  assert.deepEqual(installOffer({ ...visitor, platform: null }), { card: false, row: false });
});

test('tilille tallentuneita treenejä ei tarvitse siirtää', () => {
  assert.equal(transferState({ sessions: [{}], owner: 'a', unsent: [] }), 'account');
});

test('tilille vielä lähettämättömistä treeneistä kerrotaan erikseen', () => {
  assert.equal(transferState({ sessions: [{}], owner: 'a', unsent: ['x'] }), 'sending');
});

test('vain laitteella olevat treenit pitää siirtää', () => {
  assert.equal(transferState({ sessions: [{}], owner: null, unsent: [] }), 'device');
});

test('ilman treenejä ei ole siirrettävää', () => {
  assert.equal(transferState({ sessions: [], owner: null, unsent: [] }), null);
});
