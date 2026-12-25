'use strict';

/* Jaettavat kuvat: ennätyskortti, vuoden kooste (year.js), Penkkisynttärit (birthday.js) ja yhteenveto (summary.js). Käyttäjä näkee kuvan ennen jakamista.
   Ladataan niiden ja app.js:n jälkeen. Kuva tehdään laitteessa, eikä sitä lähetetä palvelimelle.
   Kuvassa on vain tulos, sovelluksen osoite ja nimi, jos käyttäjä valitsee sen näkyviin. */

const CARD_LINK = 'www.kulppalabs.fi/penkki';   // lyhyt osoite, ohjaa sovellukseen
const CARD_SIZE = { width: 1080, height: 1920 };   // tarinan koko: Instagram ja Snapchat näyttävät kuvan kokonaan

const BAR_KG = 20;
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/** Levyt tangon yhdelle puolelle raskaimmasta kevyimpään. */
function platesPerSide(weight) {
  const plates = [];
  let rest = (weight - BAR_KG) / 2;
  for (const plate of PLATES) {
    while (rest >= plate - 1e-9) {
      plates.push(plate);
      rest -= plate;
    }
  }
  return plates;
}

/** Kortin tekstit. metric: 'lift' = raskain nosto, 'max' = arvioitu maksimi. previous on edellinen ennätys tai null. */
function cardTexts({ metric, value, set, previous, isNew, name = '' }) {
  const kg = (n, digits = 0) => n.toLocaleString('fi-FI', { minimumFractionDigits: digits, maximumFractionDigits: 1 });
  const reps = `${set.reps} ${set.reps === 1 ? 'toisto' : 'toistoa'}`;
  const gain = previous === null ? 0 : Math.round((value - previous) * 10) / 10;
  return {
    badge: isNew ? 'Uusi ennätys! 🔥' : 'Oma ennätys 🏆',
    value: kg(value, metric === 'max' ? 1 : 0),
    title: metric === 'max' ? 'Arvioitu maksimi' : 'Raskain nosto penkissä',
    basis: metric === 'max' ? `Laskettu: ${kg(set.weight)} kg × ${reps}` : reps,
    gain: isNew && gain > 0 ? `+${kg(gain)} kg edelliseen ennätykseen` : '',
    name: name.trim(),
  };
}

