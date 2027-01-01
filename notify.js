'use strict';

/* Ilmoitukset puhelimeen ja tietokoneelle, myös kun sovellus on kiinni: lupa, laitteen tilaus ja Profiilin kortti.
   Ladataan app.js:n jälkeen ja ennen social.js:ää, joka kertoo kirjautumisesta. Mitä ja milloin lähetetään, päätetään
   palvelimella (supabase/migrations: penkki_push). Ilmoituksen näyttää sw.js.

   Ilmoitukset ovat kaikilla valmiiksi päällä, mutta selain vaatii luvan käyttäjältä itseltään. Lupaikkuna avataan kerran,
   kun käyttäjä tallentaa treenin, tsemppaa kaveria tai vahvistaa noston. Sen jälkeen valinta löytyy vain Profiilista. */

/** Mitä kortti näyttää: null (ei korttia), 'signed-out', 'install', 'old-ios', 'unsupported', 'denied', 'off' tai 'on'. */
function notifyState({ supported, platform, installed, signedIn, ready, permission, subscribed }) {
  if (!supported) return platform !== 'ios' ? 'unsupported' : installed ? 'old-ios' : 'install';
  if (!signedIn) return 'signed-out';
  if (!ready) return null;   // palvelin ei ole vielä valmis tai siihen ei saada yhteyttä
  if (permission === 'denied') return 'denied';
  return permission === 'granted' && subscribed ? 'on' : 'off';
}

/** Otetaanko ilmoitukset käyttöön tavallisen napautuksen yhteydessä. Kerran kysyttyä tai pois otettua ei kysytä uudelleen. */
const shouldAskNow = (state, { asked, off }) => state === 'off' && !asked && !off;

