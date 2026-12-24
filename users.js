'use strict';

/* Käyttäjämäärä sivun alareunassa, sama tapa kuin Sveitsin rinteet -sovelluksessa.
   Laite luo satunnaisen tunnisteen ja kertoo Supabaselle enintään kerran päivässä olevansa käytössä.
   Palvelin palauttaa, montako eri laitetta on näkynyt 7 päivän aikana. Tunnistetta ei yhdistetä tiliin. */

const USERS_URL = 'https://ucdpjogkfwougtswreta.supabase.co/rest/v1/rpc/penkki_record_visit';
const USERS_KEY = 'sb_publishable_7FPXqZJxDNnqaKngopoVIw_7smmd7Ie';   // julkinen avain, sama kuin social.js:ssä
const DEVICE_KEY = 'penkista-nousee:laite';
const COUNT_KEY = 'penkista-nousee:kayttajat';   // { day, count }: viimeksi haettu määrä

const usersText = (count) => `≈ ${count.toLocaleString('fi-FI')} ${count === 1 ? 'käyttäjä' : 'käyttäjää'} viimeisen 7 päivän aikana`;

/**
 * Viikon käyttäjämäärä tai null. Palvelimelta kysytään vain, jos tältä päivältä ei ole vielä lukua.
 * Jos selain ei salli tallennusta, käyntiä ei kirjata, koska jokainen avaus näyttäisi uudelta laitteelta.
 */
async function weeklyUsers(storage, fetchFn = fetch, now = new Date()) {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Helsinki' });   // sama päivä kuin palvelimella
  let device;
  let saved = null;
  try {
    device = storage.getItem(DEVICE_KEY);
    if (!device) {
      device = crypto.randomUUID();
      storage.setItem(DEVICE_KEY, device);
    }
    saved = JSON.parse(storage.getItem(COUNT_KEY));
  } catch {
    return null;
  }
  if (saved?.day === today) return saved.count;
  try {
    const response = await fetchFn(USERS_URL, {
      method: 'POST',
      headers: { apikey: USERS_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_device: device }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const count = await response.json();
    try { storage.setItem(COUNT_KEY, JSON.stringify({ day: today, count })); } catch { /* tallennustila täynnä */ }
    return count;
  } catch (error) {
    console.warn('Käyttäjämäärää ei saatu', error);
    return saved?.count ?? null;   // edellinen luku on parempi kuin ei mitään
  }
}

// Automaattisia testejä (navigator.webdriver) ei lasketa käyttäjiksi.
if (typeof window !== 'undefined' && !navigator.webdriver) {
  let storage = null;
  try { storage = window.localStorage; } catch { /* selain estää tallennuksen */ }
  weeklyUsers(storage).then((count) => {
    if (count === null) return;
    const line = document.querySelector('#users');
    line.textContent = usersText(count);
    line.hidden = false;
  });
}

if (typeof module !== 'undefined') module.exports = { usersText, weeklyUsers };
