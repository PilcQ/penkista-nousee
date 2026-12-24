'use strict';

/* Välipäivän huolto: kolme kevyttä liikettä treenittömälle päivälle, kolme vuorottelevaa ohjelmaa. Rivi näkyy "Seuraava hyvä penkkipäivä" -kortissa
   treenittöminä päivinä viikon ajan treenistä, eikä huolto vaikuta treeniputkeen tai ehdotuksiin. Huollosta saa omat merkkinsä (badges.js).

   Pääpaino on yläselässä ja lapojen hallinnassa: mallinnuksessa lapojen veto taakse vähensi olkapään kuormaa
   penkissä (https://pubmed.ncbi.nlm.nih.gov/38974522/). Venytys on vapaaehtoinen, koska sen ei ole osoitettu
   nopeuttavan palautumista (https://pmc.ncbi.nlm.nih.gov/articles/PMC8133317/, näyttö hyvin epävarmaa).
   Liikkeiden valinta ja toistomäärät ovat harkittuja lähtöarvoja, eivät tutkimustuloksia.

   Lisäksi voi merkitä 20 minuuttia aerobista. Kestävyysharjoittelu ei heikentänyt maksimivoiman kehitystä
   tutkimuskoosteessa (https://pmc.ncbi.nlm.nih.gov/articles/PMC8891239/), jossa voima mitattiin jaloista, ei penkistä.
   Räjähtävä voima heikkeni hieman, etenkin kun molemmat tehtiin samalla kerralla. Välipäivä on siis hyvä paikka.
   Hyöty on kunto ja terveys, joten paremmasta penkkituloksesta tai palautumisesta ei luvata mitään. Aerobisesta saa omat merkkinsä.

   Tehdyt huollot ovat app.js:n tilassa treenien rinnalla ja kulkevat tilille. Rivin näkyminen on laitekohtainen valinta. */

/* Piirrokset: lähtöasento vasemmalla, loppuasento oikealla. body = vartalo, move = liikkuva osa, thing = väline. */
const pose = (x, parts) => `<g transform="translate(${x} 0)">${parts}</g>`;
const body = (d) => `<path class="care-body" d="${d}"/>`;
const move = (d) => `<path class="care-move" d="${d}"/>`;
const thing = (d) => `<path class="care-thing" d="${d}"/>`;
const head = (x, y) => `<circle class="care-head" cx="${x}" cy="${y}" r="9"/>`;
const nextPose = '<path class="care-next" d="M133 50h14m-6-6 6 6-6 6"/>';
const floor = '<path class="care-floor" d="M4 92h112"/>';

