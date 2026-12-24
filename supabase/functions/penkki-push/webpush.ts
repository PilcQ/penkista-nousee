/** Web push ilman kirjastoja: viestin salaus (RFC 8291) ja lähettäjän tunnus (RFC 8292). Ei tietokantaa eikä verkkoa. */

const CURVE = "P-256";
const SIGN = { name: "ECDSA", namedCurve: CURVE };
const RECORD_SIZE = 4096;

type Bytes = Uint8Array<ArrayBuffer>;
export interface Device {
  endpoint: string;
  p256dh: string; // laitteen julkinen avain
  auth: string; // laitteen salaisuus
}

const utf8 = (text: string): Bytes => new TextEncoder().encode(text);
const concat = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

export const toBase64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
export const fromBase64url = (text: string): Bytes =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

/** Uusi avainpari lähettäjän tunnukselle: yksityinen JWK-muodossa, julkinen selaimen pushManager.subscribe-kutsulle. */
export async function createVapidKeys(): Promise<{ privateKey: JsonWebKey; publicKey: string }> {
  const pair = await crypto.subtle.generateKey(SIGN, true, ["sign", "verify"]);
  return {
    privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
    publicKey: toBase64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
  };
}

export const importVapidKey = (jwk: JsonWebKey): Promise<CryptoKey> => crypto.subtle.importKey("jwk", jwk, SIGN, false, ["sign"]);

/** Authorization-otsake yhdelle push-palvelulle. Voimassa 12 tuntia. */
export async function vapidHeader(origin: string, key: CryptoKey, publicKey: string, subject: string, now: Date): Promise<string> {
  const part = (value: unknown) => toBase64url(utf8(JSON.stringify(value)));
  const exp = Math.floor(now.getTime() / 1000) + 12 * 3600;
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: origin, exp, sub: subject })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(body));
  return `vapid t=${body}.${toBase64url(new Uint8Array(signature))}, k=${publicKey}`;
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** Salaa viestin niin, että vain laite voi avata sen. pair ja salt annetaan vain testeissä. */
export async function encrypt(text: string, device: Pick<Device, "p256dh" | "auth">, pair?: CryptoKeyPair, salt: Bytes = crypto.getRandomValues(new Uint8Array(16))): Promise<Bytes> {
  const ecdh = { name: "ECDH", namedCurve: CURVE };
  const sender = pair ?? await crypto.subtle.generateKey(ecdh, true, ["deriveBits"]);
  const senderPublic = new Uint8Array(await crypto.subtle.exportKey("raw", sender.publicKey));
  const devicePublic = fromBase64url(device.p256dh);
  const deviceKey = await crypto.subtle.importKey("raw", devicePublic, ecdh, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: deviceKey }, sender.privateKey, 256));

  const secret = await hkdf(fromBase64url(device.auth), shared, concat(utf8("WebPush: info\0"), devicePublic, senderPublic), 32);
  const contentKey = await hkdf(salt, secret, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, secret, utf8("Content-Encoding: nonce\0"), 12);

  const key = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(utf8(text), Uint8Array.of(2))); // 2 = viimeinen osa
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, size, Uint8Array.of(senderPublic.length), senderPublic, new Uint8Array(sealed));
}
