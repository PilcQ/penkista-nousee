'use strict';

/* Käyttäjätilit, treenien synkronointi, kutsulinkit ja kaverit (Supabase).
   Ladataan app.js:n jälkeen ja käyttää sen apufunktioita. Sovellus toimii ilman tätäkin tiedostoa.

   Kavereille näkyvät enintään lempinimi, kaupunki, raskain nosto, arvioitu maksimi, kuukauden kehitys,
   ennätyksen päivä ja parannus, merkit, viimeisin treenipäivä, tavoite, sali, annetut tsempit ja tieto siitä, moniko kaveri on treenannut tänään.
   Kaveripyynnön saaja näkee lähettäjän tuloksista ja merkeistä ne, jotka tämä on sallinut kavereille. Treenit ja omat tiedot
   synkronoidaan vain käyttäjän omille laitteille (sync.js). Näkyvyyden tarkistaa palvelin: supabase/migrations. */

{
  // Julkinen avain on tarkoitettu selaimeen. Tietoihin pääsee vain penkki_*-funktioilla.
  const SUPABASE_URL = 'https://ucdpjogkfwougtswreta.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_7FPXqZJxDNnqaKngopoVIw_7smmd7Ie';
  const REQUEST_TIMEOUT = 15000;
  const SIGN_OUT_WAIT = 5000;   // uloskirjautuminen ei odota hitaita hakuja tätä pidempään
  // Vaihda arvoksi true, kun Supabaseen on lisätty sähköpostin lähetyspalvelu ja viestipohjissa on koodi (README).
  const EMAIL_SIGN_IN = false;
  const EMAIL_KEY = 'penkista-nousee:sahkoposti';   // { email, sentAt }: säilyy, kun käyttäjä hakee koodin sähköpostista
  const EMAIL_CODE_MS = 60 * 60 * 1000;
  // Kuinka usein kavereiden tiedot haetaan, kun sovellus on näkyvissä. Taustalla ei haeta mitään.
  const POLL_MS = { code: 3000, active: 5000, idle: 120000 };   // koodi näytöllä, käytössä, koskematta 2 minuuttiin
  const IDLE_AFTER_MS = 2 * 60 * 1000;
  const MAX_BACKOFF_MS = 60 * 1000;   // epäonnistuneiden hakujen väli pitenee tähän asti
  const AUTH_KEY = 'penkista-nousee:auth';      // Supabasen kirjaston istunto
  const SAVED_KEY = 'penkista-nousee:kaverit';  // viimeksi haetut tiedot, jotka näytetään heti avatessa
  const GOOGLE_KEY = 'penkista-nousee:google';  // oliko Google-kirjautuminen päällä viimeksi
  const INVITE_KEY = 'penkista-nousee:kutsu';   // { token, accepted }: säilyy Googlen kirjautumissivun yli
  const AWARDS_KEY = 'penkista-nousee:nahdyt-merkit';   // { user, awards }: tällä laitteella jo juhlitut merkit
  const SENT_KEY = 'penkista-nousee:lahetetty'; // tältä laitteelta viimeksi lähetetyt tulokset

  const VISIBILITY = { me: 'Vain minä', friends: 'Kaverit', all: 'Kaikki' };
  const FIELDS = [
    { key: 'vis_nickname', label: 'Lempinimi', initial: 'friends', choices: ['friends', 'all'] },
    { key: 'vis_lift', label: 'Penkkimaksimi', initial: 'friends' },
    { key: 'vis_max', label: 'Arvioitu maksimi', initial: 'friends' },
    { key: 'vis_records', label: 'Ennätykset ja merkit', initial: 'friends' },
    { key: 'vis_last_day', label: 'Viimeisin treenipäivä', initial: 'friends', choices: ['me', 'friends'] },
    { key: 'vis_goal', label: 'Tavoite', initial: 'me', choices: ['me', 'friends'] },
    { key: 'vis_city', label: 'Kaupunki', initial: 'friends' },
    { key: 'vis_gym', label: 'Sali', initial: 'friends', choices: ['me', 'friends'] },
  ];

  // Kaveripyynnön valmiit tervehdykset. Vapaata tekstiä ei ole, jotta tuntemattomat eivät voi kirjoittaa nuorille mitä vain.
  const GREETINGS = { known: 'Moi! Tunnetaan jo 👋', gym: 'Moi! Käydään samalla salilla 💪', seen: 'Moi! Nähtiin treeneissä 🙂' };
  const SEARCH_DELAY = 350;   // ms viimeisestä kirjaimesta hakuun

  let db = null;
  let google = false;   // onko Google-kirjautuminen päällä Supabasessa
  let user = null;
  let profile = null;
  let friends = [];
  let everyone = null;  // kaikkien käyttäjien vahvistetut nostot
  let invite = null;    // oma kutsulinkki: { token, expires_at }
  let search = { text: '', results: null };   // tuttujen haku: results on null, kun ei ole haettu
  let searchTimer = null;
  let picks = null;     // vahvistajien tallentamaton valinta: Set kavereiden tunnisteita
  let friendCode = null;   // näytöllä oleva kaverikoodi: { code, expires_at }
  let seenAwards = null;   // viimeksi tarkistetut merkit: { user, shown }
  let busy = 0;         // kesken olevat painikkeiden toiminnot
  let loads = 0;        // viimeisimmän haun järjestysnumero: vanhentunut vastaus hylätään
  let polledAt = 0;
  let polling = false;
  let connected = false;   // onko tiedot haettu palvelimelta tämän avauksen aikana
  let connecting = false;
  let accountEdited = false;   // onko profiililomakkeessa tallentamattomia muutoksia
  let failures = 0;        // peräkkäiset epäonnistuneet haut
  let drawnOn = null;   // päivä, jona kaverilista piirrettiin: "Treenasi tänään" vanhenee yön yli
  let touchedAt = Date.now();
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

  /** Osoite, johon on lähetetty vielä voimassa oleva kirjautumiskoodi. */
  function pendingEmail() {
    const pending = readStored(EMAIL_KEY);
    return pending && Date.now() - pending.sentAt < EMAIL_CODE_MS ? pending.email : null;
  }

  async function call(name, args) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }

  /** Suorittaa painikkeen toiminnon: estää tuplapainallukset ja kertoo virheestä. */
  async function run(button, action) {
    if (button) button.disabled = true;
    busy += 1;
    loads += 1;
    try {
      await action();
    } catch (error) {
      console.error(error);
      showToast('Yhteys palvelimeen ei onnistunut. Yritä uudelleen.');
    } finally {
      busy -= 1;
      if (button) button.disabled = false;
    }
  }

  /* ---------- Piirto ---------- */

  // Suomessa lapsi voi itse suostua tietojensa käsittelyyn 13-vuotiaana (tietosuojalaki 5 §).
  function signInHtml() {
    const email = pendingEmail();
    if (email) {
      return `<form class="sign-in mt-4" data-form="email-code" novalidate>
        <p>Lähetimme koodin osoitteeseen <strong>${escapeHtml(email)}</strong>. Katso myös roskaposti.</p>
        <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" aria-label="Sähköpostiin tullut koodi" placeholder="Koodi" class="text-input mt-3">
        <button type="submit" class="btn-primary mt-3">Kirjaudu</button>
        <button type="button" class="mt-2 min-h-11 text-sm font-semibold text-accent-dark" data-social="other-email">Vaihda osoite tai pyydä uusi koodi</button>
      </form>`;
    }
    return `<form class="sign-in" data-form="email" novalidate>
      <p class="mt-3 text-sm text-muted">Kirjautuneena treenisi, fiiliksesi, muistiinpanosi ja profiilisi tiedot tallentuvat tilillesi, ja näet ne kaikilla laitteillasi.</p>
      <label class="mt-4 flex min-h-11 items-center gap-3">
        <input name="consent" type="checkbox" class="size-5 shrink-0"> <span>Olen vähintään 13-vuotias ja hyväksyn tietojeni käytön <a href="tietosuoja.html" class="font-semibold text-accent-dark underline">tietosuojaselosteen</a> mukaisesti.</span>
      </label>
      ${google ? '<button type="button" class="btn-primary mt-3" data-social="sign-in">Kirjaudu Google-tilillä</button>' : ''}
      ${google && EMAIL_SIGN_IN ? '<p class="mt-4 text-sm text-muted">Tai kirjaudu sähköpostiin tulevalla koodilla:</p>' : ''}
      ${EMAIL_SIGN_IN ? `<input name="email" type="email" autocomplete="email" aria-label="Sähköpostiosoite" placeholder="Sähköpostiosoite" class="text-input mt-3">
      <button type="submit" class="btn-secondary mt-2">Lähetä koodi</button>` : ''}
    </form>`;
  }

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
        <li>Kirjaa paino ja toistot, niin näet arvioidun maksimisi.</li>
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

  const isDeclined = (f) => f.lift !== null && f.declined_lift === f.lift;

  const undoDeclineButton = (f) => `<button type="button" class="min-h-11 text-sm font-semibold text-accent-dark" data-social="undo-decline" data-id="${escapeHtml(f.id)}">Peru valintasi</button>`;

  function confirmButtons(f) {
    const id = escapeHtml(f.id);
    return `<div class="confirm-actions">
      <button type="button" class="btn-secondary" data-social="confirm" data-id="${id}">Vahvista ${formatPlain(f.lift)} kg</button>
      <button type="button" class="btn-secondary" data-social="decline" data-id="${id}">En vahvista</button>
    </div>`;
  }

  /** Toinen kaveri on jo vahvistanut noston. Vahvistajien määrää voi kasvattaa, mutta siitä ei muistuteta. */
  const confirmTooButton = (f) => `<button type="button" class="min-h-11 text-sm font-semibold text-accent-dark" data-social="confirm" data-id="${escapeHtml(f.id)}">Vahvista sinäkin ${formatPlain(f.lift)} kg</button>`;

  const friendRow = (f) => {
    const name = f.nickname ?? HIDDEN_NAME;
    const results = [
      f.lift !== null ? `Penkkimaksimi ${formatPlain(f.lift)} kg` : '',
      (f.max ?? null) !== null ? `Arvio ${formatKg(f.max)} kg` : '',
      (f.goal ?? null) !== null ? `Tavoite ${formatPlain(f.goal)} kg` : '',
    ].filter(Boolean);
    const actions = (f.asks_me && !isDeclined(f) ? confirmButtons(f) : '') + cheerButtons(f);
    return `<li class="row friend-row">
      <span class="medal" aria-hidden="true">${escapeHtml([...name][0].toLocaleUpperCase('fi'))}</span>
      <div class="row-main">
        <p class="font-semibold">${escapeHtml(name)}${f.city ? ` <span class="row-sub font-normal">${escapeHtml(f.city)}</span>` : ''}</p>
        ${f.last_day ? `<p class="row-sub">${lastDayText(f.last_day, toIsoDate())}</p>` : ''}
        ${f.trains_home || f.gym ? `<p class="row-sub">${f.trains_home ? 'Treenaa kotona' : `Sali: ${escapeHtml(f.gym)}`}</p>` : ''}
        <p class="row-sub">${results.map((r) => `<span class="whitespace-nowrap">${r}</span>`).join(' • ') || 'Ei jaettuja tuloksia'}</p>
        ${recordsHtml(f)}
        ${f.lift !== null ? `<p class="mt-1">${confirmationBadge(f.lift, f.confirmed_lift, f.confirm_count, isDeclined(f) ? 'Et vahvistanut' : undefined)}</p>` : ''}
        ${f.asks_me && isDeclined(f) ? undoDeclineButton(f) : !f.asks_me && f.can_confirm && !isDeclined(f) ? confirmTooButton(f) : ''}
      </div>
      ${f.demo ? demoTag : `<button type="button" class="icon-btn" data-social="remove-friend" data-id="${escapeHtml(f.id)}" aria-label="Poista kaveri ${escapeHtml(name)}"><i data-lucide="user-minus"></i></button>`}
      ${actions ? `<div class="row-actions">${actions}</div>` : ''}
    </li>`;
  };

  // Samat sanat ovat puhelimen ilmoituksessa: penkki.claim_pushes, supabase/migrations.
  const CHEERS = { '🔥': 'Kova!', '💪': 'Vahva!', '👏': 'Hienoa!' };

  /** Tsempit kaverin raskaimmalle nostolle. Uusi painallus peruu tsempin. */
  function cheerButtons(f) {
    if (f.demo || f.lift === null || isDeclined(f)) return '';
    return `<div class="cheers" role="group" aria-label="Tsemppaa kaveria: ${escapeHtml(f.nickname ?? HIDDEN_NAME)}, ${formatPlain(f.lift)} kg">
      <p class="cheers-title" aria-hidden="true">Tsemppaa kaveria</p>
      <div class="cheers-buttons">${Object.entries(CHEERS).map(([emoji, word]) => `<button type="button" data-social="cheer" data-id="${escapeHtml(f.id)}" data-emoji="${emoji}" aria-pressed="${f.cheer === emoji}"><span class="emoji" aria-hidden="true">${emoji}</span>${word}</button>`).join('')}</div>
      ${f.cheer ? `<p class="cheers-sent">✓ Lähetit: ${CHEERS[f.cheer]}</p>` : ''}
    </div>`;
  }

  /** Kavereiden tsempit omalle ennätykselle. */
  function ownCheersHtml() {
    const cheers = friends.filter((f) => f.cheered_me);
    if (cheers.length === 0) return '';
    return `<section class="card">
      <h2 class="card-title">Ennätystäsi tsempataan</h2>
      <ul class="mt-2">${cheers.map((f) => `<li class="flex min-h-11 items-center gap-3"><span class="text-2xl" aria-hidden="true">${f.cheered_me}</span> <span class="min-w-0 break-words"><span class="font-semibold">${escapeHtml(f.nickname ?? HIDDEN_NAME)}:</span> ${CHEERS[f.cheered_me]}</span></li>`).join('')}</ul>
    </section>`;
  }

  /** Kaverin viimeisin ennätys ja merkit, jos hän näyttää ne. Nimet avautuvat napauttamalla. */
  function recordsHtml(f) {
    const badges = badgesFromCodes(f.badges);
    const record = f.lift !== null && f.record_date
      ? `<p class="row-sub">Ennätys ${formatDate(f.record_date)}${f.record_gain !== null ? `, +${formatPlain(f.record_gain)} kg` : ''}</p>` : '';
    return record + badgeDetails(badges, { key: f.id ?? '' });
  }

  /* Tuttujen haku ja kaveripyynnöt */

  function requestHtml(r) {
    const id = escapeHtml(r.id);
    const name = escapeHtml(r.nickname);
    const results = [['Penkkimaksimi', r.lift === null ? null : formatPlain(r.lift)], ['Arvioitu maksimi', r.max === null ? null : formatKg(r.max)]]
      .filter(([, kg]) => kg !== null);
    const badges = badgesFromCodes(r.badges);
    return `<section class="card" aria-label="Kaveripyyntö: ${name}">
      <h2 class="card-title">Kaveripyyntö</h2>
      <div class="row">
        <span class="medal" aria-hidden="true">${escapeHtml([...r.nickname][0].toLocaleUpperCase('fi'))}</span>
        <div class="row-main">
          <p class="font-semibold">${name}</p>
          ${GREETINGS[r.greeting] ? `<p>”${GREETINGS[r.greeting]}”</p>` : ''}
          ${r.same_gym ? '<p class="row-sub">Merkinnyt saman salin kuin sinä</p>' : ''}
        </div>
      </div>
      ${results.length + badges.length === 0 ? '' : `<div class="request-info">
        ${results.map(([label, kg]) => `<p class="flex justify-between gap-3"><span>${label}</span><strong class="whitespace-nowrap">${kg} kg</strong></p>`).join('')}
        ${badgeDetails(badges, { key: `pyynto-${r.id}`, shown: topBadges(badges, 3), type: 'badges-toggle' })}
      </div>`}
      <button type="button" class="btn-primary mt-3" data-social="answer-request" data-answer="accept" data-id="${id}">Hyväksy</button>
      <button type="button" class="btn-secondary mt-2" data-social="answer-request" data-answer="decline" data-id="${id}">Hylkää</button>
      <button type="button" class="mx-auto mt-1 block min-h-11 px-3 text-sm font-semibold text-accent-dark" data-social="answer-request" data-answer="block" data-id="${id}">Estä ${name}</button>
      <p class="mt-1 text-sm text-muted">${name} näkee kavereille sallimasi tiedot vasta, jos hyväksyt. Hylkäämisestä tai estämisestä ei kerrota lähettäjälle.</p>
    </section>`;
  }

  /** Lupa löytämiseen kysytään kerran. Sen jälkeen valinta on profiilissa. */
  const findableHtml = () => (profile.findable !== null ? '' : `<section class="card">
      <h2 class="card-title">Saavatko tutut löytää sinut?</h2>
      <p class="mt-2">Muut käyttäjät voivat silloin etsiä sinut lempinimellä ja lähettää kaveripyynnön. Tuloksiasi haku ei näytä.</p>
      <button type="button" class="btn-primary mt-4" data-social="findable" data-value="yes">Kyllä, minut saa löytää</button>
      <button type="button" class="btn-secondary mt-2" data-social="findable" data-value="no">Ei kiitos</button>
      <p class="mt-3 text-sm text-muted">Voit muuttaa valintaa Profiilissa.</p>
    </section>`);

  /** Painike tai tila hakutuloksen ja Hall of Famen riville. */
  function relationHtml({ id, relation }) {
    if (relation === 'friend') return '<span class="badge badge-quiet">Kaverisi</span>';
    if (relation === 'received') return '<span class="badge badge-pending">Pyysi sinua kaveriksi</span>';
    if (relation === 'sent') {
      return `<span class="badge badge-quiet">Pyyntö lähetetty</span>
        <button type="button" class="min-h-11 px-2 text-sm font-semibold text-accent-dark" data-social="cancel-request" data-id="${escapeHtml(id)}">Peru</button>`;
    }
    return `<button type="button" class="btn-secondary add-friend" data-social="add-friend" data-id="${escapeHtml(id)}">Lisää kaveriksi</button>`;
  }

  function searchResultsHtml() {
    const { text, results } = search;
    if (text.length < 2 || results === null) return '';
    if (results.length === 0) {
      return `<p class="mt-3">${text.length < 3 ? 'Kirjoita vähintään 3 kirjainta tai koko lempinimi.'
        : 'Ketään ei löytynyt. Tuttusi ei ehkä ole sallinut löytämistä. Lähetä silloin kutsulinkki.'}</p>`;
    }
    return `<ul class="mt-2">${results.map((r) => `<li class="row search-row">
      <span class="medal" aria-hidden="true">${escapeHtml([...r.nickname][0].toLocaleUpperCase('fi'))}</span>
      <div class="row-main"><p class="font-semibold">${escapeHtml(r.nickname)}</p>${r.city ? `<p class="row-sub">${escapeHtml(r.city)}</p>` : ''}</div>
      <div class="ml-auto flex items-center">${relationHtml(r)}</div>
    </li>`).join('')}</ul>`;
  }

  const searchHtml = () => `<section class="card">
      <h2 class="card-title">Etsi tuttuja</h2>
      <form class="search-field mt-3" data-form="search" role="search" novalidate>
        <i data-lucide="search"></i>
        <input id="friend-search" type="search" maxlength="30" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" aria-label="Tutun lempinimi" placeholder="Tutun lempinimi" class="text-input">
        <button type="submit" class="sr-only" tabindex="-1">Etsi</button>
      </form>
      <div id="search-results" aria-live="polite">${searchResultsHtml()}</div>
      <p class="mt-3 text-sm text-muted">Löydät vain ne, jotka ovat sallineet sen.</p>
    </section>`;

  async function runSearch() {
    clearTimeout(searchTimer);
    const { text } = search;
    const results = text.length < 2 ? null : await call('penkki_search', { p_name: text });
    if (text !== search.text) return;   // haku ehti muuttua
    search.results = results;
    if ($('#search-results')) $('#search-results').innerHTML = searchResultsHtml();
  }

  /** Kysyy tervehdyksen. Palauttaa sen tunnisteen, tyhjän ilman tervehdystä tai null, jos ikkuna suljettiin. */
  function askGreeting(name) {
    const dialog = $('#request-dialog');
    $('#request-title').textContent = `Lisää ${name} kaveriksi`;
    $('#request-greetings').innerHTML = [...Object.entries(GREETINGS), ['', 'Ilman tervehdystä']].map(([key, label], i) =>
      `<label><input type="radio" name="greeting" value="${key}"${i === 0 ? ' checked' : ''}> <span>${label}</span></label>`).join('');
    $('#request-info').textContent = `${name} näkee pyynnössä lempinimesi sekä tuloksesi ja merkkisi, jos olet sallinut ne kavereille. ${
      profile.gym && profile.vis_gym !== 'me' ? 'Jos teillä on sama sali, sekin kerrotaan. ' : ''}Muut tietonne näkyvät toisillenne vasta, kun pyyntö on hyväksytty.`;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'send' ? dialog.querySelector(':checked').value : null), { once: true });
    });
  }

  /** Haun ja listojen tila uudelleen palvelimelta pyynnön jälkeen. */
  async function refreshRequests() {
    await Promise.all([refresh(), runSearch()]);
    renderFriends();
  }

  /** Mitä omalta riviltä puuttuu kaikkien käyttäjien Hall of Famessa, tai null. */
  function privateDetails() {
    if (!profile) return null;
    const [max, badges] = [profile.vis_max !== 'all', profile.vis_records !== 'all'];
    if (max && badges) return 'Arviosi ja merkkisi eivät näy';
    return max ? 'Arviosi ei näy' : badges ? 'Merkkisi eivät näy' : null;
  }

  const askedIds = () => friends.filter((f) => f.is_asked).map((f) => f.id);
  const pickedIds = () => (picks === null ? askedIds() : friends.filter((f) => picks.has(f.id)).map((f) => f.id));

  /** Tallennuspainike näkyy, kun valinta on muuttunut tai kukaan valituista ei ole enää vastaamassa. */
  function askActionHtml() {
    const ids = pickedIds();
    const same = ids.length === askedIds().length && ids.every((id) => askedIds().includes(id));
    if (same && (profile.ask_open || ids.length > 0)) return '';
    return `<button type="button" class="btn-primary mt-3" data-social="ask">${
      ids.length === 0 ? 'Pyydä kaikilta kavereilta' : `Pyydä valituilta (${ids.length})`}</button>`;
  }

  /** Vahvistajien valinta omalle nostolle. Yhdestä kaverista ei ole mitään valittavaa. */
  function askHtml() {
    const own = getSharedRecord(sessionWeight).best;
    const lift = own && sessionWeight(own);
    if (!own || profile.vis_lift === 'me' || (profile.confirmed_lift ?? 0) >= lift) return '';
    if (friends.length < 2 && !profile.ask_chosen) return '';
    const status = !profile.ask_chosen ? 'Pyyntö näkyy nyt kaikille kavereillesi.'
      : profile.ask_open ? 'Pyyntö näkyy nyt vain valitsemillesi kavereille.'
      : 'Kukaan valitsemistasi kavereista ei ole enää vahvistamassa. Valitse toinen kaveri tai pyydä kaikilta.';
    const picked = new Set(pickedIds());
    return `<section class="card">
      <h2 class="card-title">Kuka vahvistaa nostosi ${formatPlain(lift)} kg?</h2>
      <p class="mt-2${profile.ask_open ? ' text-muted' : ' font-semibold'}">${status}</p>
      <fieldset class="mt-2">
        <legend class="text-sm text-muted">Jos et valitse ketään, pyyntö menee kaikille.</legend>
        ${friends.map((f) => `<label class="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="ask" value="${escapeHtml(f.id)}" class="size-5 shrink-0"${picked.has(f.id) ? ' checked' : ''}> <span>${escapeHtml(f.nickname ?? HIDDEN_NAME)}</span>
        </label>`).join('')}
      </fieldset>
      <div id="ask-action">${askActionHtml()}</div>
      <p class="mt-2 text-sm text-muted">Valinta on voimassa myös seuraaville nostoillesi, kunnes muutat sitä. Muut kaverit näkevät tuloksesi, jos olet jakanut sen.</p>
    </section>`;
  }

  /** Odottavien kaveri- ja vahvistuspyyntöjen määrä alapalkin Kaverit-painikkeessa. */
  function renderRequestCount() {
    const n = friends.filter((f) => f.asks_me && !isDeclined(f)).length + (profile?.requests.length ?? 0);
    const badge = $('#request-count');
    badge.hidden = n === 0;
    badge.innerHTML = `<span aria-hidden="true">${n > 9 ? '9+' : n}</span><span class="sr-only">, ${n} ${n === 1 ? 'odottava pyyntö' : 'odottavaa pyyntöä'}</span>`;
  }

  /** Kutsulinkki QR-koodina. Ilman kirjastoa näytetään pelkkä kirjoitettava koodi. */
  function qrHtml() {
    if (!window.qrcode) return '';
    const qr = qrcode(0, 'M');   // 0 = pienin koko, johon linkki mahtuu
    qr.addData(inviteUrl());
    qr.make();
    return `<p class="mt-2 text-muted">Kaveri skannaa QR-koodin puhelimensa kameralla ja pääsee kutsuusi.</p>
      <div class="mx-auto mt-3 max-w-60">${qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true, alt: 'Kutsulinkkisi QR-koodina' })}</div>`;
  }

  const demoFriendsHtml = () => `<section class="card">
      <h2 class="card-title">Kaverit</h2>
      <ul class="mt-2">${DEMO_FRIENDS.map(friendRow).join('')}</ul>
      <p class="mt-3 text-sm text-muted">DEMO-kaverit ovat esimerkkejä. Ne häviävät, kun saat ensimmäisen oikean kaverin.</p>
    </section>`;

  function friendsHtml() {
    if (!user) {
      return `<section class="card">
        <h1 class="card-title">Treenaa kavereiden kanssa</h1>
        <p class="mt-2 text-muted">Kirjaudu, niin voit kutsua kavereita linkillä ja nähdä toistenne tulokset. Päätät itse, mitä sinusta näkyy.</p>
        ${signInHtml()}
      </section>${demoFriendsHtml()}${appShareHtml}`;
    }
    if (!profile) {
      return `<section class="card">
        <h1 class="card-title">Valitse vielä lempinimi</h1>
        <p class="mt-2 text-muted">Sen jälkeen voit kutsua kavereita.</p>
        <a href="#profiili" class="btn-primary mt-4">Avaa profiili</a>
      </section>`;
    }
    const inviteHtml = `<section class="card">
      <${friends.length === 0 ? 'h1' : 'h2'} class="card-title">Kutsu kaveri</${friends.length === 0 ? 'h1' : 'h2'}>
      <p class="mt-2 text-muted">Jaa linkki esimerkiksi WhatsAppissa. Kun kaveri kirjautuu sen kautta, teistä tulee kaverit. Linkin avaaja näkee lempinimesi.</p>
      <button type="button" class="btn-primary mt-4" data-social="share">Jaa kutsulinkki</button>
      <button type="button" class="btn-secondary mt-2" data-social="copy"><i data-lucide="copy"></i>Kopioi linkki</button>
      <p class="mt-3 text-sm text-muted">Linkki on voimassa ${new Date(invite.expires_at).toLocaleDateString('fi-FI')} asti, ja sillä voi liittyä useampi kaveri.</p>
      <button type="button" class="min-h-11 text-sm font-semibold text-accent-dark" data-social="renew">Vaihda linkki uuteen</button>
    </section>
    <section class="card">
      <h2 class="card-title">Kaveri vieressä?</h2>
      ${friendCode ? `${qrHtml()}<p class="mt-3 text-muted">${window.qrcode ? 'Jos kaverilla on jo sovellus, hän voi myös kirjoittaa tämän koodin siellä samaan kohtaan:' : 'Kaveri kirjoittaa tämän koodin omassa sovelluksessaan samaan kohtaan:'}</p>
      <p class="mt-3 text-center text-4xl font-extrabold tracking-widest" aria-label="Kaverikoodisi ${[...friendCode.code].join(' ')}">${friendCode.code.slice(0, 3)} ${friendCode.code.slice(3)}</p>
      <p class="mt-2 text-center text-sm text-muted">Voimassa klo ${new Date(friendCode.expires_at).toLocaleTimeString('fi-FI', { hour: 'numeric', minute: '2-digit' })} asti</p>`
    : `<p class="mt-2 text-muted">Näytä QR-koodi kaverille tai kirjoita kaverin koodi.</p>
      <button type="button" class="btn-secondary mt-4" data-social="show-code">Näytä koodini</button>`}
      <form class="mt-4 flex gap-2" data-form="friend-code" novalidate>
        <input id="friend-code" name="code" type="text" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Kaverin koodi" placeholder="Kaverin koodi" class="text-input min-w-0 flex-1">
        <button type="submit" class="btn-secondary" style="width: auto">Lisää</button>
      </form>
    </section>`;
    // Ensimmäistä kaveria etsivälle kutsuminen on tärkeintä, muille kaverit.
    const top = `${profile.requests.map(requestHtml).join('')}${findableHtml()}`;
    if (friends.length === 0) return `${top}${searchHtml()}${inviteHtml}${askHtml()}${demoFriendsHtml()}`;
    return `${top}${ownCheersHtml()}${searchHtml()}
    <section class="card">
      <h1 class="card-title">Kaverit</h1>
      <ul class="mt-2">${friends.map(friendRow).join('')}</ul>
    </section>
    ${askHtml()}
    ${inviteHtml}`;
  }

  function renderFriends() {
    drawnOn = toIsoDate();
    // Kesken oleva koodi ja näppäimistö säilyvät, kun lista päivittyy.
    const typed = $('#friend-code')?.value ?? '';
    const typing = ['friend-code', 'friend-search'].find((id) => document.activeElement?.id === id);
    const caret = typing ? document.activeElement.selectionStart : null;
    const open = new Set([...document.querySelectorAll('.friend-badges[open]')].map((d) => d.dataset.id));
    $('#social').innerHTML = (connected || failures === 0 ? '' : '<p id="offline-note" class="text-sm text-muted" role="status">Ei yhteyttä palvelimeen. Näet viimeksi haetut tiedot.</p>')
      + (incomingHtml() || friendsHtml());
    for (const details of document.querySelectorAll('.friend-badges')) details.open = open.has(details.dataset.id);
    if ($('#friend-code')) $('#friend-code').value = typed;
    if ($('#friend-search')) $('#friend-search').value = search.text;
    if (typing && $(`#${typing}`)) {
      $(`#${typing}`).focus({ preventScroll: true });
      $(`#${typing}`).setSelectionRange(caret, caret);
    }
    drawIcons($('#social'));
    renderRequestCount();
    if (connected || !user) saveSocial();
    setSocial({
      friends, everyone, confirmed: profile?.confirmed_lift ?? null, declined: profile?.declined_lift ?? null,
      confirmCount: profile?.confirm_count ?? 0, awards: profile?.awards ?? null,
      friendsToday: profile?.friends_today ?? 0,
      maxHidden: profile?.vis_max === 'me',
      privateDetails: privateDetails(),
      relationHtml,
    });
  }

  function renderAccount() {
    const box = $('#account');
    accountEdited = false;
    if (!user) {
      box.innerHTML = `<h1 class="card-title">Tili</h1>
        <p class="mt-2 text-muted">Tilillä näet treenisi kaikilla laitteillasi ja voit kutsua kavereita. Ilman tiliä treenisi pysyvät tällä laitteella.</p>
        ${signInHtml()}`;
      return;
    }
    const values = profile ?? { nickname: state.name, city: '', gym: '', trains_home: false, findable: null, blocked: [], joint: true, ...Object.fromEntries(FIELDS.map((f) => [f.key, f.initial])) };
    const options = ({ key, initial, choices = Object.keys(VISIBILITY) }) => choices.map((value) =>
      `<option value="${value}"${value === (values[key] ?? initial) ? ' selected' : ''}>${VISIBILITY[value]}</option>`).join('');
    box.innerHTML = `<h1 class="card-title">${profile ? 'Tili ja näkyvyys' : 'Viimeistele tilisi'}</h1>
      <form id="account-form" data-form="account" novalidate>
        <label for="nickname" class="mt-4 block font-semibold">Lempinimi</label>
        <input id="nickname" type="text" maxlength="30" autocomplete="nickname" class="text-input mt-1" value="${escapeHtml(values.nickname)}">
        <label class="mt-2 flex min-h-11 items-center gap-3">
          <input name="findable" type="checkbox" class="size-5 shrink-0"${values.findable ? ' checked' : ''}> <span class="font-semibold">Minut saa löytää lempinimellä</span>
        </label>
        <p class="text-sm text-muted">Muut käyttäjät voivat silloin etsiä sinut ja lähettää sinulle kaveripyynnön, vaikka lempinimesi näkyisi muuten vain kavereille.</p>
        <label for="city" class="mt-4 block font-semibold">Kaupunki <span class="font-normal text-muted">Vapaaehtoinen</span></label>
        <input id="city" type="text" maxlength="60" autocomplete="address-level2" class="text-input mt-1" value="${escapeHtml(values.city ?? '')}">
        <label for="gym" class="mt-4 block font-semibold">Sali <span class="font-normal text-muted">Vapaaehtoinen</span></label>
        <input id="gym" type="text" maxlength="60" autocomplete="off" class="text-input mt-1" value="${escapeHtml(values.gym ?? '')}"${values.trains_home ? ' disabled' : ''}>
        <label class="mt-1 flex min-h-11 items-center gap-3">
          <input name="trains_home" type="checkbox" class="size-5 shrink-0"${values.trains_home ? ' checked' : ''}> <span class="font-semibold">Treenaan kotona</span>
        </label>
        <p class="text-sm text-muted">Kun lähetät kaveripyynnön, saaja näkee, jos teillä on sama sali. Salin nimen näkevät vain kaverit. Jos valitset alla Vain minä, kumpaakaan ei näytetä.</p>
        <h2 class="mt-6 font-semibold">Kuka näkee tiedon</h2>
        ${FIELDS.map((f) => `<div class="mt-2 flex items-center justify-between gap-3">
          <label for="${f.key}">${f.label}</label>
          <select id="${f.key}" class="date-input">${options(f)}</select>
        </div>`).join('')}
        <p class="mt-3 text-sm text-muted">Jos penkkimaksimisi näkyy kaikille, se pääsee kaikkien käyttäjien Hall of Fameen, kun kaveri on vahvistanut sen. Lempinimesi, arvioitu maksimisi ja merkkisi näkyvät siellä vain, jos valitset niillekin Kaikki. Muut tiedot, myös ennätyksen päivä ja parannus, näkyvät enintään kavereille. Kutsulinkkisi näyttää aina lempinimesi.</p>
        <p class="mt-2 text-sm text-muted">Ennätyksen päivä ja parannus sekä merkit näkyvät kavereille vain, jos myös tuloksesi näkyy heille. Paino-, kehitys- ja haastemerkit näkyvät vain niille, jotka näkevät myös arvioidun maksimisi. Oman painon merkkiä ei näytetä muille.</p>
        <label class="mt-4 flex min-h-11 items-center gap-3">
          <input name="joint" type="checkbox" class="size-5 shrink-0"${values.joint ? ' checked' : ''}> <span class="font-semibold">Laske minut mukaan yhteistreeneihin</span>
        </label>
        <p class="text-sm text-muted">Saat merkin, kun sinä ja kaverisi treenaatte samana päivänä. Merkki ja etusivun rivi kertovat vain kavereiden määrän, eivät nimiä. Viimeisin treenipäiväsi näkyy kaverilistassa nimelläsi, jos olet sallinut sen yllä. Jos piilotat sen eikä kaverillasi ole muita kavereita, hän voi silti päätellä määrästä, että treenasit.</p>
        <button type="submit" class="btn-primary mt-4">${profile ? 'Tallenna näkyvyys' : 'Luo tili'}</button>
      </form>
      ${values.blocked.length === 0 ? '' : `<h2 class="mt-6 font-semibold">Estetyt</h2>
      <ul>${values.blocked.map((b) => `<li class="row"><span class="row-main">${escapeHtml(b.nickname)}</span>
        <button type="button" class="min-h-11 text-sm font-semibold text-accent-dark" data-social="unblock" data-id="${escapeHtml(b.id)}">Poista esto</button></li>`).join('')}</ul>`}
      <p id="sync-status" class="mt-3 text-sm"></p>
      <p class="mt-3 text-sm text-muted">Treenit, fiilikset, muistiinpanot ja profiilin tiedot näkyvät sovelluksessa vain sinulle, lukuun ottamatta tietoja, jotka olet yllä sallinut. <a href="tietosuoja.html" class="font-semibold text-accent-dark underline">Tietosuojaseloste</a></p>
      <div class="mt-2 flex flex-wrap gap-x-6">
        <button type="button" class="min-h-11 text-sm font-semibold text-accent-dark" data-social="sign-out">Kirjaudu ulos</button>
        <button type="button" class="min-h-11 text-sm font-semibold text-red-700" data-social="delete">Poista tili</button>
      </div>`;
    renderSyncStatus();
  }

  const isAttached = () => user !== null && state.owner === user.id;
  const sessionCount = (n) => `${n} ${n === 1 ? 'treeni' : 'treeniä'}`;

  function renderSyncStatus() {
    const status = $('#sync-status');
    if (!status) return;
    const waiting = state.unsent.length + Object.keys(state.unsentProfile).length;
    status.textContent = !isAttached() ? 'Treenisi eivät vielä synkronoidu. Ota synkronointi käyttöön sivun yläreunasta.'
      : waiting === 0 ? 'Treenisi ja tietosi ovat tallessa tililläsi ✓'
      : 'Uusimmat muutokset ovat vielä vain tällä laitteella. Ne lähtevät tilillesi, kun verkkoyhteys toimii.';
  }

  /** Treenit, joista pitää kysyä, kuuluvatko ne kirjautuneelle. null, jos kysyttävää ei ole. */
  function offeredSessions() {
    if (!user) return null;
    if (!isAttached()) return state.sessions;
    const device = state.skipDevice ? null : readSlot(null);
    return device?.sessions.length ? device.sessions : null;
  }

  function renderOffer() {
    const box = $('#sync-offer');
    const sessions = offeredSessions();
    box.hidden = sessions === null;
    if (sessions === null) return;
    const n = sessions.length;
    box.innerHTML = `<h2 class="card-title">Näytä treenisi kaikilla laitteillasi</h2>
      <p class="mt-2">${n === 0 ? 'Treenisi ja profiilisi tiedot tallentuvat tilillesi.'
    : `Tällä laitteella on ${sessionCount(n)}. ${n === 1 ? 'Se yhdistetään' : 'Ne yhdistetään'} tilisi treeneihin, eikä mitään poisteta.`}</p>
      <p class="mt-2 text-sm text-muted">Tilille tallentuvat treenit, fiilikset, muistiinpanot, nimi, tavoite, sukupuoli, syntymävuosi ja paino. Sovelluksessa ne näkyvät vain sinulle, lukuun ottamatta tietoja, jotka sallit kavereille. <a href="tietosuoja.html" class="font-semibold text-accent-dark underline">Tietosuojaseloste</a></p>
      <button type="button" class="btn-primary mt-4" data-social="attach">${n === 0 ? 'Ota käyttöön' : 'Tallenna tililleni'}</button>
      ${n === 0 ? '' : `<button type="button" class="btn-secondary mt-2" data-social="not-mine">${n === 1 ? 'Treeni ei ole minun' : 'Treenit eivät ole minun'}</button>`}`;
  }

  /* ---------- Tiedot palvelimelta ---------- */

  const byLift = (list) => list.sort((a, b) => (b.lift ?? 0) - (a.lift ?? 0) || a.id.localeCompare(b.id));

  /** Tallentaa näytetyt tiedot laitteelle. Uloskirjautuneelta ne poistetaan. */
  function saveSocial() {
    writeStored(SAVED_KEY, profile && { user: user.id, day: toIsoDate(), profile, friends, everyone, invite });
  }

  const fetchFriends = () => Promise.all([call('penkki_friends'), call('penkki_invite'), call('penkki_hall_of_fame')]);

  async function loadFriends() {
    if (!profile) return;
    loads += 1;
    setFriends(await fetchFriends());
  }

  function setFriends([list, links, best]) {
    everyone = best;
    friends = byLift(list);
    invite = links[0];
  }

  /** Hakee kaverit ja tiedon siitä, onko oma nosto vahvistettu. */
  async function refresh() {
    const [mine] = await Promise.all([call('penkki_my_profile'), loadFriends()]);
    if (profile && mine[0]) profile = mine[0];
  }

  /** Hakee uudet kaverit, tulokset ja vahvistukset, ja piirtää näkymän vain, jos jokin muuttui.
      Kaikkien käyttäjien lista haetaan muutoksen jälkeen tai pyydettäessä. */
  async function poll(withEveryone = false) {
    if (polling) return;   // hitaalla yhteydellä uusi haku hylkäisi aina edellisen vastauksen
    polling = true;
    const load = ++loads;
    polledAt = Date.now();
    try {
      const [[mine], list] = await Promise.all([call('penkki_my_profile'), call('penkki_friends')]);
      failures = 0;
      if (load !== loads || !mine) return;
      const changed = JSON.stringify([mine, byLift(list)]) !== JSON.stringify([profile, friends]);
      if (!changed && !withEveryone) return;
      const best = await call('penkki_hall_of_fame');
      if (load !== loads) return;
      if (!changed && JSON.stringify(best) === JSON.stringify(everyone)) return;

      const known = new Set(friends.map((f) => f.id));
      const added = list.find((f) => !known.has(f.id));
      const request = mine.requests.find((r) => !profile.requests.some((old) => old.id === r.id));
      const confirmed = (mine.confirmed_lift ?? 0) > (profile.confirmed_lift ?? 0);
      const cheered = list.find((f) => f.cheered_me && friends.some((old) => old.id === f.id && old.cheered_me !== f.cheered_me));
      const confirmedToo = !confirmed && mine.confirmed_lift === profile.confirmed_lift && mine.confirm_count > profile.confirm_count;
      profile = mine;
      friends = list;
      everyone = best;
      if (added) hideCode();
      renderFriends();
      if (added) showToast(`${added.nickname ?? HIDDEN_NAME} on nyt kaverisi.`);
      else if (request) showToast(`${request.nickname} lähetti sinulle kaveripyynnön.`);
      else if (confirmed) showToast(`Kaveri vahvisti nostosi ${formatPlain(mine.confirmed_lift)} kg.`);
      else if (confirmedToo) showToast(`Nostosi ${formatPlain(mine.confirmed_lift)} kg on nyt vahvistanut ${mine.confirm_count} kaveria.`);
      else if (cheered) showToast(`${cheered.nickname ?? HIDDEN_NAME} tsemppaa ennätystäsi: ${cheered.cheered_me} ${CHEERS[cheered.cheered_me]}`);
    } catch (error) {
      failures += 1;
      polledAt = Date.now();
      console.error('Kavereiden päivitys epäonnistui, yritetään seuraavalla kerralla', error);
    } finally {
      polling = false;
    }
  }

  /** Juhlii palvelimen myöntämät uudet merkit kerran tällä laitteella. Ensimmäisellä kerralla vain merkitään nykyiset nähdyiksi.
      Odottaa, jos käyttäjä kirjoittaa tai jokin ikkuna on auki. */
  function celebrateAwards() {
    if (document.hidden || !connected || !profile?.awards) return;
    const now = JSON.stringify(profile.awards);
    if (seenAwards?.user === user.id && seenAwards.shown === now) return;
    const stored = readStored(AWARDS_KEY);
    const known = stored?.user === user.id;
    if (known && (document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea, select'))) return;
    seenAwards = { user: user.id, shown: now };
    writeStored(AWARDS_KEY, { user: user.id, awards: profile.awards });
    syncAccount();   // merkit myös kavereille
    if (known) celebrate(newBadges(eventProgress(stored.awards, 0), eventProgress(profile.awards, 0)), []);
  }

  /** Käynnistää haun, kun edellisestä on kulunut tarpeeksi. Ajetaan sekunnin välein. */
  function pollIfDue() {
    if (document.hidden) return;
    const backoff = failures === 0 ? 0 : Math.min(MAX_BACKOFF_MS, POLL_MS.active * 2 ** (failures - 1));
    if (!connected) {
      if (busy === 0 && Date.now() - polledAt >= backoff) connect();
      return;
    }
    if (!profile || busy > 0) return;
    if (drawnOn !== toIsoDate()) renderFriends();
    if (friendCode && new Date(friendCode.expires_at) < new Date()) { hideCode(); renderFriends(); }
    const wait = Math.max(backoff, friendCode ? POLL_MS.code : Date.now() - touchedAt < IDLE_AFTER_MS ? POLL_MS.active : POLL_MS.idle);
    if (Date.now() - polledAt >= wait) poll();
  }

  /** Hakee käyttäjän tiedot. Saman käyttäjän aiemmat tiedot pysyvät näkyvissä, kunnes uudet on saatu. */
  async function loadUser(sessionUser) {
    if (!sessionUser || sessionUser.id !== user?.id) {
      profile = null;
      friends = [];
      everyone = null;
      invite = null;
      picks = null;
      search = { text: '', results: null };
      hideCode();
    }
    user = sessionUser;
    if (!user) return;
    loads += 1;
    // Tutun käyttäjän kaverit haetaan samalla kertaa. Ilman profiilia niitä ei ole.
    const early = profile ? fetchFriends() : null;
    early?.catch(() => {});   // virhe käsitellään alla
    const mine = (await call('penkki_my_profile'))[0] ?? null;
    const rest = mine && await (early ?? fetchFriends());
    if (user !== sessionUser) return;   // käyttäjä kirjautui ulos haun aikana
    profile = mine;
    if (mine) {
      setFriends(rest);
      window.setNotifyAccount?.(call);   // ei odoteta: ilmoitukset eivät saa hidastaa avausta (notify.js)
    } else {
      friends = [];
      everyone = invite = null;
    }
  }

  /* ---------- Treenien synkronointi ---------- */

  /** Ottaa käyttöön kirjautuneen treenit, jos ne ovat jo tällä laitteella. Muuten yhdistämisestä kysytään,
      paitsi jos käyttäjä juuri hyväksyi tallennuksen kirjautuessaan eikä laitteella ole treenejä. */
  function enterAccount(justSignedIn) {
    if (user && !isAttached()) {
      const own = readSlot(user.id);
      if (own) switchState(own);
      else if (justSignedIn && state.sessions.length === 0) attach(state.owner === null);
    }
    renderOffer();
    renderSyncStatus();
  }

  /** Jaettu tavoite lähetetään tilille, vaikka se olisi yhä sovelluksen oletus. Aika 0 ei korvaa tilillä jo olevaa tavoitetta. */
  const withGoal = (unsentProfile) => ({ goal: 0, ...unsentProfile });

  /** Liittää laitteen tiedot tiliin. Jos ne eivät ole käyttäjän omia, ne jäävät talteen ja tili alkaa tyhjästä. */
  function attach(mine) {
    const next = adoptState(mine ? state : defaultState(), user.id, defaultState());
    next.skipDevice = !mine && state.owner === null;
    if (profile?.vis_goal === 'friends') next.unsentProfile = withGoal(next.unsentProfile);
    if (!mine || state.owner !== null) return switchState(next);
    const previous = state;
    state = next;
    if (!saveState()) { state = previous; return false; }
    renderAll();
    return true;
  }

  function acceptOffer() {
    if (!isAttached()) {
      if (!attach(true)) return;
    } else {
      const device = readSlot(null);
      const previous = state;
      state = addMarks(addSessions(state, device.sessions), device);
      if (!saveState()) { state = previous; return; }
      writeStored(slotKey(null), { ...device, sessions: [], care: [], cardio: [] });
      renderAll();
    }
    renderOffer();
    return syncAccount().then(() => {
      showToast(state.unsent.length === 0 ? 'Treenisi ovat nyt tililläsi.' : 'Treenit lähtevät tilillesi, kun verkkoyhteys toimii.');
    });
  }

  function declineOffer() {
    if (!isAttached()) attach(false);
    else { state.skipDevice = true; saveState(); }
    renderOffer();
    renderSyncStatus();
  }

  /** Lähettää laitteen muutokset ja hakee muiden laitteiden muutokset. */
  async function syncWorkouts() {
    while (isAttached()) {
      const owner = user.id;
      const batch = nextBatch(state);
      const result = await call('penkki_sync_workouts', {
        p_user: owner, p_since: state.seq, p_add: batch.add, p_delete: batch.remove, p_profile: batch.profile,
      });
      if (state.owner !== owner) return;   // käyttäjä vaihtui haun aikana
      const previous = state;
      const next = applySync(state, batch, result, normalizeState);
      // Turha tallennus herättäisi muut välilehdet synkronoimaan loputtomasti.
      if (JSON.stringify(next) === JSON.stringify(previous)) return;
      state = next;
      if (!saveState()) { state = previous; return; }
      renderResults();
      if (!profileFormEdited) renderProfileForm();
      if (next.unsent.length === 0 || next.unsent.length >= previous.unsent.length) return;
    }
  }

  let syncing = null;
  let syncAgain = false;

  /** Synkronoi treenit ja sitten maksimit. Kesken olevan aikana tullut pyyntö ajetaan heti sen perään. */
  function syncAccount() {
    if (syncing) { syncAgain = true; return syncing; }
    if (!db || !user) return Promise.resolve();
    syncing = (async () => {
      do {
        syncAgain = false;
        await syncWorkouts();
        window.accountSynced = true;   // tilin treenit ovat nyt tiedossa (beginner.js)
        window.renderBeginner?.();
        await sendMaxes();   // vasta kun kaikkien laitteiden treenit ovat mukana
      } while (syncAgain);
    })()
      .catch((error) => console.error('Synkronointi epäonnistui, yritetään seuraavalla kerralla', error))
      .finally(() => { syncing = null; renderSyncStatus(); });
    return syncing;
  }

  /** Lähettää omat maksimit, haasteen kehityksen, ennätyksen ja merkit, jos ne ovat muuttuneet tällä laitteella edellisen lähetyksen jälkeen. */
  async function sendMaxes() {
    if (!profile) return;
    // Palvelin hyväksyy tulokset 20 kilosta alkaen. Kevyemmällä tangolla tehtyä ei lähetetä.
    const shared = (n) => (n < 20 ? null : Math.round(n * 10) / 10);
    const lift = getSharedRecord(sessionWeight).best;
    const max = getSharedRecord().best;
    const sent = readStored(SENT_KEY);
    const previous = sent?.user === user.id ? sent : null;
    // Uusi laite ilman treenejä ei saa nollata toisella laitteella tallennettuja tuloksia.
    if (!lift && !previous) return;
    const month = monthStart(toIsoDate());
    const record = getRecordInfo();
    const next = {
      user: user.id, lift: lift && shared(sessionWeight(lift)), max: max && shared(sessionMax(max)),
      month, growth: ownGrowth(month), growthBefore: ownGrowth(monthStart(month, -1)),
      recordDate: record.date, recordGain: record.gain,
      visRecords: profile.vis_records,   // palvelin tallentaa merkit vasta, kun ne saa näyttää: valinnan vaihtuessa ne lähetetään uudelleen
      badges: badgeCodes([...getBadges(), ...getCareBadges(), ...getCardioBadges(), ...eventProgress(profile.awards, friends.length)]).join(' '),
    };
    if (previous && Object.keys(next).every((key) => previous[key] === next[key])) return;
    try {
      await call('penkki_save_stats', { p_lift: next.lift, p_max: next.max });
      await call('penkki_save_growth', { p_month: month, p_growth: next.growth, p_before: next.growthBefore });
      await call('penkki_save_records', { p_badges: next.badges.split(' ').filter(Boolean), p_date: record.date, p_gain: record.gain });
      writeStored(SENT_KEY, next);
      await refresh();   // pienentynyt nosto menettää vahvistuksen
      renderFriends();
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
    await refresh();
    renderFriends();
    location.hash = '#kaverit';
    showToast(result === 'ok' ? `${nickname} on nyt kaverisi.`
      : result === 'own' ? 'Tämä on oma kutsulinkkisi. Lähetä se kaverille.'
      : 'Kutsulinkki ei ole enää voimassa.');
  }

  function hasConsent(form) {
    const { consent } = form.elements;
    if (consent.checked) return true;
    showToast('Vahvista ensin ikäsi ja suostumuksesi.');
    consent.focus();
    return false;
  }

  /** Kirjautumisen jälkeen: lempinimi ensin, sitten avattu kutsu, muuten kaverit. */
  async function afterSignIn() {
    if (!profile) location.hash = '#profiili';
    else if (incoming?.accepted && incoming.nickname !== null) await acceptInvite();
    else location.hash = '#kaverit';
  }

  async function sendEmailCode(form) {
    if (!hasConsent(form)) return;
    const { email } = form.elements;
    if (!email.value.trim() || !email.checkValidity()) {
      showToast('Tarkista sähköpostiosoite.');
      email.focus();
      return;
    }
    const address = email.value.trim();
    const { error } = await db.auth.signInWithOtp({ email: address });
    if (error?.status === 429) {
      showToast('Koodeja on pyydetty liikaa. Yritä hetken kuluttua uudelleen.');
      return;
    }
    if (error) throw error;
    if (incoming) setIncoming({ ...incoming, accepted: true });
    writeStored(EMAIL_KEY, { email: address, sentAt: Date.now() });
    renderFriends();
    renderAccount();
  }

  async function verifyEmailCode(form) {
    const token = form.elements.code.value.replace(/\s/g, '');
    if (!token) { form.elements.code.focus(); return; }
    const { data, error } = await db.auth.verifyOtp({ email: pendingEmail(), token, type: 'email' });
    if (error?.status >= 400 && error.status < 500) {
      showToast('Koodi on väärä tai vanhentunut.');
      return;
    }
    if (error) throw error;
    writeStored(EMAIL_KEY, null);
    await loadUser(data.user);
    renderFriends();
    renderAccount();
    enterAccount(true);
    syncAccount();
    await afterSignIn();
  }

  /* Kaverikoodi näytöllä: lista päivittyy itsestään, kun kaveri on kirjoittanut koodin. */
  function hideCode() {
    friendCode = null;
  }

  async function showCode() {
    await loadFriends();   // tuore lista, jotta uusi kaveri erottuu
    [friendCode] = await call('penkki_code');
    renderFriends();
  }

  async function addByCode(form) {
    const field = form.elements.code;
    if (!field.value.trim()) { field.focus(); return; }
    const result = await call('penkki_accept_code', { p_code: field.value });
    if (result === 'ok') {
      field.value = '';
      await refresh();
      renderFriends();
    }
    showToast({
      ok: 'Teistä tuli kaverit.',
      own: 'Tämä on oma koodisi. Kirjoita kaverin koodi.',
      too_many: 'Liian monta väärää koodia. Yritä 15 minuutin kuluttua.',
    }[result] ?? 'Koodi on väärä tai vanhentunut.');
  }

  async function signIn(button) {
    if (!hasConsent(button.form)) return;
    if (!await googleEnabled()) throw new Error('Google-kirjautuminen ei ole päällä');   // ei poistuta sovelluksesta ilman yhteyttä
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
    if (isAttached()) {
      if (!await confirmDialog('Kirjaudutaanko ulos?', 'Treenisi poistuvat näkyvistä tällä laitteella. Ne säilyvät tallessa, ja näet ne taas, kun kirjaudut.', 'Kirjaudu ulos')) return;
      // Lähettämättömät treenit odottavat laitteella seuraavaa kirjautumista.
      await withTimeout(syncAccount(), SIGN_OUT_WAIT).catch(console.warn);
    }
    await endSession();
  }

  async function endSession() {
    // Ennen uloskirjautumista, jotta laite poistuu palvelimelta
    await withTimeout(window.setNotifyAccount?.(null), SIGN_OUT_WAIT).catch(console.warn);
    const { error } = await withTimeout(db.auth.signOut({ scope: 'local' }), SIGN_OUT_WAIT).catch((e) => ({ error: e }));
    if (error) {   // myös ilman verkkoa pääsee ulos: istunto poistetaan tältä laitteelta
      console.warn('Palvelin ei vahvistanut uloskirjautumista', error);
      writeStored(AUTH_KEY, null);
    }
    if (isAttached()) {
      state.skipDevice = false;   // kysytään uudelleen, jos laitteelle kirjataan treenejä ilman kirjautumista
      switchState(readSlot(null) ?? defaultState());
    }
    await loadUser(null);
    renderFriends();
    renderAccount();
    renderOffer();
  }

  async function saveProfile(values) {
    await call('penkki_save_profile', {
      p_nickname: values.nickname, p_city: values.city, p_joint: values.joint, p_gym: values.gym, p_trains_home: values.trains_home, p_findable: values.findable, ...Object.fromEntries(FIELDS.map((f) => [`p_${f.key}`, values[f.key]])),
    });
    await loadUser(user);
    if (profile?.vis_goal === 'friends' && isAttached()) {
      state.unsentProfile = withGoal(state.unsentProfile);
      saveState();
    }
    writeStored(SENT_KEY, null);   // näkyviin vaihdettu tulos pitää lähettää uudelleen
    await syncAccount();
  }

  async function saveAccount(form) {
    const nickname = $('#nickname').value.trim();
    if (!nickname) {
      showToast('Kirjoita lempinimi.');
      $('#nickname').focus();
      return;
    }
    const isNew = !profile;
    await saveProfile({
      nickname, city: $('#city').value, joint: form.elements.joint.checked, gym: $('#gym').value, trains_home: form.elements.trains_home.checked,
      // Tyhjä ruutu ei ole vastaus, jos lupaa ei ole vielä kysytty.
      findable: form.elements.findable.checked || ((profile?.findable ?? null) === null ? null : false),
      ...Object.fromEntries(FIELDS.map((f) => [f.key, form.elements[f.key].value])),
    });
    renderAccount();
    renderFriends();
    showToast(isNew ? 'Tili on valmis.' : 'Tallennettu.');
    if (incoming?.accepted) await acceptInvite();
    else if (isNew) location.hash = '#kaverit';
  }

  /** Tilin poiston jälkeen treenit jäävät laitteelle ilman tiliä. */
  function keepOnDevice() {
    if (!isAttached()) return;
    const device = readSlot(null);
    state = releaseState(state);
    if (device) state = addMarks(addSessions(state, device.sessions), device);
    if (saveState()) writeStored(slotKey(null), null);
    renderAll();
  }

  /** Näyttää vastauksen kaverin nostoon heti ja lähettää sen. Jos palvelin ei hyväksy sitä, vanha tilanne palaa. */
  async function answer(friend, change, send) {
    const show = (next) => {
      friends = friends.map((f) => (f.id === friend.id ? next : f));
      renderFriends();
    };
    show({ ...friend, ...change });
    let result;
    try {
      result = await send();
    } catch (error) {
      show(friend);
      throw error;
    }
    await refresh();
    renderFriends();
    if (result !== 'ok') {
      const now = friends.find((f) => f.id === friend.id);
      showToast(now?.lift === friend.lift && now.confirmed_lift === now.lift ? 'Toinen kaveri ehti jo vahvistaa noston.'
        : 'Tulos ehti muuttua. Tarkista uusi tulos.');
    }
    return result;
  }

  const ACTIONS = {
    attach: acceptOffer,
    'not-mine': declineOffer,
    'sign-in': signIn,
    'sign-out': signOut,
    'other-email': () => { writeStored(EMAIL_KEY, null); renderFriends(); renderAccount(); },
    'show-code': showCode,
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
    confirm: async (button) => {
      const friend = friends.find((f) => f.id === button.dataset.id);
      const name = friend.nickname ?? HIDDEN_NAME;
      const kg = `${formatPlain(friend.lift)} kg`;
      const unusual = unusualFriendLift(friend.lift, friend.confirmed_lift);
      const reason = unusual === 'jump' ? `${name}: ${kg}. Edellinen vahvistettu nosto on ${formatPlain(friend.confirmed_lift)} kg. `
        : unusual === 'hard' ? `${name}: ${kg}. Se on epätavallisen kova nosto. ` : '';
      if (!await confirmDialog(unusual ? 'Onko tämä varmasti oikein?' : `Nostiko ${name} ${kg}?`,
        `${reason}Vahvista vain nosto, jonka olet nähnyt. Vahvistusta ei voi perua.`, 'Vahvista')) return;
      window.offerNotify?.();
      const result = await answer(friend, {
        confirmed_lift: friend.lift, declined_lift: null, asks_me: false, can_confirm: false,
        confirm_count: friend.confirmed_lift === friend.lift ? friend.confirm_count + 1 : 1,
      },
        () => call('penkki_confirm_lift', { p_id: friend.id, p_kg: friend.lift }));
      if (result === 'ok') showToast('Nosto vahvistettu.');
    },
    decline: async (button) => {
      const friend = friends.find((f) => f.id === button.dataset.id);
      const result = await answer(friend, { declined_lift: friend.lift },
        () => call('penkki_decline_lift', { p_id: friend.id, p_kg: friend.lift }));
      if (result === 'ok') showToast('Et vahvistanut nostoa. Voit perua valintasi.');
    },
    'undo-decline': async (button) => {
      const friend = friends.find((f) => f.id === button.dataset.id);
      await answer(friend, { declined_lift: null },
        () => call('penkki_decline_lift', { p_id: friend.id, p_kg: friend.lift, p_undo: true }));
    },
    cheer: async (button) => {
      const friend = friends.find((f) => f.id === button.dataset.id);
      const { emoji } = button.dataset;
      const cheer = friend.cheer === emoji ? null : emoji;
      if (cheer) window.offerNotify?.();
      await answer(friend, { cheer }, () => call('penkki_cheer', { p_id: friend.id, p_kg: friend.lift, p_emoji: cheer }));
      document.querySelector(`[data-social="cheer"][data-id="${CSS.escape(friend.id)}"][data-emoji="${emoji}"]`)?.focus({ preventScroll: true });
    },
    ask: async () => {
      const ids = pickedIds();
      await call('penkki_ask_friends', { p_ids: ids });
      picks = null;
      await refresh();
      renderFriends();
      showToast(ids.length === 0 ? 'Pyyntö näkyy kaikille kavereillesi.' : 'Pyyntö näkyy vain valitsemillesi kavereille.');
    },
    'add-friend': async (button) => {
      const { id } = button.dataset;
      const person = [...(search.results ?? []), ...(everyone ?? [])].find((p) => p.id === id);
      const greeting = await askGreeting(person.nickname);
      if (greeting === null) return;
      window.offerNotify?.();
      const result = await call('penkki_send_request', { p_id: id, p_greeting: greeting || null });
      await refreshRequests();
      showToast({
        ok: 'Kaveripyyntö lähetetty.',
        friends: `${person.nickname} on nyt kaverisi.`,
        too_many: 'Sinulla on jo 10 odottavaa pyyntöä. Peru jokin niistä tai odota vastauksia.',
      }[result] ?? 'Pyyntöä ei voitu lähettää. Käyttäjää ei voi enää löytää.');
    },
    'cancel-request': async (button) => {
      await call('penkki_cancel_request', { p_id: button.dataset.id });
      await refreshRequests();
      showToast('Kaveripyyntö peruttu.');
    },
    'answer-request': async (button) => {
      const { id, answer: choice } = button.dataset;
      const { nickname } = profile.requests.find((r) => r.id === id);
      if (choice === 'block' && !await confirmDialog(`Estetäänkö ${nickname}?`,
        'Hän ei löydä sinua haulla eikä voi lähettää sinulle kaveripyyntöjä. Voit poistaa eston Profiilissa.', 'Estä')) return;
      const result = await call('penkki_answer_request', { p_id: id, p_answer: choice });
      await refreshRequests();
      if (choice === 'block') renderAccount();
      showToast(result !== 'ok' ? 'Pyyntö ei ole enää voimassa.'
        : { accept: `${nickname} on nyt kaverisi.`, decline: 'Pyyntö hylätty.', block: `${nickname} on estetty.` }[choice]);
    },
    unblock: async (button) => {
      await call('penkki_unblock', { p_id: button.dataset.id });
      await refresh();
      renderAccount();
      showToast('Esto poistettu.');
    },
    findable: async (button) => {
      const yes = button.dataset.value === 'yes';
      await call('penkki_set_findable', { p_findable: yes });
      await refresh();
      renderFriends();
      renderAccount();
      showToast(yes ? 'Tutut voivat nyt löytää sinut.' : 'Sinua ei voi löytää haulla.');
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
      if (!await confirmDialog('Poistetaanko tili?', 'Treenisi, tietosi ja kaverisi poistuvat palvelimelta pysyvästi. Tällä laitteella olevat treenit säilyvät täällä.', 'Poista tili')) return;
      await call('penkki_delete_account');
      writeStored(SENT_KEY, null);
      keepOnDevice();
      await endSession();
      showToast('Tili poistettu.');
    },
  };

  const FORMS = { account: saveAccount, email: sendEmailCode, 'email-code': verifyEmailCode, 'friend-code': addByCode, search: runSearch };

  function bindSocialEvents() {
    $('#request-close').addEventListener('click', () => $('#request-dialog').close());
    for (const id of ['#social', '#account', '#sync-offer', '#hof-everyone']) {
      $(id).addEventListener('click', (e) => {
        const button = e.target.closest('button[data-social]');   // myös body-elementillä on data-social (beginner.js)
        if (button) run(button, () => ACTIONS[button.dataset.social](button));
      });
      $(id).addEventListener('submit', (e) => {
        e.preventDefault();
        const button = e.target.querySelector('[type="submit"]');
        if (button) run(button, () => FORMS[e.target.dataset.form](e.target));
      });
    }
    $('#social').addEventListener('change', (e) => {
      if (e.target.name !== 'ask') return;
      picks = new Set([...document.querySelectorAll('[name="ask"]:checked')].map((box) => box.value));
      $('#ask-action').innerHTML = askActionHtml();
    });
    $('#social').addEventListener('input', (e) => {
      if (e.target.id !== 'friend-search') return;
      search = { text: e.target.value.trim(), results: null };
      clearTimeout(searchTimer);
      if (search.text.length < 2) $('#search-results').innerHTML = '';
      else searchTimer = setTimeout(() => run(null, runSearch), SEARCH_DELAY);
    });
    $('#account').addEventListener('input', () => { accountEdited = true; });
    $('#account').addEventListener('change', (e) => {
      if (e.target.name === 'trains_home') $('#gym').disabled = e.target.checked;
    });
    // Sovellukseen palatessa haetaan heti, muuten säännöllisesti. Profiililomaketta ei piirretä kesken muokkauksen.
    const touched = () => { touchedAt = Date.now(); };
    document.addEventListener('pointerdown', touched, { passive: true });
    document.addEventListener('keydown', touched);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      touched();
      failures = 0;
      if (connected && profile && busy === 0) poll(true);
    });
    polledAt = Date.now();
    setInterval(() => { pollIfDue(); celebrateAwards(); }, 1000);
  }

  /** Muiden laitteiden muutokset haetaan sovellukseen palatessa ja verkkoyhteyden palautuessa. */
  function bindSyncEvents() {
    window.addEventListener('online', () => { failures = 0; polledAt = 0; syncAccount(); });
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden || !connected) return;   // kesken oleva yhdistäminen synkronoi itse
      const { data: { session }, error } = await db.auth.getSession();
      // Toisessa välilehdessä on vaihdettu käyttäjää tai kirjauduttu ulos.
      if (!error && (session?.user.id ?? null) !== (user?.id ?? null)) location.reload();
      else syncAccount();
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

  /** Haku, joka luovuttaa, jos palvelin ei vastaa. Salin huonolla yhteydellä ei odoteta loputtomiin. */
  function timedFetch(input, init = {}) {
    return fetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT) });
  }

  /** Google-kirjautuminen näytetään vasta, kun se on kytketty päälle Supabasessa. */
  async function googleEnabled() {
    const response = await timedFetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    return response.ok && (await response.json()).external?.google === true;
  }

  /** Näyttää viimeksi haetut tiedot heti, jos sama käyttäjä on yhä kirjautuneena. Kirjautumaton näkee kirjautumisen. */
  function showSaved() {
    google = readStored(GOOGLE_KEY) === true;
    const sessionUser = readStored(AUTH_KEY)?.user;
    if (sessionUser) {
      const saved = savedAccount(readStored(SAVED_KEY), sessionUser.id, toIsoDate());
      if (!saved) return;
      user = sessionUser;
      ({ profile, friends, everyone, invite } = saved);
    } else if (!google) return;
    shown = true;
    $('#account').hidden = false;
    renderFriends();
    renderAccount();
  }

  async function checkGoogle() {
    google = await googleEnabled();
    writeStored(GOOGLE_KEY, google);
  }

  /** Hakee istunnon, käyttäjän tiedot ja avatun kutsun, ja piirtää näkymät, jos jokin muuttui. */
  async function loadAccount({ failed, signedIn }) {
    db.auth.lastRefreshFailure = null;   // kirjasto ei muuten yrittäisi uudelleen minuuttiin; yritysten välistä huolehtii pollIfDue
    const { data: { session }, error } = await db.auth.getSession();
    // Vanhentunutta istuntoa ei voitu uusia ilman yhteyttä: käyttäjä on yhä kirjautuneena.
    if (!session && readStored(AUTH_KEY)) throw error ?? new Error('Istuntoa ei voitu uusia');
    const checking = checkGoogle();
    if (session || google) checking.catch((e) => console.warn('Kirjautumistapoja ei voitu tarkistaa', e));
    else await checking;   // ilman istuntoa verkkovirhe näytetään käyttäjälle
    if (!session && !google && !EMAIL_SIGN_IN) throw new Error('Mikään kirjautumistapa ei ole päällä');

    const before = user?.id;
    const accountNow = () => JSON.stringify([user?.id, profile]);
    const allNow = () => JSON.stringify([accountNow(), friends, everyone, invite, incoming]);
    const [oldAccount, oldAll] = shown ? [accountNow(), allNow()] : [];
    const stored = readStored(INVITE_KEY);
    const info = stored?.token ? call('penkki_invite_info', { p_token: stored.token }) : null;
    info?.catch(() => {});   // virhe käsitellään alla
    const sessionUser = session?.user ?? null;
    await loadUser(sessionUser);
    if (user !== sessionUser) return;
    if (info) setIncoming({ token: stored.token, accepted: stored.accepted === true, nickname: (await info)[0]?.nickname ?? null });

    const hadNote = $('#offline-note') !== null;
    connected = true;
    failures = 0;
    $('#account').hidden = false;
    if (hadNote || allNow() !== oldAll) renderFriends();
    saveSocial();
    // Kesken olevaa profiililomaketta ei piirretä uudelleen.
    const editing = before === user?.id && (accountEdited || $('#account').contains(document.activeElement));
    if (!editing && accountNow() !== oldAccount) renderAccount();
    shown = true;
    enterAccount(signedIn && session !== null);
    syncAccount();

    if (failed || (signedIn && !session)) showToast('Kirjautuminen ei onnistunut. Yritä uudelleen.');
    else if (signedIn) await afterSignIn();
  }

  /** Yhdistää palvelimeen taustalla. Jos se ei onnistu, pollIfDue yrittää uudelleen. */
  async function connect() {
    if (connecting || connected) return;
    connecting = true;
    try {
      await loadAccount(opened);
    } catch (error) {
      console.error('Tilien haku epäonnistui', error);
      if (connected) return;
      failures += 1;
      if (shown) renderFriends();
      else $('#social-status').textContent = 'Kavereita ei voi juuri nyt näyttää. Yritämme pian uudelleen. Treenien kirjaaminen toimii normaalisti.';
    } finally {
      connecting = false;
      polledAt = Date.now();
    }
  }

  let opened = null;   // mitä osoitteessa oli avatessa
  let shown = false;   // onko kaverit ja tili jo piirretty

  function start() {
    opened = readUrl();
    if (!window.supabase) throw new Error('Supabasen kirjasto ei latautunut');
    db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: 'pkce', storageKey: AUTH_KEY },
      global: { fetch: timedFetch },
    });
    try {
      if (!opened.signedIn) showSaved();
    } catch (error) {   // esim. sovelluksen vanhan version tallentamat tiedot
      console.warn('Tallennettuja kavereita ei voitu näyttää', error);
      writeStored(SAVED_KEY, null);
      loadUser(null);
      shown = false;
    }
    bindSyncEvents();
    bindSocialEvents();
    if (opened.invited && !opened.failed && !opened.signedIn) location.hash = '#kaverit';
    connect();
  }

  window.syncAccount = syncAccount;
  window.hasSocialDraft = () => picks !== null || friendCode !== null;   // update.js
  try {
    start();
  } catch (error) {
    console.error('Tilien käynnistys epäonnistui', error);
    const status = $('#social-status');   // puuttuu, jos kaverit ehdittiin jo näyttää
    if (status) status.textContent = 'Kavereita ei voi juuri nyt näyttää. Tarkista verkkoyhteys ja avaa sovellus uudelleen. Treenien kirjaaminen toimii normaalisti.';
  }
}