/* Ohjelmat vuorottelevat. Jokaisessa on yksi liike yläselälle, yksi lavoille ja yksi rintarangan liikkuvuudelle. */
const CARE_PROGRAMS = [
  [
    {
      id: 'band', name: 'Kuminauhan veto erilleen', amount: '2 × 15',
      tip: 'Vedä nauha suorin käsin rintaa vasten ja purista lapoja yhteen. Ilman nauhaa: tee sama liike etukumarassa.',
      drawing: pose(0, body('M42 40H78M60 40V92') + head(60, 20) + move('M42 40 50 60M78 40 70 60') + thing('M50 60H70'))
        + nextPose
        + pose(160, body('M42 40H78M60 40V92') + head(60, 20) + move('M42 40H8M78 40H112') + thing('M8 40H112')),
    },
    {
      id: 'scapular', name: 'Lapapunnerrus', amount: '2 × 10',
      tip: 'Pidä kädet suorina: anna rinnan laskea lapojen väliin ja työnnä sitten lattiaa poispäin.',
      drawing: pose(0, floor + body('M34 48V89') + head(17, 50) + move('M34 56Q58 58 108 86'))
        + nextPose
        + pose(160, floor + body('M34 48V89') + head(17, 44) + move('M34 45Q52 38 108 86')),
    },
    {
      id: 'rotation', name: 'Rintarangan avaus', amount: '8 / puoli',
      tip: 'Ole kontillaan, toinen käsi niskan takana. Kierrä kyynärpäätä rauhallisesti kohti kattoa.',
      drawing: pose(0, floor + body('M36 48H88V88H110M36 48V88') + head(18, 46) + move('M36 48 46 70 24 54'))
        + nextPose
        + pose(160, floor + body('M36 48H88V88H110M36 48V88') + head(18, 42) + move('M36 48 42 16 22 34')),
    },
  ],
  [
    {
      id: 'facepull', name: 'Kuminauhan veto kasvoja kohti', amount: '2 × 12',
      tip: 'Kiinnitä nauha tukevasti kasvojen korkeudelle. Vedä kädet ohimoille kyynärpäät leveällä. Ilman nauhaa: tee sama liike etukumarassa.',
      drawing: pose(0, floor + body('M36 36V89') + head(36, 17) + thing('M80 26 112 22M112 8V92') + move('M36 38 80 26'))
        + nextPose
        + pose(160, floor + body('M36 36V89') + head(36, 17) + thing('M48 20 112 22M112 8V92') + move('M36 38 14 34 46 20')),
    },
    {
      id: 'wallslide', name: 'Seinäliuku', amount: '2 × 10',
      tip: 'Seiso selkä seinää vasten. Liu’uta käsiä seinää pitkin ylös ja alas niin pitkälle kuin tuntuu hyvältä.',
      drawing: pose(0, body('M42 50H78M60 50V94') + head(60, 31) + move('M42 50 24 64V38M78 50 96 64V38'))
        + nextPose
        + pose(160, body('M42 50H78M60 50V94') + head(60, 31) + move('M42 50 26 32 36 8M78 50 94 32 84 8')),
    },
    {
      id: 'catcow', name: 'Kissa–lehmä', amount: '8 kertaa',
      tip: 'Ole kontillaan. Notkista ja pyöristä selkää vuorotellen rauhallisesti hengityksen tahdissa.',
      drawing: pose(0, floor + body('M36 48V88M88 48V88H110') + head(20, 36) + move('M36 48Q62 68 88 48'))
        + nextPose
        + pose(160, floor + body('M36 48V88M88 48V88H110') + head(20, 58) + move('M36 48Q62 18 88 48')),
    },
  ],
  [
    {
      id: 'row', name: 'Kuminauhasoutu', amount: '2 × 15',
      tip: 'Istu jalat suorina, nauha jalkapohjien ympäri. Vedä kyynärpäät taakse ja purista lapoja yhteen. Ilman nauhaa: tee sama liike etukumarassa.',
      drawing: pose(0, floor + body('M36 42V86H106V72') + head(36, 23) + thing('M80 62 106 72') + move('M36 46 80 62'))
        + nextPose
        + pose(160, floor + body('M36 42V86H106V72') + head(36, 23) + thing('M46 66 106 72') + move('M36 46 16 64 46 66')),
    },
    {
      id: 'yraise', name: 'Y-nosto vatsallaan', amount: '2 × 8',
      tip: 'Makaa vatsallaan kädet Y-asennossa, peukalot ylöspäin. Nosta käsiä hieman ja laske hitaasti.',
      drawing: pose(0, floor + body('M46 84H112') + head(30, 76) + move('M46 84 8 86'))
        + nextPose
        + pose(160, floor + body('M46 84H112') + head(30, 76) + move('M46 82 8 66')),
    },
    {
      id: 'extension', name: 'Rintarangan ojennus', amount: '8 kertaa',
      tip: 'Istu tukevalla tuolilla kädet niskan takana. Taivuta yläselkää rauhallisesti selkänojan yli.',
      drawing: pose(0, floor + thing('M86 46V92M86 70H48V92') + body('M74 62H40V89M72 34 52 28 66 18') + head(72, 16) + move('M74 62 72 34'))
        + nextPose
        + pose(160, floor + thing('M86 46V92M86 70H48V92') + body('M74 62H40V89M90 32 78 14 94 12') + head(102, 18) + move('M74 62Q76 42 90 32')),
    },
  ],
];

/* Vapaaehtoinen lisä jokaisen ohjelman lopussa */
const CARE_EXTRA = {
  id: 'chest', name: 'Rintalihaksen venytys', amount: '30 s / puoli',
  tip: 'Nojaa kyynärvarsi ovenkarmiin ja astu eteenpäin, kunnes rinnassa tuntuu kevyt venytys.',
  drawing: pose(80, thing('M34 6V92') + floor + body('M58 38 54 64 74 74 74 90M54 64 48 78 40 90') + head(62, 19) + move('M58 38 40 38V14')
    + '<path class="care-next" d="M84 44h18m-6-6 6 6-6 6"/>'),
};

