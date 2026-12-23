'use strict';

/* Käyttäjätilit, kutsulinkit ja kaverit (Supabase).
   Ladataan app.js:n jälkeen ja käyttää sen apufunktioita. Sovellus toimii ilman tätäkin tiedostoa.

   Palvelimelle menevät vain lempinimi, kaupunki, raskain nosto ja teoreettinen 1RM.
   Treenit jäävät laitteelle. Näkyvyyden tarkistaa palvelin: supabase/migrations. */

{
  // Julkinen avain on tarkoitettu selaimeen. Tietoihin pääsee vain penkki_*-funktioilla.
  const SUPABASE_URL = 'https://ucdpjogkfwougtswreta.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_7FPXqZJxDNnqaKngopoVIw_7smmd7Ie';
  const INVITE_KEY = 'penkista-nousee:kutsu';   // { token, accepted }: säilyy Googlen kirjautumissivun yli
  const SENT_KEY = 'penkista-nousee:lahetetty'; // tältä laitteelta viimeksi lähetetyt tulokset

  const VISIBILITY = { me: 'Vain minä', friends: 'Kaverit', all: 'Kaikki' };
  const FIELDS = [
    { key: 'vis_nickname', label: 'Lempinimi', initial: 'friends' },
    { key: 'vis_lift', label: 'Penkkimaksimi', initial: 'friends' },
    { key: 'vis_max', label: 'Teoreettinen maksimi', initial: 'friends' },
    { key: 'vis_city', label: 'Kaupunki', initial: 'me' },
  ];
  const HIDDEN_NAME = 'Nimetön nostaja';

  let db = null;
  let user = null;
  let profile = null;
  let friends = [];
  let invite = null;    // oma kutsulinkki: { token, expires_at }
  let incoming = null;  // avattu kutsu: { token, accepted, nickname }, nickname on null, jos linkki ei ole voimassa

  /* ---------- Apufunktiot ---------- */

  const appUrl = () => location.origin + location.pathname;
  const inviteUrl = () => `${appUrl()}?kutsu=${invite.token}`;

  function readStored(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function writeStored(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch { /* tallennustila ei käytössä */ }
  }

  async function call(name, args) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }

  /** Suorittaa painikkeen toiminnon: estää tuplapainallukset ja kertoo virheestä. */
  async function run(button, action) {
    if (button) button.disabled = true;
    try {
      await action();
    } catch (error) {
      console.error(error);
      showToast('Yhteys palvelimeen ei onnistunut. Yritä uudelleen.');
    } finally {
      if (button) button.disabled = false;
    }
  }

  function confirmDialog(title, text, action) {
    const dialog = $('#confirm-dialog');
    $('#confirm-title').textContent = title;
    $('#confirm-text').textContent = text;
    $('#confirm-ok').textContent = action;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    });
  }

  /* ---------- Piirto ---------- */

  // Suomessa lapsi voi itse suostua tietojensa käsittelyyn 13-vuotiaana (tietosuojalaki 5 §).
  const signInHtml = () => `<div class="sign-in">
      <label class="mt-4 flex min-h-11 items-center gap-3">
        <input type="checkbox" class="size-5 shrink-0"> <span>Olen vähintään 13-vuotias ja hyväksyn tietojeni käytön <a href="tietosuoja.html" class="font-semibold text-accent-dark underline">tietosuojaselosteen</a> mukaisesti.</span>
      </label>
      <button type="button" class="btn-primary mt-3" data-social="sign-in">Kirjaudu Google-tilillä</button>
    </div>`;

  const appShareHtml = `<section class="card">
      <h2 class="card-title">Kerro sovelluksesta</h2>
      <p class="mt-2 text-muted">Lähetä sovelluksen osoite kenelle vain. Tiliä ei tarvita.</p>
      <button type="button" class="btn-secondary mt-4" data-social="share-app"><i data-lucide="share-2"></i>Jaa sovellus</button>
    </section>`;

  function incomingHtml() {
    if (!incoming) return '';
    if (incoming.nickname === null) {
      return `<section class="card">
        <h1 class="card-title">Kutsulinkki ei ole voimassa</h1>
        <p class="mt-2 text-muted">Pyydä kaveriltasi uusi linkki. Voit silti käyttää treenipäiväkirjaa ilman tiliä.</p>
        <button type="button" class="btn-secondary mt-4" data-social="dismiss">Selvä</button>
      </section>`;
    }
    const name = escapeHtml(incoming.nickname);
    return `<section class="card">
      <h1 class="card-title">${name} kutsui sinut kaveriksi</h1>
      <p class="mt-2">Penkistä Nousee on ilmainen penkkipunnerruksen treenipäiväkirja.</p>
      <ul class="mt-3 grid list-disc gap-1 pl-5">
        <li>Kirjaa paino ja toistot, niin näet teoreettisen maksimisi.</li>
        <li>Seuraa kehitystäsi käyrältä.</li>
        <li>Vertaa tuloksia kavereiden kanssa.</li>
      </ul>
      ${user ? '<button type="button" class="btn-primary mt-4" data-social="accept">Lisää kaveriksi</button>'
    : signInHtml()}
      <p class="mt-3 text-sm text-muted">${profile
    ? `${name} näkee sinusta ne tiedot, jotka olet profiilissasi sallinut kavereille.`
    : `Teistä tulee kaverit, kun olet valinnut lempinimen. Valitset samalla, mitä ${name} näkee sinusta.`}</p>
      <button type="button" class="mt-2 min-h-11 text-sm font-semibold text-accent-dark" data-social="dismiss">Ei nyt</button>
    </section>`;
  }

  const friendRow = (f) => {
    const name = f.nickname ?? HIDDEN_NAME;
    const results = [
      f.lift !== null ? `Penkkimaksimi ${formatPlain(f.lift)} kg` : '',
      f.max !== null ? `Teoreettinen ${formatKg(f.max)} kg` : '',
    ].filter(Boolean);
    return `<li class="row">
      <span class="medal" aria-hidden="true">${escapeHtml([...name][0].toLocaleUpperCase('fi'))}</span>
      <div class="row-main">
        <p class="font-semibold">${escapeHtml(name)}${f.city ? ` <span class="row-sub font-normal">${escapeHtml(f.city)}</span>` : ''}</p>
        <p class="row-sub">${results.join(' • ') || 'Ei jaettuja tuloksia'}</p>
      </div>
      <button type="button" class="icon-btn" data-social="remove-friend" data-id="${escapeHtml(f.id)}" aria-label="Poista kaveri ${escapeHtml(name)}"><i data-lucide="user-minus"></i></button>
    </li>`;
  };

  function friendsHtml() {
    if (!user) {
      return `<section class="card">
        <h1 class="card-title">Treenaa kavereiden kanssa</h1>
        <p class="mt-2 text-muted">Kirjaudu, niin voit kutsua kavereita linkillä ja nähdä toistenne tulokset. Päätät itse, mitä sinusta näkyy.</p>
        ${signInHtml()}
      </section>${appShareHtml}`;
    }
    if (!profile) {
      return `<section class="card">
        <h1 class="card-title">Valitse vielä lempinimi</h1>
        <p class="mt-2 text-muted">Sen jälkeen voit kutsua kavereita.</p>
        <a href="#profiili" class="btn-primary mt-4">Avaa profiili</a>
      </section>`;
    }
    return `<section class="card">
      <h1 class="card-title">Kutsu kaveri</h1>
      <p class="mt-2 text-muted">Jaa linkki esimerkiksi WhatsAppissa. Kun kaveri kirjautuu sen kautta, teistä tulee kaverit. Linkin avaaja näkee lempinimesi.</p>
      <button type="button" class="btn-primary mt-4" data-social="share">Jaa kutsulinkki</button>
      <button type="button" class="btn-secondary mt-2" data-social="copy"><i data-lucide="copy"></i>Kopioi linkki</button>
      <p class="mt-3 text-sm text-muted">Linkki on voimassa ${new Date(invite.expires_at).toLocaleDateString('fi-FI')} asti, ja sillä voi liittyä useampi kaveri.</p>
      <button type="button" class="min-h-11 text-sm font-semibold text-accent-dark" data-social="renew">Vaihda linkki uuteen</button>
    </section>
    <section class="card">
      <h2 class="card-title">Kaverit</h2>
      <ul class="mt-2">${friends.map(friendRow).join('') || '<li class="row row-sub">Kaverisi näkyvät tässä, kun he hyväksyvät kutsun.</li>'}</ul>
    </section>`;
  }

  function renderFriends() {
    $('#social').innerHTML = incomingHtml() || friendsHtml();
    drawIcons($('#social'));
  }

  function renderAccount() {
    const box = $('#account');
    if (!user) {
      box.innerHTML = `<h1 class="card-title">Tili</h1>
        <p class="mt-2 text-muted">Tiliä tarvitset vain kavereita varten. Treenisi pysyvät tällä laitteella.</p>
        ${signInHtml()}`;
      return;
    }
    const values = profile ?? { nickname: state.name, city: '', ...Object.fromEntries(FIELDS.map((f) => [f.key, f.initial])) };
    const options = (selected) => Object.entries(VISIBILITY).map(([value, label]) =>
      `<option value="${value}"${value === selected ? ' selected' : ''}>${label}</option>`).join('');
    box.innerHTML = `<h1 class="card-title">${profile ? 'Tili ja näkyvyys' : 'Viimeistele tilisi'}</h1>
      <form id="account-form" novalidate>
        <label for="nickname" class="mt-4 block font-semibold">Lempinimi</label>
        <input id="nickname" type="text" maxlength="30" autocomplete="nickname" class="text-input mt-1" value="${escapeHtml(values.nickname)}">
        <label for="city" class="mt-4 block font-semibold">Kaupunki <span class="font-normal text-muted">Vapaaehtoinen</span></label>
        <input id="city" type="text" maxlength="60" autocomplete="address-level2" class="text-input mt-1" value="${escapeHtml(values.city ?? '')}">
        <h2 class="mt-6 font-semibold">Kuka näkee tiedon</h2>
        ${FIELDS.map((f) => `<div class="mt-2 flex items-center justify-between gap-3">
          <label for="${f.key}">${f.label}</label>
          <select id="${f.key}" class="date-input">${options(values[f.key])}</select>
        </div>`).join('')}
        <p class="mt-3 text-sm text-muted">Kaikki tarkoittaa tulevaa kaverihakua. Haku ei ole vielä käytössä, joten nyt tieto näkyy vain kavereille. Kutsulinkkisi näyttää aina lempinimesi.</p>
        <button type="submit" class="btn-primary mt-4">${profile ? 'Tallenna näkyvyys' : 'Luo tili'}</button>
      </form>
      <p class="mt-3 text-sm text-muted">Palvelimelle tallentuvat sähköpostiosoitteesi ja Google-tilisi perustiedot, tämän lomakkeen tiedot sekä maksimisi, jos jaat ne. Treenit pysyvät tällä laitteella. <a href="tietosuoja.html" class="font-semibold text-accent-dark underline">Tietosuojaseloste</a></p>
      <div class="mt-2 flex flex-wrap gap-x-6">
        <button type="button" class="min-h-11 text-sm font-semibold text-accent-dark" data-social="sign-out">Kirjaudu ulos</button>
        <button type="button" class="min-h-11 text-sm font-semibold text-red-700" data-social="delete">Poista tili</button>
      </div>`;
  }

  /* ---------- Tiedot palvelimelta ---------- */

  async function loadFriends() {
    if (!profile) return;
    const [list, links] = await Promise.all([call('penkki_friends'), call('penkki_invite')]);
    friends = list.sort((a, b) => (b.lift ?? 0) - (a.lift ?? 0));
    invite = links[0];
  }

  async function loadUser(sessionUser) {
    user = sessionUser;
    profile = null;
    friends = [];
    invite = null;
    if (!user) return;
    profile = (await call('penkki_my_profile'))[0] ?? null;
    await loadFriends();
  }

  /** Lähettää omat maksimit, jos ne ovat muuttuneet tällä laitteella edellisen lähetyksen jälkeen. */
  async function sync() {
    if (!profile) return;
    const round = (n) => Math.round(n * 10) / 10;
    const lift = getRecord(sessionWeight).best;
    const max = getRecord().best;
    const sent = readStored(SENT_KEY);
    const previous = sent?.user === user.id ? sent : null;
    // Uusi laite ilman treenejä ei saa nollata toisella laitteella tallennettuja tuloksia.
    if (!lift && !previous) return;
    const next = { user: user.id, lift: lift && round(sessionWeight(lift)), max: max && round(sessionMax(max)) };
    if (previous && previous.lift === next.lift && previous.max === next.max) return;
    try {
      await call('penkki_save_stats', { p_lift: next.lift, p_max: next.max });
      writeStored(SENT_KEY, next);
    } catch (error) {
      console.error('Tulosten lähetys epäonnistui, yritetään seuraavalla kerralla', error);
    }
  }

  /* ---------- Toiminnot ---------- */

  function setIncoming(value) {
    incoming = value;
    writeStored(INVITE_KEY, value && { token: value.token, accepted: value.accepted });
  }

  async function acceptInvite() {
    const { nickname, token } = incoming;
    const result = await call('penkki_accept_invite', { p_token: token });
    if (result === 'no_profile') {
      setIncoming({ ...incoming, accepted: true });
      location.hash = '#profiili';
      return;
    }
    setIncoming(null);
    await loadFriends();
    renderFriends();
    location.hash = '#kaverit';
    showToast(result === 'ok' ? `${nickname} on nyt kaverisi.`
      : result === 'own' ? 'Tämä on oma kutsulinkkisi. Lähetä se kaverille.'
      : 'Kutsulinkki ei ole enää voimassa.');
  }

  async function signIn(button) {
    const consent = button.closest('.sign-in').querySelector('input');
    if (!consent.checked) {
      showToast('Vahvista ensin ikäsi ja suostumuksesi.');
      consent.focus();
      return;
    }
    if (incoming) setIncoming({ ...incoming, accepted: true });
    const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl() } });
    if (error) throw error;
  }

  async function copy(message) {
    try {
      await navigator.clipboard.writeText(message);
      showToast('Linkki kopioitu. Liitä se viestiin.');
    } catch {
      window.prompt('Kopioi linkki:', message);
    }
  }

  /** Avaa laitteen oman jakovalikon. Jos sitä ei ole, kopioi viestin leikepöydälle. */
  async function share(text, url) {
    if (!navigator.share) return copy(`${text} ${url}`);
    try {
      await navigator.share({ title: 'Penkistä Nousee', text, url });
    } catch (error) {
      if (error.name !== 'AbortError') await copy(`${text} ${url}`);   // AbortError: käyttäjä sulki valikon
    }
  }

  async function signOut() {
    const { error } = await db.auth.signOut({ scope: 'local' });
    if (error) throw error;
    await loadUser(null);
    renderFriends();
    renderAccount();
  }

  async function saveAccount(form) {
    const nickname = $('#nickname').value.trim();
    if (!nickname) {
      showToast('Kirjoita lempinimi.');
      $('#nickname').focus();
      return;
    }
    const isNew = !profile;
    await call('penkki_save_profile', {
      p_nickname: nickname,
      p_city: $('#city').value,
      ...Object.fromEntries(FIELDS.map((f) => [`p_${f.key}`, form.elements[f.key].value])),
    });
    await loadUser(user);
    writeStored(SENT_KEY, null);   // näkyviin vaihdettu tulos pitää lähettää uudelleen
    await sync();
    renderAccount();
    renderFriends();
    showToast(isNew ? 'Tili on valmis.' : 'Tallennettu.');
    if (incoming?.accepted) await acceptInvite();
    else if (isNew) location.hash = '#kaverit';
  }

  const ACTIONS = {
    'sign-in': signIn,
    'sign-out': signOut,
    share: () => share('Penkistä Nousee on penkkipunnerruksen treenipäiväkirja. Lisää minut kaveriksi, niin näemme toistemme tulokset:', inviteUrl()),
    copy: () => copy(inviteUrl()),
    'share-app': () => share('Penkistä Nousee on penkkipunnerruksen treenipäiväkirja. Laske maksimisi ja seuraa kehitystäsi:', appUrl()),
    accept: acceptInvite,
    dismiss: () => { setIncoming(null); renderFriends(); location.hash = '#treenit'; },
    renew: async () => {
      if (!await confirmDialog('Vaihdetaanko kutsulinkki?', 'Aiemmin lähettämäsi linkki lakkaa toimimasta. Nykyiset kaverisi säilyvät.', 'Vaihda')) return;
      [invite] = await call('penkki_invite', { p_renew: true });
      renderFriends();
      showToast('Uusi kutsulinkki on valmis.');
    },
    'remove-friend': async (button) => {
      const friend = friends.find((f) => f.id === button.dataset.id);
      const name = friend.nickname ?? HIDDEN_NAME;
      if (!await confirmDialog(`Poistetaanko ${name} kavereista?`, 'Ette näe enää toistenne tietoja. Myös kutsulinkkisi vaihtuu.', 'Poista')) return;
      await call('penkki_remove_friend', { p_id: friend.id });
      await loadFriends();
      renderFriends();
      showToast('Kaveri poistettu.');
    },
    delete: async () => {
      if (!await confirmDialog('Poistetaanko tili?', 'Lempinimesi, jaetut tuloksesi ja kaverisi poistuvat palvelimelta pysyvästi. Tämän laitteen treenit säilyvät.', 'Poista tili')) return;
      await call('penkki_delete_account');
      writeStored(SENT_KEY, null);
      await signOut();
      showToast('Tili poistettu.');
    },
  };

  function bindSocialEvents() {
    for (const id of ['#social', '#account']) {
      $(id).addEventListener('click', (e) => {
        const button = e.target.closest('[data-social]');
        if (button) run(button, () => ACTIONS[button.dataset.social](button));
      });
    }
    $('#account').addEventListener('submit', (e) => {
      e.preventDefault();
      run(e.target.querySelector('[type="submit"]'), () => saveAccount(e.target));
    });
    // Sovellukseen palatessa haetaan kavereiden uudet tulokset. Profiililomaketta ei piirretä kesken muokkauksen.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !profile) return;
      loadFriends().then(renderFriends, (error) => console.error('Kavereiden päivitys epäonnistui', error));
    });
  }

  /* ---------- Käynnistys ---------- */

  /** Lukee osoitteesta kutsun ja kirjautumisen tuloksen. Kirjautumiskoodin (code) lukee Supabasen kirjasto. */
  function readUrl() {
    const url = new URL(location.href);
    const token = url.searchParams.get('kutsu');
    const failed = url.searchParams.has('error');
    const signedIn = url.searchParams.has('code');
    if (/^[0-9a-f-]{36}$/i.test(token ?? '')) writeStored(INVITE_KEY, { token, accepted: false });
    for (const name of ['kutsu', 'error', 'error_code', 'error_description']) url.searchParams.delete(name);
    history.replaceState(null, '', url);
    return { invited: token !== null, failed, signedIn };
  }

  /** Google-kirjautuminen näytetään vasta, kun se on kytketty päälle Supabasessa. */
  async function googleEnabled() {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    return response.ok && (await response.json()).external?.google === true;
  }

  async function start() {
    const { invited, failed, signedIn } = readUrl();
    if (!window.supabase) return;   // kirjasto ei latautunut: näkyviin jää demo
    db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: 'pkce', storageKey: 'penkista-nousee:auth' },
    });
    const { data: { session } } = await db.auth.getSession();
    if (!session && !await googleEnabled()) return;

    await loadUser(session?.user ?? null);
    const stored = readStored(INVITE_KEY);
    if (stored?.token) {
      const [info] = await call('penkki_invite_info', { p_token: stored.token });
      setIncoming({ token: stored.token, accepted: stored.accepted === true, nickname: info?.nickname ?? null });
    }

    document.querySelectorAll('[data-demo-section]').forEach((section) => { section.hidden = true; });
    $('#social').hidden = false;
    $('#account').hidden = false;
    renderFriends();
    renderAccount();
    bindSocialEvents();
    sync();

    if (failed || (signedIn && !session)) showToast('Kirjautuminen ei onnistunut. Yritä uudelleen.');
    else if (signedIn && !profile) location.hash = '#profiili';
    else if (signedIn && incoming?.accepted && incoming.nickname !== null) await acceptInvite();
    else if (signedIn || invited) location.hash = '#kaverit';
  }

  window.syncMaxes = sync;
  start().catch((error) => console.error('Tilien käynnistys epäonnistui', error));
}
