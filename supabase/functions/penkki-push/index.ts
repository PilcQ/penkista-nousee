/**
 * Lähettää Penkistä Nousee -sovelluksen ilmoitukset. Tietokanta päättää, mitä ja kenelle lähetetään
 * (supabase/migrations: penkki_push), tämä vain salaa viestit ja vie ne selainten push-palveluille.
 *
 * Tietokannan ajastus (pg_cron) kutsuu tätä, kun lähetettävää on. Kutsun tunniste on taulussa penkki.push_config.
 * Lähettäjän avainpari luodaan ensimmäisellä kutsulla, eikä yksityinen avain poistu tietokannasta.
 */
import postgres from "npm:postgres@3.4.7";
import { createVapidKeys, type Device, encrypt, importVapidKey, vapidHeader } from "./webpush.ts";

const SITE = "https://pilcq.github.io/penkista-nousee/"; // yhteystieto push-palveluille
const BATCH = 50;
const HEADER_MS = 6 * 3600_000;
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });

interface Push extends Device {
  id: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  ttl: number;
}

async function ensureKeys(): Promise<{ key: CryptoKey; publicKey: string }> {
  const read = () => sql`select vapid_private, vapid_public from penkki.push_config`;
  let [row] = await read();
  if (!row.vapid_public) {
    const { privateKey, publicKey } = await createVapidKeys();
    await sql`update penkki.push_config set vapid_private = ${sql.json(privateKey as never)}, vapid_public = ${publicKey} where vapid_public is null`;
    [row] = await read();
  }
  return { key: await importVapidKey(row.vapid_private), publicKey: row.vapid_public };
}

// Sama tunnus käy kaikille saman palvelun laitteille. Apple pyytää, ettei sitä uusita joka viestille.
const headers = new Map<string, { value: string; at: number }>();
async function authorization(origin: string, key: CryptoKey, publicKey: string): Promise<string> {
  const saved = headers.get(origin);
  if (saved && Date.now() - saved.at < HEADER_MS) return saved.value;
  const value = await vapidHeader(origin, key, publicKey, SITE, new Date());
  headers.set(origin, { value, at: Date.now() });
  return value;
}

/** sent = perillä palvelussa, gone = laite on lopettanut tilauksen, failed = ei onnistu uudelleenkaan, retry = yritetään uudelleen. */
async function send(push: Push, key: CryptoKey, publicKey: string): Promise<"sent" | "gone" | "failed" | "retry"> {
  const { origin } = new URL(push.endpoint);
  try {
    const response = await fetch(push.endpoint, {
      method: "POST",
      headers: {
        Authorization: await authorization(origin, key, publicKey),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(push.ttl),
        Urgency: "normal",
      },
      body: await encrypt(JSON.stringify({ title: push.title, body: push.body, url: push.url, tag: push.tag }), push),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return "sent";
    if (response.status === 404 || response.status === 410) return "gone";
    console.warn(origin, response.status, (await response.text()).slice(0, 200));
    return response.status === 429 || response.status >= 500 ? "retry" : "failed";
  } catch (error) {
    console.warn(origin, String(error));
    return "retry";
  }
}

Deno.serve(async (request) => {
  const [config] = await sql`select secret from penkki.push_config`;
  if (!config || request.headers.get("x-push-secret") !== config.secret) return new Response("Forbidden", { status: 403 });
  const { key, publicKey } = await ensureKeys();

  const pushes = await sql<Push[]>`select * from penkki.claim_pushes()`;
  const results: { push: Push; result: string }[] = [];
  for (let i = 0; i < pushes.length; i += BATCH) {
    results.push(...await Promise.all(pushes.slice(i, i + BATCH).map(async (push) => ({ push, result: await send(push, key, publicKey) }))));
  }

  // Yritetään uudelleen vain, jos ilmoitus ei päässyt yhdellekään käyttäjän laitteelle.
  const of = (result: string) => results.filter((r) => r.result === result).map((r) => r.push);
  const sent = new Set(of("sent").map((p) => p.id));
  const retry = new Set(of("retry").map((p) => p.id).filter((id) => !sent.has(id)));
  const done = [...new Set(pushes.map((p) => p.id))].filter((id) => !retry.has(id));
  if (done.length) await sql`update penkki.pushes set done_at = now() where id = any(${done}::bigint[])`;
  const gone = of("gone").map((p) => p.endpoint);
  if (gone.length) await sql`delete from penkki.push_devices where endpoint = any(${gone})`;
  return Response.json({ sent: of("sent").length, gone: gone.length, failed: of("failed").length, retry: of("retry").length });
});