/** Vuorossa oleva ohjelma. Se vaihtuu tehdystä huollosta, joten väliin jäänyt päivä ei sotke järjestystä,
    ja koska huollot ovat tilillä, vuoro on sama kaikilla laitteilla. */
const careProgram = (doneDates, today) => CARE_PROGRAMS[doneDates.filter((date) => date < today).length % CARE_PROGRAMS.length];

/* Aerobisen lajit. Tilille tallentuu tunniste, joten sitä ei saa muuttaa. */
const CARDIO_TIP = 'Niin reippaasti, että pystyt vielä puhumaan.';
const CARDIO_UPPER_TIP = `${CARDIO_TIP} Kuormittaa myös ylävartaloa, joten ota penkkipäivän aattona rauhallisesti.`;
const CARDIO_TYPES = {
  walk: { name: 'Kävely', tip: CARDIO_TIP },
  dog: { name: 'Koiran ulkoilutus', tip: CARDIO_TIP },
  run: { name: 'Juoksu', tip: CARDIO_TIP },
  bike: { name: 'Pyöräily', tip: CARDIO_TIP },
  mtb: { name: 'Maastopyöräily', tip: CARDIO_TIP },
  swim: { name: 'Uinti', tip: CARDIO_UPPER_TIP },
  ski: { name: 'Hiihto', tip: CARDIO_UPPER_TIP },
  alpine: { name: 'Laskettelu', tip: CARDIO_TIP },
  orienteering: { name: 'Suunnistus', tip: CARDIO_TIP },
  climbing: { name: 'Seinäkiipeily', tip: CARDIO_UPPER_TIP },
  trampoline: { name: 'Trampoliini', tip: CARDIO_TIP },
  snow: { name: 'Lumityöt', tip: CARDIO_UPPER_TIP },
  other: { name: 'Muu', tip: CARDIO_TIP },
};

/** Penkkipäivän kortin rivi: mikä on tänään tehty ja mitä on jäljellä. */
function careLabel(care, cardio) {
  if (care) return cardio ? 'Huolto ja aerobinen tehty ✓' : 'Välipäivän huolto tehty ✓';
  return cardio ? 'Aerobinen tehty ✓ Huolto, noin 5 min' : 'Välipäivän huolto, noin 5 min';
}

const CARE_DAYS = 7;   // huoltoa ehdotetaan näin monta päivää treenin jälkeen, jotta kuukausimerkin saa myös 2 viikkotreenillä

/** Ehdotetaanko huoltoa: tänään ei ole treenattu, ja edellisestä treenistä on enintään viikko. */
function isCareDay(lastDate, today) {
  const days = (Date.parse(today) - Date.parse(lastDate)) / 86400000;   // pelkkä päivä on UTC-aikaa, joten kesäaika ei vaikuta
  return days >= 1 && days <= CARE_DAYS;
}

