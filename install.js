'use strict';

/* Sovelluksen tallentaminen puhelimen aloitusnäytölle: kortti Treenit-välilehdellä ja rivi Profiilissa.
   Ladataan app.js:n jälkeen. app.js kutsuu renderInstall-funktiota, kun treenit muuttuvat.

   Service workeria ei ole, koska asennus ei vaadi sitä (https://web.dev/articles/install-criteria).
   Näin uusi versio tulee käyttäjille yhtä nopeasti kuin selaimessa. */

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

if (typeof window !== 'undefined') {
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
      // iPhonessa tallennetulla sovelluksella on oma muistinsa, joten selaimen treenit eivät näy siinä.
      $('#install-move').hidden = platform !== 'ios' || state.sessions.length === 0;
      $('#install-move-account').hidden = typeof window.syncAccount !== 'function';   // tilin synkronointi (social.js)
      $('#install-dialog').showModal();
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
  renderInstall();
}

if (typeof module !== 'undefined') module.exports = { devicePlatform, installOffer };
