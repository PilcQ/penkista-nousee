'use strict';

/* Auki jääneen sovelluksen päivitys: kun sovellukseen palataan ja uusi versio on julkaistu, sivu ladataan uudelleen.
   Ladataan muiden tiedostojen jälkeen.

   Uuden version tunnistaa siitä, että index.html lataa eri tiedostot tai v-numerot kuin auki oleva sivu.
   Mitään tallentamatonta ei hävitetä: jos jotain on kesken, päivitys odottaa seuraavaa paluuta.
   Säädettävät arvot ovat tässä alussa. */

const CHECK_EVERY = 60 * 1000;            // versio kysytään enintään kerran minuutissa
const CHECK_TIMEOUT = 10 * 1000;
const WORKOUT_LASTS = 3 * 60 * 60 * 1000; // näin kauan kirjauslomakkeen käytöstä treenin katsotaan olevan kesken
const RETRY_AFTER = 60 * 60 * 1000;       // sama versio ladataan uudelleen aikaisintaan tunnin päästä, jos lataus toi vanhan sivun

/** Onko julkaistu versio eri kuin auki oleva. Molemmat ovat tiedostojen osoitteita: ['app.js?v=65', …]. */
function isNewVersion(current, latest) {
  if (!latest.some((file) => file.startsWith('app.js'))) return false;   // esim. salin verkon kirjautumissivu
  return [...current].sort().join() !== [...latest].sort().join();
}

/** Voiko sivun ladata uudelleen häiritsemättä. Ajat ovat millisekunteja, 0 = ei kertaakaan. */
function canReload({ now, returnedAt, touchedAt, entryAt, unsaved }) {
  return !unsaved && touchedAt < returnedAt && now - entryAt > WORKOUT_LASTS;
}

if (typeof window !== 'undefined') {
  const INPUT_KEY = 'penkista-nousee:paivitys-syotto';
  const TRIED_KEY = 'penkista-nousee:paivitys';

  let returnedAt = 0;
  let touchedAt = 0;
  let entryAt = 0;         // kirjauslomakkeen viimeisin käyttö, 0 tallennuksen jälkeen
  let checkedAt = Date.now();
  let checking = false;
  let waiting = false;     // uusi versio odottaa, että keskeneräinen valmistuu
  let choosingFile = false;

  const filesOf = (page) => [...page.querySelectorAll('script[src], link[rel="stylesheet"]')]
    .map((el) => el.getAttribute('src') ?? el.getAttribute('href'));
  const current = filesOf(document);

  /** Kentän arvo on muu kuin se, joka siihen piirrettiin. */
  const isEdited = (field) => {
    if (field.matches('[type="checkbox"], [type="radio"]')) return field.checked !== field.defaultChecked;
    if (field.matches('select')) return [...field.options].some((o) => o.selected !== o.defaultSelected);
    return field.value !== field.defaultValue;
  };

  /** Onko jotain, mikä häviäisi. Sarjat, paino ja toistot säilyvät latauksen yli, joten niitä ei lasketa. */
  function hasUnsaved() {
    return document.querySelector('dialog[open], #toast.show, [data-form="email-code"]') !== null
      || document.activeElement?.matches('#weight, #reps') === true
      || choosingFile || feeling !== null || dateTouched || profileFormEdited || window.hasSocialDraft?.() === true
      || [...document.querySelectorAll('#note, #other, #account :is(input, select), #social :is(input, select)')].some(isEdited);
  }

  /** Lataa sivun, ellei samaa versiota ole juuri yritetty. Muisti estää turhat lataukset, jos verkko tuo vanhan sivun. */
  function reload(latest) {
    const version = latest.join();
    try {
      const tried = JSON.parse(sessionStorage.getItem(TRIED_KEY));
      if (tried?.version === version && Date.now() - tried.at < RETRY_AFTER) return;
      sessionStorage.setItem(TRIED_KEY, JSON.stringify({ version, at: Date.now() }));
      sessionStorage.setItem(INPUT_KEY, JSON.stringify(input));
    } catch { return; }
    location.reload();
  }

  async function checkVersion() {
    if (document.hidden || checking) return;
    returnedAt = Date.now();
    if (!waiting && returnedAt - checkedAt < CHECK_EVERY) return;
    checking = true;
    try {
      // ?versio: sw.js päästää kyselyn suoraan verkkoon
      const response = await fetch('./?versio', { cache: 'no-store', signal: AbortSignal.timeout(CHECK_TIMEOUT) });
      if (!response.ok) return;
      const latest = filesOf(new DOMParser().parseFromString(await response.text(), 'text/html'));
      checkedAt = Date.now();
      waiting = isNewVersion(current, latest);
      if (waiting && !document.hidden && canReload({ now: Date.now(), returnedAt, touchedAt, entryAt, unsaved: hasUnsaved() })) reload(latest);
    } catch { /* ei verkkoa: kysytään seuraavalla paluulla */ } finally {
      checking = false;
    }
  }

  // Paino ja toistot takaisin päivityksen jälkeen
  try {
    const kept = JSON.parse(sessionStorage.getItem(INPUT_KEY));
    sessionStorage.removeItem(INPUT_KEY);
    if (kept) for (const key of ['weight', 'reps']) setInput(key, kept[key]);
  } catch (error) { console.warn(error); }

  for (const type of ['pointerdown', 'keydown', 'input', 'change']) {
    document.addEventListener(type, () => { touchedAt = Date.now(); }, { capture: true, passive: true });
  }
  for (const type of ['input', 'change', 'click']) $('#lift-form').addEventListener(type, () => { entryAt = Date.now(); });
  $('#lift-form').addEventListener('submit', () => { entryAt = 0; });

  // Varmuuskopion valinta vie puhelimessa toiseen sovellukseen
  $('#import').addEventListener('click', () => { choosingFile = true; });
  for (const type of ['change', 'cancel']) $('#import-file').addEventListener(type, () => { choosingFile = false; });

  document.addEventListener('visibilitychange', checkVersion);
  window.addEventListener('pageshow', (e) => { if (e.persisted) checkVersion(); });   // selaimen Takaisin-painike
}

if (typeof module !== 'undefined') module.exports = { isNewVersion, canReload };
