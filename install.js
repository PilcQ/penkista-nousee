'use strict';

/* Sovelluksen tallentaminen puhelimen aloitusnäytölle: kortti Treenit-välilehdellä ja rivi Profiilissa.
   Ladataan app.js:n jälkeen. app.js kutsuu renderInstall-funktiota, kun treenit muuttuvat.

   Service worker (sw.js) pitää sovelluksen käytössä ilman verkkoa. Se hakee sivun aina ensin verkosta,
   joten uusi versio tulee käyttäjille yhtä nopeasti kuin selaimessa. */

/** 'ios', 'android' tai null, jos laite ei ole puhelin tai tabletti. */
function devicePlatform(userAgent, touchPoints) {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  if (/Macintosh/.test(userAgent) && touchPoints > 1) return 'ios';   // iPad esiintyy Macina
  return /Android/.test(userAgent) ? 'android' : null;
}

/** Näytetäänkö kortti (card) ja profiilin rivi (row). */
function installOffer({ platform, installed, closed, invited, sessions }) {
  const row = platform !== null && !installed;
  return { card: row && !closed && !invited && sessions > 0, row };
}

/** Missä treenit ovat: tilillä ('account'), matkalla tilille ('sending'), vain tällä laitteella ('device') tai null, jos niitä ei ole. */
function transferState({ sessions, owner, unsent }) {
  if (sessions.length === 0) return null;
  if (owner === null) return 'device';
  return unsent.length === 0 ? 'account' : 'sending';
}

if (typeof window !== 'undefined') {
  // Vasta latauksen jälkeen, jotta ensimmäinen avaus ei hidastu
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.warn));
  }

  const CLOSED_KEY = 'penkista-nousee:asennus-suljettu';
  const INSTALLED_KEY = 'penkista-nousee:asennettu';
  const PENDING_INVITE_KEY = 'penkista-nousee:kutsu';   // social.js poistaa tämän, kun kutsu on käsitelty

  const platform = devicePlatform(navigator.userAgent, navigator.maxTouchPoints);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let installPrompt = null;     // Androidin asennusikkuna, kun selain tarjoaa sen
  let closedNow = false;        // sulkeminen toimii, vaikka tallennustila ei olisi käytössä

  const readFlag = (key) => { try { return localStorage.getItem(key) !== null; } catch { return false; } };
  const writeFlag = (key, on) => {
    try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* tallennustila ei käytössä */ }
  };

  window.renderInstall = () => {
    const offer = installOffer({
      platform,
      installed: standalone || readFlag(INSTALLED_KEY),
      closed: closedNow || readFlag(CLOSED_KEY),
      invited: readFlag(PENDING_INVITE_KEY),
      sessions: state.sessions.length,
    });
    $('#install-card').hidden = !offer.card;
    $('#install-row').hidden = !offer.row;
    // iPhonessa tallennetulla sovelluksella on oma muistinsa, joten vain tilillä olevat treenit näkyvät siinä.
    const transfer = platform === 'ios' ? transferState(state) : null;
    document.querySelectorAll('[data-transfer]').forEach((part) => { part.hidden = part.dataset.transfer !== transfer; });
  };

  const closeCard = () => {
    closedNow = true;
    writeFlag(CLOSED_KEY, true);
    renderInstall();
  };

  const install = async () => {
    if (installPrompt === null) {
      $('#install-ios').hidden = platform !== 'ios';
      $('#install-android').hidden = platform !== 'android';
      $('#install-dialog').showModal();
      $('#install-dialog').focus();   // muuten selain korostaisi ensimmäisen painikkeen
      return;
    }
    const prompt = installPrompt;
    installPrompt = null;       // saman ikkunan voi avata vain kerran
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'dismissed') closeCard();
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    if (platform === null) return;   // tietokoneella selain näyttää oman painikkeensa
    e.preventDefault();
    installPrompt = e;
    writeFlag(INSTALLED_KEY, false);   // selain tarjoaa asennusta vain, kun sovellusta ei ole
    renderInstall();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    writeFlag(INSTALLED_KEY, true);
    renderInstall();
  });
  window.addEventListener('hashchange', renderInstall);   // kutsun käsittely vaihtaa välilehteä

  document.querySelectorAll('[data-install]').forEach((button) => button.addEventListener('click', install));
  $('#install-close').addEventListener('click', closeCard);
  $('#install-backup').addEventListener('click', exportData);
  $('#install-account').addEventListener('click', () => {
    $('#install-dialog').close();
    location.hash = '#profiili';   // yläreunassa on kirjautuminen tai kysymys treenien tallentamisesta tilille
    window.scrollTo(0, 0);
  });
  renderInstall();
}

if (typeof module !== 'undefined') module.exports = { devicePlatform, installOffer, transferState };
