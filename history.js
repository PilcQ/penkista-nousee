'use strict';

/* Treenihistorian lähetys, yleensä itselle sähköpostilla. Sama malli kuin MukiMuistin mukilistassa:
   viesti avautuu käyttäjän omaan sähköpostisovellukseen tai laitteen jakovalikkoon, joten se ei kulje palvelimen kautta. */

const HISTORY_LINK = 'https://www.kulppalabs.fi/penkki/';
// Sähköpostisovellukset katkaisevat liian pitkän linkin, tietokoneella jo noin 2 000 merkin kohdalla.
const MAIL_LIMIT = { phone: 12000, computer: 1900 };

/** 1067.5 -> "1 067,5". Tavallinen väli, koska sitova väli vie sähköpostilinkissä kaksinkertaisen tilan. */
const historyNumber = (n) => n.toLocaleString('fi-FI', { maximumFractionDigits: 1 }).replace(/\s/g, ' ');
const historyDate = (iso) => iso.split('-').reverse().map(Number).join('.');   // 2026-12-24 -> 24.12.2026

/** Historia tekstinä, uusin ensin.
    workouts: [{ date, sets, max, total, claim, other, feeling: 'emoji ja teksti' tai '', note }], best ja heaviest voivat olla null.
    care: päivät. cardio: [{ date, name }]. feelings: tulevatko fiilikset ja muistiinpanot mukaan. */
function historyText({ today, workouts, best, heaviest, total, care, cardio, feelings }) {
  const newest = (a, b) => b.localeCompare(a);
  const lines = [
    `Penkkitreenini ${historyDate(today)}`,
    `Treenejä: ${workouts.length}`,
    best !== null && `Paras arvioitu maksimi: ${historyNumber(best)} kg`,
    heaviest !== null && `Raskain nosto: ${historyNumber(heaviest.weight)} kg × ${heaviest.reps}`,
    `Nostettu yhteensä: ${historyNumber(total)} kg`,
    '',
    'TREENIT (paino kg × toistot)',
    ...workouts.flatMap((w) => [
      '',
      historyDate(w.date),
      w.sets.map((s) => `${historyNumber(s.weight)} × ${s.reps}`).join(', '),
      `Arvio ${historyNumber(w.max)} kg, yhteensä ${historyNumber(w.total)} kg`,
      w.claim && 'Kova väite: tarkista tulos',
      w.other && '+ muita rinta- tai olkapääliikkeitä',
      feelings && [w.feeling, w.note].filter(Boolean).join(': '),
    ].filter((line, i) => i === 0 || Boolean(line))),
  ];
  if (care.length > 0) lines.push('', 'VÄLIPÄIVÄN HUOLLOT', [...care].sort(newest).map(historyDate).join(', '));
  if (cardio.length > 0) {
    lines.push('', 'AEROBISET', ...[...cardio].sort((a, b) => newest(a.date, b.date)).map((c) => `${historyDate(c.date)} ${c.name}`));
  }
  lines.push('', `Lähetetty Penkistä Nousee -sovelluksesta: ${HISTORY_LINK}`);
  return lines.filter((line) => line !== false).join('\n');
}

/** Pilkulla tai puolipisteellä erotetut osoitteet. Tyhjä kenttä on tyhjä lista, virheellinen on null. */
function mailAddresses(text) {
  const list = text.split(/[,;]/).map((a) => a.trim()).filter(Boolean);
  return list.every((a) => /^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&]+$/.test(a)) ? list : null;
}

/** Sähköpostilinkki. long: historia ei mahdu linkkiin, joten viestissä on vain ohje liittää kopioitu teksti. */
function historyMail(to, text, limit) {
  const encode = (value) => encodeURIComponent(value.replace(/\n/g, '\r\n'));
  const url = (body) => `mailto:${to.map((a) => encodeURIComponent(a).replace(/%40/g, '@')).join(',')}?subject=${encode('Penkkitreenini')}&body=${encode(body)}`;
  const full = url(text);
  const long = full.length > limit;
  return { long, href: long ? url('Liitä kopioitu treenihistoria tähän.\n') : full };
}

