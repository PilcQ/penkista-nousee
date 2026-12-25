'use strict';

/* Aloittelijan apu: ensimmäinen treeni, joka etsii aloituspainon, ja yksinkertainen näkymä.
   Aloituspainon ja sitä seuraavien ehdotusten laskenta on workout.js:ssä.

   Yksinkertainen näkymä piilottaa [data-full]-osat (style.css). Valinta on laitteella, kuten ulkoasu:
     'simple' = yksinkertainen, ja neljän viikon päästä kysytään, näytetäänkö loputkin
     'kept'   = yksinkertainen, eikä kysytä enää
     'all'    = kaikki näkyvissä
   Sovellus ei vaihda näkymää itse. Käyttäjältä, jolla on jo treenejä, ei kysytä mitään. */

const SIMPLE_DAYS = 28;   // ensimmäisestä treenistä

const isSimpleChoice = (choice) => choice === 'simple' || choice === 'kept';

/** Kortti "Uutta: Näin penkkaat" vain niille, joilla oli treenejä jo ennen ohjetta. Uusi käyttäjä näkee ohjeen muutenkin alusta alkaen. */
const showsTechniqueNews = ({ seen, sessions, simple }) => !seen && sessions > 0 && !simple;

/** Mitä valinnasta seuraa. sessions = treenien määrä, firstDay = ensimmäinen treenipäivä, ready = tilin treenit on haettu eikä kutsu odota.
    ask: kysytäänkö aloitustapa, more: tarjotaanko loput, settle: tallennetaanko valinnaksi kaikki. */
function viewState({ choice, sessions, daysUsed, ready }) {
  return {
    simple: isSimpleChoice(choice),
    ask: choice === null && sessions === 0 && ready,
    settle: choice === null && sessions > 0,
    more: choice === 'simple' && sessions > 0 && daysUsed >= SIMPLE_DAYS,
  };
}

