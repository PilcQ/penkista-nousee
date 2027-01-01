'use strict';

/* Käyttö ilman verkkoa.

   - Sivu haetaan aina ensin verkosta, joten uusi versio näkyy heti. Muistissa oleva sivu avataan,
     jos verkko ei vastaa nopeasti. Silloin uusi versio haetaan taustalla seuraavaa avausta varten.
   - Omat tiedostot (app.js?v=22) avataan muistista ja tarkistetaan samalla verkosta. Uusi v-numero haetaan heti,
     ja jos numero unohtui kasvattaa, muutos tulee käyttöön seuraavalla avauksella.
   - vendor/-kansion tiedostojen nimessä on versio, joten ne haetaan vain kerran.
   - Tilit ja kaverit (Supabase) menevät aina suoraan verkkoon.
   - Ilmoitukset (notify.js) tulevat tänne myös silloin, kun sovellus on kiinni.

   Tiedostoluetteloa ei tarvitse ylläpitää: se luetaan index.html:stä ja fontit.css:stä. */

const CACHE = 'penkista-nousee-1';
const PAGE_WAIT = 1500;      // näin kauan uutta sivua odotetaan, ennen kuin muistissa oleva avataan
const PAGE_TIMEOUT = 15000;  // taustalla jatkuvan haun raja
const FILE_TIMEOUT = 10000;  // sen jälkeen avataan tiedoston edellinen versio, jos se on muistissa

/** Sivun omat tiedostot: src- ja href-osoitteet ilman ulkopuolisia linkkejä ja muita sivuja. */
function pageFiles(html) {
  const urls = [...html.matchAll(/\s(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
  return [...new Set(urls)].filter((url) => !/^[a-z]+:|\.html$/i.test(url));
}

/** Ilmoitus palvelimen viestistä { title, body, url, tag }. Rikkinäisestäkin viestistä näytetään jotain,
    koska Safari peruu luvan, jos ilmoitusta ei näytetä. */
function pushNotification(text) {
  let message = {};
  try { message = JSON.parse(text) ?? {}; } catch { /* näytetään yleinen teksti */ }
  return {
    title: message.title || 'Penkistä Nousee',
    options: {
      body: message.body || 'Avaa sovellus, niin näet uutiset.',
      tag: message.tag || 'penkista-nousee',
      icon: 'icons/icon-192.png',
      badge: 'icons/ilmoitus.png',   // Androidin tilapalkki: vain muoto näkyy
      data: { url: /^#[a-z-]+$/.test(message.url) ? message.url : '#treenit' },
    },
  };
}

/** Fonttitiedostot. Laajennettu merkistö (latin-ext) haetaan vasta tarvittaessa. */
function fontFiles(css) {
  return [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => `vendor/fontit/${m[1]}`).filter((url) => !url.includes('latin-ext'));
}

if (typeof self !== 'undefined' && 'clients' in self) {
  const fresh = (url) => fetch(new Request(url, { cache: 'no-cache' }));
  const save = async (cache, request, response) => {
    if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
    return response;
  };

  self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      const page = await fresh('./');
      const css = await fresh('vendor/fontit/fontit.css');
      if (!page.ok || !css.ok) throw new Error('Tiedostoja ei saatu');
      const files = [...pageFiles(await page.clone().text()), ...fontFiles(await css.text())];
      await cache.addAll(files.map((url) => new Request(url, { cache: 'no-cache' })));
      await cache.put('./', page);
      await self.skipWaiting();
    })());
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('penkista-nousee-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })());
  });

  /** Sivu: verkko ensin. Kaikki osoitteet (kutsulinkit, #välilehdet) avaavat saman index.html:n. */
  const openPage = async (event, url) => {
    const { request } = event;
    const cache = await caches.open(CACHE);
    const key = url.pathname.endsWith('.html') && !url.pathname.endsWith('/index.html') ? url.pathname : './';
    const saved = await cache.match(key);
    if (!saved) return save(cache, key, await fetch(request));
    let late = false;
    const update = (async () => {
      const response = await fetch(url.href, { cache: 'no-cache', signal: AbortSignal.timeout(PAGE_TIMEOUT) });
      if (!response.ok) return saved;   // palvelun virhesivu ei korvaa toimivaa sovellusta
      // Jos vanha sivu ehti jo aueta, uusi otetaan käyttöön vasta, kun kaikki sen tiedostot ovat muistissa.
      if (late && key === './') {
        for (const file of pageFiles(await response.clone().text())) {
          if (!await cache.match(file)) await cache.add(new Request(file, { cache: 'no-cache' }));
        }
      }
      return save(cache, key, response);
    })().catch(() => saved);
    event.waitUntil(update);
    const wait = new Promise((resolve) => { setTimeout(() => { late = true; resolve(saved); }, PAGE_WAIT); });
    return Promise.race([update, wait]);
  };

  const openFile = async (event, url) => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(event.request);
    if (saved && url.pathname.includes('/vendor/')) return saved;
    const older = saved ?? await cache.match(event.request, { ignoreSearch: true });
    const update = (async () => {
      // Ilman muistissa olevaa versiota odotetaan: hidas vastaus on silloin parempi kuin ei mitään.
      const limit = older ? { signal: AbortSignal.timeout(FILE_TIMEOUT) } : {};
      const response = await fetch(event.request, { cache: 'no-cache', ...limit });
      if (!response.ok && older) return older;
      if (response.ok) {
        // Saman tiedoston vanhat v-numerot pois
        for (const old of await cache.keys(event.request, { ignoreSearch: true })) {
          if (old.url !== event.request.url) await cache.delete(old);
        }
      }
      return save(cache, event.request, response);
    })();
    if (saved) {
      event.waitUntil(update.catch(() => {}));
      return saved;
    }
    try {
      return await update;
    } catch (error) {
      if (older) return older;
      throw error;
    }
  };

  self.addEventListener('push', (event) => {
    const { title, options } = pushNotification(event.data?.text() ?? '');
    event.waitUntil(self.registration.showNotification(title, options));
  });

  /** Avaa sovelluksen oikealta välilehdeltä: jo auki oleva ikkuna ensin. */
  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL(event.notification.data.url, self.registration.scope).href;
    event.waitUntil((async () => {
      const windows = (await self.clients.matchAll({ type: 'window' })).filter((w) => w.url.startsWith(self.registration.scope));
      const open = windows.find((w) => w.focused) ?? windows[0];
      try {
        await open.focus();
        await open.navigate(url);
      } catch {   // ei avointa ikkunaa, tai selain ei anna vaihtaa sitä
        await self.clients.openWindow(url);
      }
    })());
  });

  self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== location.origin) return;
    if (url.search === '?versio') return;   // update.js kysyy julkaistua versiota: vastaus aina verkosta
    event.respondWith(event.request.mode === 'navigate' ? openPage(event, url) : openFile(event, url));
  });
}

if (typeof module !== 'undefined') module.exports = { pageFiles, fontFiles, pushNotification };
