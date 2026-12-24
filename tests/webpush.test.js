'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createVapidKeys, importVapidKey, vapidHeader, encrypt, toBase64url, fromBase64url } = require('../supabase/functions/penkki-push/webpush.ts');

// RFC 8291, liite A: https://www.rfc-editor.org/rfc/rfc8291#appendix-A
const RFC = {
  text: 'When I grow up, I want to be a watermelon',
  senderPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  senderPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  device: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  message: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

test('viesti salataan täsmälleen kuten standardin esimerkissä', async () => {
  const raw = Buffer.from(RFC.senderPublic, 'base64url');
  const [x, y] = [raw.subarray(1, 33), raw.subarray(33)].map((part) => part.toString('base64url'));
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const load = (jwk, usages) => crypto.webcrypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, ...jwk }, curve, true, usages);
  const pair = { privateKey: await load({ d: RFC.senderPrivate }, ['deriveBits']), publicKey: await load({}, []) };
  assert.equal(toBase64url(await encrypt(RFC.text, RFC.device, pair, fromBase64url(RFC.salt))), RFC.message);
});

test('lähettäjän tunnus on allekirjoitettu ja koskee yhtä palvelua', async () => {
  const { privateKey, publicKey } = await createVapidKeys();
  assert.equal(fromBase64url(publicKey).length, 65);
  const now = new Date('2026-12-27T08:00:00Z');
  const header = await vapidHeader('https://web.push.apple.com', await importVapidKey(privateKey), publicKey, 'https://example.com/', now);
  const [, head, body, signature, key] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  assert.equal(key, publicKey);
  assert.deepEqual(JSON.parse(Buffer.from(body, 'base64url')), { aud: 'https://web.push.apple.com', exp: now.getTime() / 1000 + 12 * 3600, sub: 'https://example.com/' });
  const { d, key_ops, ...jwk } = privateKey;
  assert.ok(crypto.verify('sha256', Buffer.from(`${head}.${body}`), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
});