if (typeof document !== 'undefined') {
  // Osoite muistetaan vain tässä selaimessa, jokaiselle tilille erikseen.
  const addressKey = () => `penkista-nousee:sahkoposti:${state.owner ?? 'laite'}`;
  const dialog = $('#history-dialog');
  const isPhone = matchMedia('(pointer: coarse)').matches;
  const setStatus = (text) => { $('#history-status').textContent = text; };
  let text = '';

  const buildText = () => {
    const possible = state.sessions.filter((s) => !isImpossible(s));
    const best = getSharedRecord().best;
    const heavy = getSharedRecord(sessionWeight).best;
    return historyText({
      today: toIsoDate(),
      workouts: sortedSessions().reverse().map((s) => ({
        date: s.date,
        sets: s.sets,
        max: sessionMax(s),
        total: totalWeight(s.sets),
        claim: isImpossible(s),
        other: s.other,
        feeling: feelingLines({ feeling: s.feeling, note: '' }).join(' '),
        note: s.note,
      })),
      best: best ? sessionMax(best) : null,
      heaviest: heavy ? heaviestSet(heavy.sets) : null,
      total: possible.reduce((sum, s) => sum + totalWeight(s.sets), 0),
      care: careDays(),
      cardio: state.cardio.map(({ date, type }) => ({ date, name: (CARDIO_TYPES[type] ?? CARDIO_TYPES.other).name })),
      feelings: $('#history-feelings').checked,
    });
  };

  const currentMail = () => historyMail(mailAddresses($('#history-to').value) ?? [], text, isPhone ? MAIL_LIMIT.phone : MAIL_LIMIT.computer);

  const renderMail = () => {
    const { href, long } = currentMail();
    const shareFirst = long && isPhone && Boolean(navigator.share);
    $('#history-mail').href = href;
    $('#history-mail').className = shareFirst ? 'btn-secondary' : 'btn-primary';
    $('#history-share').className = shareFirst ? 'btn-primary order-first' : 'btn-secondary';
    $('#history-long').hidden = !long;
    $('#history-long').textContent = shareFirst
      ? 'Historiasi on pitkä. Paina Jaa ja valitse sähköposti, niin kaikki tulee mukaan.'
      : 'Historiasi on liian pitkä suoraan viestiin. Se kopioidaan puolestasi, ja liität sen viestiin.';
  };

  const render = () => {
    text = buildText();
    $('#history-text').textContent = text;
    renderMail();
  };

  const copy = async (done) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(done);
    } catch {
      setStatus('Kopiointi ei onnistunut. Valitse teksti esikatselusta ja kopioi se.');
    }
  };

  document.querySelectorAll('[data-send-history]').forEach((button) => button.addEventListener('click', () => {
    const saved = readSetting(addressKey()) ?? '';
    $('#history-to').value = saved;
    $('#history-share').hidden = !navigator.share;
    setStatus('');
    render();
    dialog.showModal();
    dialog.scrollTop = 0;
    $('#history-text').scrollTop = 0;
  }));
  $('#history-close').addEventListener('click', () => dialog.close());
  $('#history-to').addEventListener('input', () => { setStatus(''); renderMail(); });
  $('#history-feelings').addEventListener('change', render);
  $('#history-mail').addEventListener('click', (e) => {
    const to = mailAddresses($('#history-to').value);
    if (to === null) {
      e.preventDefault();
      setStatus('Tarkista sähköpostiosoite.');
      $('#history-to').focus();
      return;
    }
    if ($('#history-keep').checked && to.length > 0) writeSetting(addressKey(), to.join(', '));
    else { try { localStorage.removeItem(addressKey()); } catch { /* tallennustila ei käytössä */ } }
    if (currentMail().long) copy('Historia kopioitu. Liitä se viestiin ja lähetä.');
    else setStatus('Viimeistele lähetys sähköpostissasi.');
  });
  $('#history-share').addEventListener('click', async () => {
    try {
      await navigator.share({ title: 'Penkkitreenini', text });
    } catch (error) {
      if (error.name !== 'AbortError') await copy('Jakaminen ei onnistunut, mutta historia on kopioitu.');   // AbortError: käyttäjä sulki valikon
    }
  });
  $('#history-copy').addEventListener('click', () => copy('Historia kopioitu.'));
}

if (typeof module !== 'undefined') module.exports = { historyText, mailAddresses, historyMail, MAIL_LIMIT };