if (typeof document !== 'undefined') {
  const VIEW_KEY = 'penkista-nousee:nakyma';
  const START_KEY = 'penkista-nousee:ensimmainen-treeni';   // kesken oleva: { bar, answers, at }
  const INVITE_KEY = 'penkista-nousee:kutsu';               // social.js poistaa tämän, kun kutsu on käsitelty
  const NEWS_KEY = 'penkista-nousee:ohje-nahty';             // kortti Uutta: Näin penkkaat on avattu, suljettu tai tarpeeton
  const START_HOURS = 12;   // sen jälkeen keskeneräinen aloitetaan alusta

  const signingIn = new URLSearchParams(location.search).has('code');   // paluu Googlen kirjautumisesta
  let choice = ['simple', 'kept', 'all'].includes(readSetting(VIEW_KEY)) ? readSetting(VIEW_KEY) : null;

  window.isSimpleView = () => isSimpleChoice(choice);

  const invited = () => readSetting(INVITE_KEY) !== null;
  const accountReady = () => (state.owner === null ? !signingIn : window.accountSynced === true);
  const current = () => viewState({
    choice,
    sessions: state.sessions.length,
    daysUsed: trainingDays().length === 0 ? 0 : daysBetween(trainingDays()[0], toIsoDate()),
    ready: !invited() && accountReady(),
  });

  let newsSeen = readSetting(NEWS_KEY) !== null;
  function seeNews() {
    newsSeen = true;
    writeSetting(NEWS_KEY, '1');
    $('#technique-news').hidden = true;
  }
  $('#technique-news-close').addEventListener('click', seeNews);
  document.querySelectorAll('[data-technique]').forEach((button) => button.addEventListener('click', seeNews));

  function setChoice(next) {
    choice = next;
    writeSetting(VIEW_KEY, next);
    renderResults();
  }

  /* ---------- Näkymä ---------- */

  function renderBeginner() {
    if (current().settle) { choice = 'all'; writeSetting(VIEW_KEY, 'all'); }
    const { simple, more, ask } = current();
    document.body.toggleAttribute('data-simple', simple);
    // Kaverit-välilehti on esillä myös yksinkertaisessa näkymässä, jos on tili tai kaverin kutsu.
    document.body.toggleAttribute('data-social', state.owner !== null || invited());
    $('#view-more').hidden = !more;
    document.querySelectorAll('input[name="view"]').forEach((radio) => { radio.checked = (radio.value === 'simple') === simple; });
    $('#view-note').textContent = !simple ? 'Yksinkertainen näyttää vain seuraavan treenin, kirjauksen ja kehityksen.'
      : choice === 'simple' ? 'Neljän viikon päästä ensimmäisestä treenistä kysymme, haluatko nähdä loputkin.'
      : 'Näkyvissä ovat seuraava treeni, kirjaus ja kehitys.';

    const isNew = state.sessions.length === 0;
    $('#first-workout').hidden = !isNew;
    $('.hero').hidden = isNew;
    $('#technique-card').hidden = !isNew && !simple;
    if (isNew && accountReady() && !newsSeen) seeNews();
    $('#technique-news').hidden = !showsTechniqueNews({ seen: newsSeen, sessions: state.sessions.length, simple });
    $('#first-start').textContent = readStart() ? 'Jatka' : 'Aloita';

    const suggestion = getSuggestion();
    $('#next-workout').hidden = suggestion === null;
    if (suggestion) $('#next-workout').textContent = `${suggestion.sets} × ${repsLabel(suggestion.reps)}, ${formatPlain(suggestion.weight)} kg`;

    const dialog = $('#start-dialog');
    if (!ask) dialog.close();
    else if (document.body.dataset.page === 'treenit' && !dismissed && !dialog.open) { dialog.showModal(); dialog.focus(); }
  }
  window.renderBeginner = renderBeginner;

  let dismissed = false;   // Esc: kysytään uudelleen seuraavalla avauksella
  $('#start-dialog').addEventListener('cancel', () => { dismissed = true; });
  $('#start-form').addEventListener('submit', (e) => {
    e.preventDefault();
    $('#start-dialog').close();
    setChoice(document.querySelector('input[name="start-view"]:checked').value);
    window.scrollTo(0, 0);
  });
  $('#start-sign-in').addEventListener('click', () => {
    $('#start-dialog').close();
    location.hash = '#profiili';
    requestAnimationFrame(() => $('#account').scrollIntoView());
  });

  document.querySelectorAll('input[name="view"]').forEach((radio) => radio.addEventListener('change', () => {
    if (radio.value === 'all') setChoice('all');
    else setChoice(viewState({ choice: 'simple', sessions: state.sessions.length, daysUsed: trainingDays().length === 0 ? 0 : daysBetween(trainingDays()[0], toIsoDate()), ready: true }).more ? 'kept' : 'simple');
  }));
  $('#view-all').addEventListener('click', () => { setChoice('all'); showToast('Kaikki näkyvissä. Voit vaihtaa Profiilissa.'); });
  $('#view-keep').addEventListener('click', () => { setChoice('kept'); showToast('Näkymä pysyy yksinkertaisena. Voit vaihtaa Profiilissa.'); });
  window.addEventListener('hashchange', renderBeginner);   // app.js on jo vaihtanut välilehden

  // Ehdotettu treeni lomakkeelle. Fiilis auki, koska paino nousee vasta hyvältä tuntuneen treenin jälkeen.
  $('#next-start').addEventListener('click', () => {
    const suggestion = getSuggestion();
    if (suggestion) {
      setInput('weight', suggestion.weight);
      setInput('reps', suggestion.reps);
      state.mode = 'all';
      saveState();
      renderForm();
      $('#extras').open = true;
    }
    location.hash = '#kirjaa';
  });

  /* ---------- Ensimmäinen treeni ---------- */

  function readStart() {
    try {
      const saved = JSON.parse(readSetting(START_KEY));
      const fresh = saved !== null && Date.now() - saved.at < START_HOURS * 3600000;
      return fresh && saved.answers.length > 0 && BARS.includes(saved.bar) ? saved : null;
    } catch { return null; }
  }

  let start = { bar: BARS[0], answers: [] };

  const answerButton = (id, emoji, name, info) => `
    <button type="button" class="card answer" data-answer="${id}"><span class="answer-emoji" aria-hidden="true">${emoji}</span><span class="min-w-0"><strong class="block">${name}</strong><span class="row-sub">${info}</span></span></button>`;
  const setRow = (i, weight, note) => `
    <li class="row"><span class="row-sub">${i + 1}.</span><span class="row-main font-semibold">${setLabel({ weight, reps: FIRST.reps })}</span><span class="row-sub">${note}</span></li>`;

  function searchHtml({ weight, bar, sets, add, lighter }) {
    const plates = barPlates(weight, bar);
    return `
      <p>${sets.length > 0 ? 'Lepää pari minuuttia. Kokeile sitten vähän raskaampaa.'
        : bar < start.bar ? `Vaihda ${bar} kg:n tankoon. Jos sellaista ei ole, tee sama käsipainoilla.`
        : 'Etsitään sinulle sopiva aloituspaino. Aloita pelkällä tangolla.'}</p>
      <div class="mt-4">${barSvg(plates)}</div>
      <p class="text-center text-4xl font-extrabold tracking-tight">${formatPlain(weight)} kg</p>
      <p class="text-center">${plates.length > 0 ? `Molempiin päihin <strong>${plates.map(formatPlates).join(' + ')} kg</strong>. Tee ${FIRST.reps} toistoa.` : `Tee ${FIRST.reps} rauhallista toistoa`}</p>
      ${start.answers.length > 0 ? '' : `<fieldset class="segmented bars mt-4"><legend class="sr-only">Tangon paino</legend>${BARS.map((kg, i) =>
        `<label><input type="radio" name="first-bar" value="${kg}"${kg === start.bar ? ' checked' : ''}><span>${i === 0 ? 'Tanko ' : ''}${kg} kg</span></label>`).join('')}</fieldset>`}
      <h3 class="mt-5 font-semibold">Miltä tuntui?</h3>
      <div class="mt-2 grid gap-2">
        ${answerButton('light', '😊', 'Kevyt', `Lisätään ${add} kg`)}
        ${answerButton('right', '💪', 'Sopiva', 'Olisin jaksanut vielä 2–3 toistoa')}
        ${answerButton('heavy', '😖', 'Liian raskas', lighter === null ? 'Vaihdetaan kevyempään' : `Palataan painoon ${formatPlain(lighter)} kg`)}
      </div>
      ${sets.length > 0 ? `<h3 class="mt-5 font-semibold">Tehdyt sarjat</h3><ol>${sets.map((kg, i) => setRow(i, kg, '😊 Kevyt')).join('')}</ol>` : ''}
      <p class="care-warning mt-4">Lopeta sarja, jos tekniikka hajoaa. Alle 18-vuotias: pyydä osaava aikuinen valvomaan.</p>`;
  }

  function foundHtml({ target, sets, left }) {
    const planned = [...sets, ...Array(left).fill(target)];
    return `
      <div class="rounded-2xl bg-hero p-5 text-white">
        <p class="text-sm font-medium text-white/70">Aloituspainosi</p>
        <p class="font-extrabold leading-none tracking-tight"><span class="text-5xl">${formatPlain(target)}</span> <span class="text-xl text-white/70">kg</span></p>
        <p class="mt-2 text-sm text-white/70">${left > 0 ? `Tee vielä ${left} ${left === 1 ? 'sarja' : 'sarjaa'} samalla painolla. Lepää välissä pari minuuttia.` : 'Hienoa, treeni on tehty! Muista tallentaa.'}</p>
      </div>
      <h3 class="mt-5 font-semibold">Treenisi</h3>
      <ol>${planned.map((kg, i) => setRow(i, kg, i >= sets.length ? (i === sets.length ? 'Vuorossa' : '') : kg < target ? 'Lämmittely' : 'Tehty ✓')).join('')}</ol>
      ${left > 0 ? `<button type="button" class="btn-secondary mt-3" data-answer="done"><i data-lucide="check"></i>Sarja ${sets.length + 1} tehty</button>` : ''}
      <div class="card mt-5">
        <h3 class="text-sm font-medium text-muted">Seuraavalla kerralla</h3>
        <p class="text-xl font-extrabold tracking-tight">${WORKOUT.sets} × ${repsLabel(FIRST.reps)}, ${formatPlain(target)} kg</p>
        <p class="mt-1 text-sm">Kun treeni tuntuu hyvältä, paino nousee 2,5 kg.</p>
      </div>
      <button type="button" class="btn-primary mt-5" data-first-save>Tallenna treeni</button>`;
  }

  const stuckHtml = `
    <p class="font-bold">Tanko on vielä liian painava, ja se on ihan tavallista.</p>
    <p class="mt-2">Aloita kevyillä käsipainoilla tai punnerruksilla niin, että kädet ovat penkillä tai pöydällä. Kokeile tankoa uudelleen muutaman viikon päästä.</p>`;

  function renderStart() {
    const workout = firstWorkout(start.bar, start.answers);
    $('#first-body').innerHTML = workout.stuck ? stuckHtml : workout.target === null ? searchHtml(workout) : foundHtml(workout);
    $('#first-undo').hidden = start.answers.length === 0;
    $('#first-technique').hidden = workout.target !== null;
    drawIcons($('#first-body'));
  }

  function updateStart(answers) {
    start = { ...start, answers };
    writeSetting(START_KEY, JSON.stringify({ ...start, at: Date.now() }));
    renderStart();
    $('#first-dialog').scrollTop = 0;
    $('#first-dialog').focus();
  }

  $('#first-start').addEventListener('click', () => {
    start = readStart() ?? { bar, answers: [] };
    renderStart();
    $('#first-dialog').showModal();
    $('#first-dialog').focus();
    $('#first-dialog').scrollTop = 0;
  });
  $('#first-close').addEventListener('click', () => $('#first-dialog').close());
  $('#first-dialog').addEventListener('close', renderBeginner);   // Aloita vai Jatka
  $('#first-undo').addEventListener('click', () => updateStart(start.answers.slice(0, -1)));
  $('#first-body').addEventListener('change', (e) => {
    if (e.target.name !== 'first-bar') return;
    start = { bar: Number(e.target.value), answers: [] };
    renderStart();
    document.querySelector('input[name="first-bar"]:checked').focus();
  });
  $('#first-body').addEventListener('click', async (e) => {
    const answer = e.target.closest('[data-answer]');
    if (answer) { updateStart([...start.answers, answer.dataset.answer]); return; }
    const save = e.target.closest('[data-first-save]');
    if (!save) return;
    save.disabled = true;   // kaksoisnapautus ei tallenna kahdesti
    const workout = firstWorkout(start.bar, start.answers);
    const saved = await addWorkout({
      id: `${FIRST.id}${newId()}`,
      date: toIsoDate(),
      mode: 'all',
      sets: workout.sets.map((weight) => ({ weight, reps: FIRST.reps })),
      feeling: null,
      note: '',
      other: false,
    }, () => {
      bar = workout.bar;   // sama tanko myös Levyt ja lämmittely -ikkunaan
      writeSetting(BAR_KEY, String(bar));
      try { localStorage.removeItem(START_KEY); } catch { /* tallennustila ei käytössä */ }
      Object.assign(input, { weight: workout.target, reps: FIRST.reps });
      $('#first-dialog').close();
    });
    if (!saved) save.disabled = false;
  });

  // Vasta kun social.js on lukenut osoitteesta mahdollisen kutsun
  document.addEventListener('DOMContentLoaded', () => { if (window.isSimpleView()) renderResults(); else renderBeginner(); });
}

if (typeof module !== 'undefined') module.exports = { viewState, showsTechniqueNews, SIMPLE_DAYS };