/** Selaimen haluama muoto palvelimen julkiselle avaimelle. */
function keyBytes(base64url) {
  const raw = atob(base64url.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Selain ei aina vastaa: esimerkiksi serviceWorker.ready odottaa loputtomiin, jos sw.js:n asennus ei onnistunut. */
function withTimeout(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Ei vastausta ${ms} ms:ssa`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

if (typeof window !== 'undefined') {
  const BROWSER_TIMEOUT = 15000;   // selaimen ja sen push-palvelun vastausta odotetaan enintään näin kauan
  const NOTIFY_KEY = 'penkista-nousee:ilmoitukset';   // { asked, off }: tällä laitteella kysytty, otettu pois päältä
  const TEXTS = {
    'signed-out': 'Ilmoitukset tarvitsevat tilin. Kirjaudu ensin yllä.',
    install: 'iPhonessa ja iPadissa ilmoitukset toimivat, kun avaat sovelluksen aloitusnäytön kuvakkeesta. Tallenna sovellus ensin sinne.',
    'old-ios': 'Ilmoitukset tarvitsevat iOS-version 16.4 tai uudemman.',
    unsupported: 'Tämä selain ei tue ilmoituksia.',
    denied: 'Ilmoitukset on estetty tällä laitteella. Salli ne laitteen tai selaimen asetuksista.',
    off: 'Ilmoitukset eivät ole päällä tällä laitteella.',
    on: 'Ilmoitukset ovat päällä tällä laitteella. Saat niitä enintään yhden päivässä, ja lisäksi kavereiden viestit.',
  };
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const platform = devicePlatform(navigator.userAgent, navigator.maxTouchPoints);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  let account = null;        // social.js:n call-funktio, kun käyttäjällä on profiili
  let settings = null;       // { public_key, kinds }
  let subscription = null;
  let memory = {};           // toimii, vaikka tallennustila ei olisi käytössä
  try { memory = JSON.parse(localStorage.getItem(NOTIFY_KEY)) ?? {}; } catch { /* oletus */ }

  const remember = (values) => {
    memory = { ...memory, ...values };
    try { localStorage.setItem(NOTIFY_KEY, JSON.stringify(memory)); } catch { /* tallennustila ei käytössä */ }
  };

  const currentState = () => notifyState({
    supported, platform, installed, signedIn: account !== null, ready: Boolean(settings?.public_key),
    permission: supported ? Notification.permission : 'default', subscribed: subscription !== null,
  });

  function renderNotify() {
    const now = currentState();
    $('#notify-card').hidden = now === null;
    if (now === null) return;
    $('#notify-status').textContent = TEXTS[now];
    $('#notify-install').hidden = now !== 'install';
    $('#notify-on').hidden = now !== 'off';
    $('#notify-kinds').hidden = now !== 'on' && now !== 'off';
    $('#notify-actions').hidden = now !== 'on';
    document.querySelectorAll('[name="notify-kind"]').forEach((box) => { box.checked = settings?.kinds.includes(box.value) ?? false; });
  }

  /** Tilaa ilmoitukset selaimelta ja kertoo laitteen osoitteen palvelimelle. Lupa on jo saatu. */
  async function subscribe() {
    const call = account;
    const registration = await withTimeout(navigator.serviceWorker.ready, BROWSER_TIMEOUT);
    const key = keyBytes(settings.public_key);
    let next = await withTimeout(registration.pushManager.getSubscription(), BROWSER_TIMEOUT);
    const oldKey = next?.options.applicationServerKey;
    if (oldKey && String(new Uint8Array(oldKey)) !== String(key)) {   // palvelimen avain on vaihtunut
      await withTimeout(next.unsubscribe(), BROWSER_TIMEOUT);
      next = null;
    }
    next ??= await withTimeout(registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), BROWSER_TIMEOUT);
    const { endpoint, keys } = next.toJSON();
    await call('penkki_save_push', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
    if (account !== call) return;   // käyttäjä kirjautui ulos sillä välin
    subscription = next;
    renderNotify();
  }

  /** Lopettaa tilauksen selaimessa ja palvelimella. Jos palvelimeen ei saada yhteyttä, se huomaa itse, ettei osoite enää toimi. */
  async function unsubscribe() {
    const call = account;
    const old = subscription;
    subscription = null;
    if (old === null) return;
    const { endpoint } = old;
    await Promise.allSettled([withTimeout(old.unsubscribe(), BROWSER_TIMEOUT), call?.('penkki_delete_push', { p_endpoint: endpoint })]);
  }

  /** Avaa selaimen lupaikkunan ja ottaa ilmoitukset käyttöön. Pitää kutsua suoraan napautuksesta. */
  async function enable() {
    remember({ asked: true, off: false });
    if (await Notification.requestPermission() !== 'granted') { renderNotify(); return false; }
    await subscribe();
    return subscription !== null;
  }

  /** Tavallisen napautuksen yhteydessä (treenin tallennus, tsemppi, vahvistus): lupaikkuna kerran, ei omaa kysymystä. */
  window.offerNotify = () => {
    if (!shouldAskNow(currentState(), memory)) return;
    // Vasta tallennuksen oman viestin jälkeen: siinä voi olla uusi ennätys ja Jaa-painike.
    enable().then((on) => { if (on) setTimeout(showToast, 7500, 'Ilmoitukset ovat päällä. Valitset ne Profiilissa.'); }).catch(console.warn);
  };

  /** social.js kutsuu tätä, kun käyttäjä on kirjautunut ja profiili on haettu (call) tai kirjautuu ulos (null). */
  window.setNotifyAccount = async (call) => {
    if (call === null) {
      await unsubscribe();
      account = settings = null;
      renderNotify();
      return;
    }
    account = call;
    try {
      [settings = null] = await call('penkki_push_settings');
      renderNotify();
      // Selain voi vaihtaa laitteen osoitteen, joten se päivitetään joka avauksella.
      if (settings?.public_key && supported && Notification.permission === 'granted' && memory.asked && !memory.off) await subscribe();
    } catch (error) {
      console.warn('Ilmoituksia ei voitu päivittää', error);
    }
  };

  /** Painikkeen toiminto: estää tuplapainallukset ja kertoo virheestä. */
  const onClick = (id, action) => $(id).addEventListener('click', async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await action();
    } catch (error) {
      console.warn(error);
      showToast('Ei onnistunut. Tarkista verkkoyhteys ja yritä uudelleen.');
    } finally {
      button.disabled = false;
    }
  });

  onClick('#notify-on', async () => { if (await enable()) showToast('Ilmoitukset ovat päällä.'); });
  onClick('#notify-off', async () => {
    remember({ off: true });
    await unsubscribe();
    renderNotify();
    showToast('Tälle laitteelle ei enää tule ilmoituksia.');
  });
  onClick('#notify-test', async () => {
    await account('penkki_test_push');
    showToast('Kokeilu tulee noin minuutin kuluttua. Voit sulkea sovelluksen.');
  });
  $('#notify-kinds').addEventListener('change', async () => {
    const kinds = [...document.querySelectorAll('[name="notify-kind"]:checked')].map((box) => box.value);
    try {
      await account('penkki_save_push_kinds', { p_kinds: kinds });
      settings.kinds = kinds;
    } catch (error) {
      console.warn(error);
      showToast('Valinta ei tallentunut. Tarkista verkkoyhteys.');
      renderNotify();
    }
  });
  renderNotify();
}

if (typeof module !== 'undefined') module.exports = { notifyState, shouldAskNow, keyBytes, withTimeout };