if (typeof document !== 'undefined') {
  const CARE_KEY = 'penkista-nousee:huolto';            // '0' = ei näytetä
  const CARE_DONE_KEY = 'penkista-nousee:huolto-tehty'; // ennen merkkejä tehty merkintä: viimeisin päivä

  const careDone = () => careDays().includes(toIsoDate());
  const cardioToday = () => state.cardio.find((c) => c.date === toIsoDate());
  const lastCardio = [...state.cardio].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.type;
  let cardioType = Object.hasOwn(CARDIO_TYPES, lastCardio) ? lastCardio : 'walk';   // ehdotetaan viimeksi tehtyä

  const countText = ([, week, month]) => `Tällä viikolla ${Math.min(week.value, week.target)}/${week.target} ${week.emoji}, tässä kuussa ${Math.min(month.value, month.target)}/${month.target} ${month.emoji}`;

  $('#cardio-types').innerHTML = Object.entries(CARDIO_TYPES).map(([id, { name }]) => `<option value="${id}">${name}</option>`).join('');

  const renderCardio = () => {
    const done = cardioToday();
    const type = CARDIO_TYPES[done?.type ?? cardioType] ?? CARDIO_TYPES.other;
    $('#cardio-types').hidden = Boolean(done);
    $('#cardio-types').value = cardioType;
    $('#cardio-tip').textContent = done ? `${type.name} tehty tänään ✓` : type.tip;
    $('#cardio-count').textContent = countText(getCardioBadges());
    $('#cardio-finish').textContent = done ? 'Peru merkintä' : 'Aerobinen tehty';
  };

  const moveItem = ({ name, amount, tip, drawing }, note = '') => `
    <li>
      <svg class="care-drawing" viewBox="0 0 280 100" aria-hidden="true">${drawing}</svg>
      <div class="mt-2 flex items-baseline justify-between gap-3"><h3 class="font-bold">${name}</h3><strong class="whitespace-nowrap">${amount}</strong></div>
      ${note}
      <p class="text-sm">${tip}</p>
    </li>`;

  const renderCare = () => {
    const days = trainingDays();
    const today = toIsoDate();
    const shown = readSetting(CARE_KEY) !== '0' && days.length > 0 && isCareDay(days.at(-1), today);
    $('#care-open').hidden = !shown;
    $('#care-text').textContent = careLabel(careDone(), Boolean(cardioToday()));
    renderCardio();
    const program = careProgram(careDays(), today);
    $('#care-program').textContent = `Ohjelma ${CARE_PROGRAMS.indexOf(program) + 1}/${CARE_PROGRAMS.length}, vaihtuu ensi kerralla`;
    $('#care-list').innerHTML = program.map((m) => moveItem(m)).join('') + moveItem(CARE_EXTRA, '<p class="row-sub">Vapaaehtoinen lisä</p>');
    $('#care-count').textContent = countText(getCareBadges());
    $('#care-finish').textContent = careDone() ? 'Peru merkintä' : 'Tehty';
    $('#care-finish').className = `${careDone() ? 'btn-secondary' : 'btn-primary'} mt-2`;
  };
  window.renderCare = renderCare;   // app.js päivittää rivin yhdessä penkkipäivän kanssa

  $('#care-open').addEventListener('click', () => {
    $('#care-dialog').showModal();
    $('#care-dialog').scrollTop = 0;
  });
  $('#care-close').addEventListener('click', () => $('#care-dialog').close());
  $('#care-finish').addEventListener('click', () => {
    const undo = careDone();
    const oldBadges = getCareBadges();
    const previous = state;
    state = undo ? removeCare(state, toIsoDate()) : addCare(state, [toIsoDate()]);
    if (!saveState()) { state = previous; return; }
    renderCare();
    renderBadges();
    renderPeriods();
    window.syncAccount?.();
    if (undo) return;
    $('#care-dialog').close();
    celebrate(newBadges(oldBadges, getCareBadges()), []);
  });
  $('#cardio-types').addEventListener('change', (e) => { cardioType = e.target.value; renderCardio(); });
  $('#cardio-finish').addEventListener('click', () => {
    const previous = state;
    const oldBadges = getCardioBadges();
    const today = toIsoDate();
    state = cardioToday() ? removeCardio(state, today) : addCardio(state, today, cardioType);
    if (!saveState()) { state = previous; return; }
    renderCare();
    renderBadges();
    renderPeriods();
    window.syncAccount?.();
    celebrate(newBadges(oldBadges, getCardioBadges()), []);
  });
  $('#care-on').checked = readSetting(CARE_KEY) !== '0';
  $('#care-on').addEventListener('change', (e) => { writeSetting(CARE_KEY, e.target.checked ? '1' : '0'); renderCare(); });

  // Ennen merkkejä tehty huolto mukaan kerran
  const oldMark = readSetting(CARE_DONE_KEY);
  if (oldMark !== null) {
    if (isIsoDate(oldMark)) { state = addCare(state, [oldMark]); saveState(); renderBadges(); renderPeriods(); }
    localStorage.removeItem(CARE_DONE_KEY);
  }

  renderCare();
}

if (typeof module !== 'undefined') module.exports = { isCareDay, careProgram, careLabel, CARDIO_TYPES, CARE_PROGRAMS, CARE_EXTRA };