if (typeof window !== 'undefined') {
  const METRICS = {
    lift: { of: sessionWeight, set: (best, sessions) => getLiftRecord(sessions).set },   // sama sarja kuin Ennätykset-kortissa
    max: { of: sessionMax, set: (best) => bestSet(best.sets) },
  };

  // Kuvan värit ulkoasuittain. Samat sävyt kuin style.css- ja themes.css-tiedostoissa.
  const LOOKS = {
    kirkas: { font: 'Inter', title: 'Inter', weight: 800, bg: ['#1B2740', '#0B101B'], glow: 'rgba(0, 122, 255, .38)', value: ['#FFFFFF'], accent: ['#007AFF'], onAccent: '#FFFFFF', badge: ['#F59E0B'], onBadge: '#111827', gain: '#FBBF24', muted: '#B4BECB', radius: 60 },
    neonyo: { font: 'Inter', title: 'Chakra Petch', weight: 700, bg: ['#14202A', '#070B10'], glow: 'rgba(25, 227, 232, .30)', value: ['#12E6F5', '#45F72E'], accent: ['#12E6F5', '#45F72E'], onAccent: '#04191B', badge: ['#45F05A'], onBadge: '#04190A', gain: '#45F05A', muted: '#A9B8C2', radius: 20 },
    raakarauta: { font: 'Roboto Condensed', title: 'Roboto Condensed', wordmark: 'Saira Stencil One', weight: 800, bg: ['#4A4A48', '#1D1D1D'], glow: 'rgba(255, 100, 20, .16)', value: ['#FFFFFF'], accent: ['#FF6414'], onAccent: '#1A0A00', badge: ['#FF6414'], onBadge: '#1A0A00', gain: '#FF8A4C', muted: '#C9C9C5', radius: 8, noise: true },
  };
  // Kisalevyjen värit, korkeus ja paksuus kuvassa
  const PLATE_STYLE = {
    25: ['#D92B2B', 300, 38], 20: ['#1F63D6', 300, 34], 15: ['#F2C01E', 264, 30], 10: ['#2E9E4F', 220, 27],
    5: ['#F1F3F5', 164, 22], 2.5: ['#39424E', 128, 18], 1.25: ['#B9C0C8', 100, 14],
  };

  const dialog = $('#card-dialog');
  const look = () => LOOKS[document.documentElement.dataset.theme ?? 'kirkas'];
  let kind = 'record';    // avoinna oleva kuva (CARDS)
  let metric = 'lift';
  let file = null;        // valmis kuva: jakovalikko avautuu vain suoraan napautuksesta, joten kuva tehdään etukäteen
  let imageUrl = null;
  let drawing = 0;        // vain viimeisin piirto jää voimaan

  /** Näytettävä ennätys tai null. Kova väite ei kelpaa kuvaan. */
  function cardRecord(name) {
    const { of, set } = METRICS[name];
    const { best } = getSharedRecord(of);
    if (best === null) return null;
    const sessions = sortedSessions();
    const shared = sessions.filter((s) => !isImpossible(s));
    const earlier = shared.slice(0, shared.indexOf(best)).map(of);
    return {
      metric: name, value: of(best), set: set(best, shared),
      previous: earlier.length === 0 ? null : Math.max(...earlier),
      isNew: best === sessions[sessions.length - 1],
    };
  }

  /** Fontit pitää ladata ennen piirtämistä. Ilman verkkoa käytetään laitteen omaa fonttia. */
  function loadFonts(style, text) {
    const fonts = [`${style.weight} 80px "${style.title}"`, `600 48px "${style.font}"`, `${style.weight} 48px "${style.font}"`, '48px "Suomen lippu"'];
    if (style.wordmark) fonts.push(`400 72px "${style.wordmark}"`);
    const loaded = Promise.all(fonts.map((font) => document.fonts.load(font, text))).catch(() => {});
    return Promise.race([loaded, new Promise((resolve) => { setTimeout(resolve, 2500); })]);
  }

  /** Kaikkien kuvien pohja: tausta ja sovelluksen nimi. Palauttaa piirtovälineet. */
  function prepareCanvas(canvas, style, { titleY, titleSize, glowY }) {
    const { width, height } = CARD_SIZE;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const middle = width / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    const fill = (colors, x0, x1) => {
      if (colors.length === 1) return colors[0];
      const gradient = ctx.createLinearGradient(x0, 0, x1, 0);
      colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
      return gradient;
    };
    const box = (x, y, w, h, radius) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.fill();
    };
    /** Keskitetty rivi. Pienentää tekstiä, jos se ei mahdu. Palauttaa leveyden. */
    const line = (text, y, size, { font = style.font, weight = 600, color = '#FFFFFF', max = 920, x = middle } = {}) => {
      const setFont = (px) => { ctx.font = `${weight} ${px}px "${font}", "Suomen lippu", system-ui, sans-serif`; };
      setFont(size);
      const natural = ctx.measureText(text).width;
      if (natural > max) setFont(Math.floor((size * max) / natural));
      const w = Math.min(natural, max);
      ctx.fillStyle = Array.isArray(color) ? fill(color, x - w / 2, x + w / 2) : color;
      ctx.fillText(text, x, y);
      return w;
    };

    // Tausta
    const back = ctx.createLinearGradient(0, 0, 0, height);
    back.addColorStop(0, style.bg[0]);
    back.addColorStop(1, style.bg[1]);
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);
    if (style.noise) drawConcrete(ctx, width, height);
    const glow = ctx.createRadialGradient(middle, glowY, 0, middle, glowY, 820);
    glow.addColorStop(0, style.glow);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Ylimpänä ja alimpana on tyhjää, koska tarinoissa sovelluksen omat painikkeet peittävät reunat.
    const upper = style.title !== 'Inter';
    line(upper ? 'PENKISTÄ NOUSEE' : 'Penkistä Nousee', titleY, titleSize, { font: style.wordmark ?? style.title, weight: style.wordmark ? 400 : style.weight });

    /** Iso luku ja yksikkö samalla rivillä, yhdessä keskitettynä. */
    const amount = (value, y, size, unitSize) => {
      const big = (px) => `${style.weight} ${px}px "${style.title}", system-ui, sans-serif`;
      const gap = Math.round(unitSize / 4);
      ctx.font = big(size);
      const numberWidth = ctx.measureText(value).width;
      ctx.font = big(unitSize);
      const unitWidth = ctx.measureText('kg').width;
      const scale = Math.min(1, 940 / (numberWidth + gap + unitWidth));
      const total = (numberWidth + gap + unitWidth) * scale;
      const left = middle - total / 2;
      ctx.textAlign = 'left';
      ctx.fillStyle = fill(style.value, left, left + total);
      ctx.font = big(size * scale);
      ctx.fillText(value, left, y);
      ctx.font = big(unitSize * scale);
      ctx.fillText('kg', left + (numberWidth + gap) * scale, y);
      ctx.textAlign = 'center';
    };
    const barbell = (weight, y) => drawBarbell(ctx, platesPerSide(weight), middle, y, box);
    const panel = 'rgba(255, 255, 255, .08)';
    /** Kuvan aihe värillisellä pohjalla */
    const pill = (text, y) => {
      ctx.font = `${style.weight} 54px "${style.font}", system-ui, sans-serif`;
      const w = ctx.measureText(text).width + 96;
      ctx.fillStyle = fill(style.badge, 0, width);
      box(middle - w / 2, y, w, 96, Math.min(style.radius, 48));
      line(text, y + 67, 54, { weight: style.weight, color: style.onBadge });
    };
    /** Laatikko, jossa on arvo ja selite */
    const tile = ([value, label], x, y, w, size) => {
      const at = { x: x + w / 2, max: w - 40 };
      ctx.fillStyle = panel;
      box(x, y, w, 168, Math.min(style.radius, 32));
      line(value, y + 86, size, { ...at, weight: style.weight, font: style.title });
      line(label, y + 138, 38, { ...at, color: style.muted });
    };
    /** Sovelluksen osoite */
    const link = (y) => {
      ctx.fillStyle = fill(style.accent, 120, width - 120);
      box(120, y, width - 240, 124, Math.min(style.radius, 62));
      line(CARD_LINK, y + 80, 54, { weight: style.weight, color: style.onAccent, max: width - 320 });
    };
    return { ctx, fill, box, line, pill, tile, panel, amount, barbell, link };
  }

  function drawRecord({ ctx, fill, box, line, amount, barbell, link }, weight, texts, style) {
    barbell(weight, 560);

    // Merkki
    ctx.font = `${style.weight} 50px "${style.font}", system-ui, sans-serif`;
    const badgeWidth = ctx.measureText(texts.badge).width + 88;
    ctx.fillStyle = fill(style.badge, 0, CARD_SIZE.width);
    box((CARD_SIZE.width - badgeWidth) / 2, 780, badgeWidth, 92, Math.min(style.radius, 46));
    line(texts.badge, 844, 50, { weight: style.weight, color: style.onBadge });

    amount(texts.value, 1138, 300, 110);

    // Tekstirivit: puuttuvat jäävät pois eivätkä jätä aukkoa
    let y = 1282;
    line(texts.title, y, 60, { weight: style.weight });
    y += 66;
    line(texts.basis, y, 46, { color: style.muted });
    if (texts.gain) { y += 74; line(texts.gain, y, 48, { weight: style.weight, color: style.gain }); }
    if (texts.name) { y += 84; line(texts.name, y, 56, { weight: style.weight }); }

    link(1560);
  }

  /** Tanko, jossa on oikeasti nostettu paino. */
  function drawBarbell(ctx, plates, x, y, box) {
    const sides = plates.map((plate) => PLATE_STYLE[plate]);
    const steel = ctx.createLinearGradient(0, y - 16, 0, y + 16);
    steel.addColorStop(0, '#F4F6F8');
    steel.addColorStop(1, '#8A939E');
    ctx.fillStyle = steel;
    box(x - 420, y - 8, 840, 16, 8);
    for (const side of [-1, 1]) {
      ctx.fillStyle = steel;
      box(side === 1 ? x + 170 : x - 430, y - 14, 260, 28, 8);   // tangon pää
      box(side === 1 ? x + 158 : x - 176, y - 30, 18, 60, 5);    // kaulus
      let offset = 180;
      for (const [color, size, thickness] of sides) {
        const px = side === 1 ? x + offset : x - offset - thickness;
        ctx.fillStyle = color;
        box(px, y - size / 2, thickness, size, 9);
        ctx.fillStyle = 'rgba(255, 255, 255, .22)';
        box(px + 4, y - size / 2 + 8, 5, size - 16, 3);
        offset += thickness + 4;
      }
    }
  }

  /** Betonin rosoinen pinta pienestä kohinakuvasta. */
  function drawConcrete(ctx, width, height) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 270;
    const t = tile.getContext('2d');
    const pixels = t.createImageData(270, 270);
    let seed = 7;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      pixels.data.fill(seed % 2 === 0 ? 255 : 0, i, i + 3);
      pixels.data[i + 3] = seed % 23;
    }
    t.putImageData(pixels, 0, 0);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat');
    ctx.fillRect(0, 0, width, height);
  }

  const canShare = () => {
    try { return file !== null && navigator.canShare?.({ files: [file] }) === true; } catch { return false; }
  };
  const setStatus = (text) => { $('#card-status').textContent = text; };

  // Kuvat: sisältö, tekstit, pohjan mitat, piirto, tiedoston nimi ja kuvauksen yksityiskohdat
  const tileTexts = ({ tiles }) => tiles.map((tile) => tile.join(' '));
  const CARDS = {
    record: {
      content: () => cardRecord(metric),
      texts: (record, name) => cardTexts({ ...record, name }),
      base: { titleY: 330, titleSize: 76, glowY: 900 },
      draw: (brush, record, texts, style) => drawRecord(brush, record.set.weight, texts, style),
      file: () => 'penkista-nousee-ennatys',
      details: ({ basis, gain }) => [basis, gain],
    },
    year: {
      content: () => getYearSummary(),
      texts: (summary, name) => yearTexts(summary, name),
      base: { titleY: 300, titleSize: 58, glowY: 640 },
      draw: (...args) => drawYearCard(...args),
      file: ({ year }) => `penkkivuosi-${year}`,
      details: (texts) => [texts.comparison, ...tileTexts(texts), texts.start?.join(', ')],
    },
    birthday: {
      content: () => getBirthdaySummary(),
      texts: (summary, name) => birthdayTexts(summary, name),
      base: { titleY: 300, titleSize: 58, glowY: 700 },
      draw: (brush, summary, texts, style) => drawBirthdayCard(brush, texts, style),
      file: ({ years }) => `penkkisynttarit-${years}`,
      details: (texts) => [texts.time, texts.comparison, ...tileTexts(texts)],
    },
    summary: {
      content: () => getShareSummary(),
      texts: (summary, name) => summaryTexts(summary, name),
      base: { titleY: 300, titleSize: 58, glowY: 640 },
      draw: (...args) => drawSummaryCard(...args),
      file: () => 'penkista-nousee-yhteenveto',
      details: (texts) => [texts.comparison, ...[...texts.results, ...texts.counts].map((item) => item.join(' ')), texts.badgeTitle],
    },
  };

  async function renderCard() {
    const card = CARDS[kind];
    const content = card.content();
    if (content === null) { dialog.close(); return; }
    const turn = drawing += 1;
    const style = look();
    const name = $('#card-show-name').checked ? state.name : '';
    const texts = card.texts(content, name);
    file = null;
    $('#card-share').disabled = $('#card-save').disabled = true;
    await loadFonts(style, `${Object.values(texts).flat(2).join('')}${CARD_LINK}PENKISTÄ NOUSEE Penkistä kg`);
    if (turn !== drawing) return;
    const canvas = document.createElement('canvas');
    let blob = null;
    try {
      card.draw(prepareCanvas(canvas, style, card.base), content, texts, style);
      blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
    } catch (error) {
      console.error('Kuvan piirto epäonnistui', error);
    }
    if (turn !== drawing) return;
    if (blob === null) { setStatus('Kuvan teko ei onnistunut tällä selaimella.'); return; }
    file = new File([blob], `${card.file(content)}.png`, { type: 'image/png' });
    if (imageUrl !== null) URL.revokeObjectURL(imageUrl);
    imageUrl = URL.createObjectURL(blob);
    $('#card-image').src = imageUrl;
    $('#card-image').alt = `Jaettava kuva: ${[texts.badge, `${texts.value} kg`, texts.title, ...card.details(texts), texts.name, CARD_LINK].filter(Boolean).join(', ')}`;
    $('#card-share').hidden = !canShare();
    // Tietokoneella tallennus on pääpainike, kun jakovalikkoa ei ole.
    $('#card-save').className = canShare() ? 'btn-secondary' : 'btn-primary';
    $('#card-share').disabled = $('#card-save').disabled = false;
  }

  function saveImage() {
    if (file === null) return;
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = file.name;
    link.click();
    setStatus('Kuva tallennettu latauksiin.');
  }

  async function shareImage() {
    if (file === null) return;
    try {
      // Vain kuva: osa sovelluksista jättää kuvan pois, jos mukana on myös tekstiä. Osoite on kuvassa.
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== 'AbortError') setStatus('Jakaminen ei onnistunut. Tallenna kuva ja jaa se sovelluksesta.');   // AbortError: käyttäjä sulki valikon
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`https://${CARD_LINK}/`);
      setStatus('Linkki kopioitu.');
    } catch {
      setStatus(`Kopiointi ei onnistunut. Osoite on ${CARD_LINK}`);
    }
  }

  function openDialog(nextKind, title) {
    kind = nextKind;
    $('#card-title').textContent = title;
    $('#card-metrics').hidden = kind !== 'record';
    // Profiilin nimi näkyy muuten vain käyttäjälle itselleen, joten sen lisääminen on oma valinta joka kerta.
    $('#card-show-name').checked = false;
    $('#card-name-row').hidden = state.name === '';
    $('#card-name').textContent = state.name;
    $('#card-image').removeAttribute('src');
    $('#card-image').alt = '';
    $('#card-share').hidden = true;
    setStatus('');
    dialog.showModal();
    dialog.focus();
    dialog.scrollTop = 0;
    renderCard();
  }

  /** Avaa ennätyskortin. Näyttää sen ennätyksen, joka juuri syntyi; muuten raskaimman noston. */
  window.openRecordCard = () => {
    const lift = cardRecord('lift');
    if (lift === null) return;
    metric = !lift.isNew && cardRecord('max').isNew ? 'max' : 'lift';
    $(`input[name="card-metric"][value="${metric}"]`).checked = true;
    openDialog('record', 'Jaa ennätys');
  };

  /** Avaa vuoden koosteen (year.js). */
  window.openYearCard = () => {
    const summary = getYearSummary();
    if (summary !== null) openDialog('year', `Penkkivuosi ${summary.year}`);
  };

  /** Avaa synttärikuvan (birthday.js). */
  window.openBirthdayCard = () => {
    if (getBirthdaySummary() !== null) openDialog('birthday', 'Penkkisynttärit');
  };

  /** Avaa yhteenvedon kuvana (summary.js). */
  window.openSummaryCard = () => {
    if (getShareSummary() !== null) openDialog('summary', 'Jaa yhteenveto');
  };

  document.querySelectorAll('input[name="card-metric"]').forEach((radio) => {
    radio.addEventListener('change', () => { metric = radio.value; setStatus(''); renderCard(); });
  });
  $('#card-show-name').addEventListener('change', () => { setStatus(''); renderCard(); });
  $('#card-share').addEventListener('click', shareImage);
  $('#card-save').addEventListener('click', saveImage);
  $('#card-copy').addEventListener('click', copyLink);
  $('#card-close').addEventListener('click', () => dialog.close());
  $('#share-record').addEventListener('click', () => openRecordCard());
  $('#share-summary').addEventListener('click', () => openSummaryCard());
}

if (typeof module !== 'undefined') module.exports = { platesPerSide, cardTexts };
