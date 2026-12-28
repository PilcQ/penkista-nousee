'use strict';

/* Treeniputki ja merkit. Pelkkää laskentaa, ei sivun käsittelyä.

   Treenimerkkejä (BADGES) ei tallenneta mihinkään, vaan ne lasketaan aina treeneistä. Siksi ne ovat samat kaikilla
   laitteilla, ja jos treenin poistaa, myös sen tuoma merkki poistuu. Tapahtumamerkit (EVENT_BADGES) kavereista,
   vahvistuksista, haasteesta ja yhteisistä treenipäivistä myöntää palvelin, ja ne säilyvät (supabase/migrations).

   Kehitysmerkin voi saada monta kertaa: kun se on ansaittu, seuraava 10 tai 25 prosenttia lasketaan siitä tuloksesta,
   jolla merkki tuli. Samoin putkimerkki tulee uudelleen aina, kun samaan putkeen kertyy yhtä monta viikkoa lisää:
   12 viikon putki tuo 4 viikon merkin kolmesti. Katkennut putki alkaa alusta, mutta ansaitut merkit säilyvät.

   Auton, norsun ja valaan verran kiloja voi nostaa kerran kalenterikvartaalissa, ja kilot lasketaan kvartaalin alusta.
   Rekan kilot eivät nollaudu: merkki tulee aina, kun kaikista kiloista täyttyy uusi 76 000 kg.
   Ennen tätä sääntöä auton ja norsun sai kerran, kaikista kiloista. Silloin ansaitut säilyvät (TOTAL_ONCE_UNTIL).

   Putki lasketaan kalenteriviikoista (ma–su), jotta lepopäivät eivät katkaise sitä. Merkeissä palkitaan
   säännöllisyydestä ja kehityksestä, ja painorajat saa myös arvioidulla maksimilla, jottei maksimia
   tarvitse kokeilla merkin takia.

   Aamuvirkun saa jokaisesta päivästä, jona treeni on aloitettu ennen klo 10. Saman päivän treenit ovat yksi käynti.

   Sisupussin saa kerran kalenterikvartaalissa treenistä, jossa koko treenistä arvioitu maksimi (fatigue.js) on vähintään 5 % suurempi kuin
   parhaasta sarjasta arvioitu. Pelkkä 5 % täyttyisi jo kolmella kevyellä samanlaisella sarjalla, joten parhaan sarjan
   on oltava myös vähintään 95 % aiempien treenipäivien parhaasta (GRIT_SHARE). Vain kerran kvartaalissa, jottei se houkuttele väsyttämään itseään joka treenissä.

   Juhlapyhän merkin saa yhdestä treenistä juhlan aikaan (HOLIDAYS), kerran kussakin juhlassa.
   Uusivuosi on yksi juhla, vaikka sen väli (30.12.–3.1.) ylittää vuodenvaihteen.
   Teemapäivän merkin saa samoin, mutta vain oikeana päivänä.

   Penkkisynttärit saa treenistä, jonka tekee viikon sisällä siitä, kun käytön aloituksesta on täynnä vuosi tai useampi
   (birthdayWindow). Sen numero kertoo vuodet eikä kertoja, joten väliin jäänyt vuosi näkyy numerossa.

   Syöte on lista treeneistä vanhimmasta uusimpaan:
     { id: treenin tunniste, date: 'VVVV-KK-PP', week: viikon järjestysnumero, max: paras 1RM, total: nostetut kilot,
       bodyWeight: oma paino tai null, whole: koko treenistä arvioitu maksimi tai null,
       morning: true, jos treeni alkoi ennen klo 10, holidays: treenin päivän juhlat (holidaysOn),
       birthday: täyttyneet vuodet, jos treeni on synttäriviikolla, muuten null (birthdayYears) } */

const BADGES = [
  { id: 'morning', kind: 'morning', target: 1, emoji: '🐦', name: 'Aamuvirkku', hint: 'Treenin alku ennen klo\u00a010' },
  { id: 'birthday', kind: 'birthday', target: 1, emoji: '🎂', name: 'Penkki\u00adsynttärit' },
  { id: 'grit', kind: 'grit', period: 'quarter', target: 5, emoji: '🔋', name: 'Sisupussi', hint: 'Jaksa kovaa vielä väsyneenä' },
  { id: 'kg40', kind: 'weight', target: 40, emoji: '🥉', name: '40 kg' },
  { id: 'kg60', kind: 'weight', target: 60, emoji: '🥈', name: '60 kg' },
  { id: 'kg80', kind: 'weight', target: 80, emoji: '🥇', name: '80 kg' },
  { id: 'kg100', kind: 'weight', target: 100, emoji: '💯', name: '100 kg' },
  { id: 'kg120', kind: 'weight', target: 120, emoji: '💎', name: '120 kg' },
  { id: 'kg140', kind: 'weight', target: 140, emoji: '🦍', name: '140 kg' },
  { id: 'body', kind: 'body', target: 1, emoji: '🤸', name: 'Oma paino' },
  { id: 'growth10', kind: 'growth', target: 10, emoji: '🌱', name: 'Kehitys +10\u00a0%' },
  { id: 'growth25', kind: 'growth', target: 25, emoji: '🚀', name: 'Kehitys +25\u00a0%' },
  { id: 'streak4', kind: 'streak', target: 4, emoji: '🔥', name: '4 viikon putki' },
  { id: 'streak12', kind: 'streak', target: 12, emoji: '⚡', name: '12 viikon putki' },
  { id: 'streak26', kind: 'streak', target: 26, emoji: '👑', name: 'Puolen vuoden putki' },
  // Suuntaa antavat painot: henkilöauto 1 500 kg, afrikannorsu 5 000 kg, ryhävalas 30 000 kg. 76 000 kg on Suomen teiden suurin sallittu yhdistelmäpaino.
  { id: 'car', kind: 'total', period: 'quarter', target: 1500, emoji: '🚗', name: 'Auton verran' },
  { id: 'elephant', kind: 'total', period: 'quarter', target: 5000, emoji: '🐘', name: 'Norsun verran' },
  { id: 'whale', kind: 'total', period: 'quarter', target: 30000, emoji: '🐋', name: 'Valaan verran' },
  { id: 'truck', kind: 'total', target: 76000, emoji: '🚛', name: 'Rekan verran' },
  { id: 'newyear', kind: 'holiday', target: 1, emoji: '🎆', name: 'Uuden vuoden startti' },
  { id: 'easter', kind: 'holiday', target: 1, emoji: '🐣', name: 'Pääsiäis\u00admuna' },
  { id: 'mayday', kind: 'holiday', target: 1, emoji: '🎈', name: 'Vappu\u00adpumppi' },
  { id: 'midsummer', kind: 'holiday', target: 1, emoji: '🌞', name: 'Juhannus\u00adnosto' },
  { id: 'independence', kind: 'holiday', target: 1, emoji: '🇫🇮', name: 'Itsenäinen suoritus' },
  { id: 'christmas', kind: 'holiday', target: 1, emoji: '🎅', name: 'Joulu\u00adpunnerrus' },
  { id: 'runeberg', kind: 'theme', target: 1, emoji: '🧁', name: 'Runebergin torttu' },
  { id: 'sami', kind: 'theme', target: 1, emoji: '💙', name: 'Saamelaisten kansallis\u00adpäivä' },
  { id: 'valentine', kind: 'theme', target: 1, emoji: '💝', name: 'Sydämellinen nosto' },
  { id: 'kalevala', kind: 'theme', target: 1, emoji: '🔨', name: 'Sammon takoja' },
  { id: 'april', kind: 'theme', target: 1, emoji: '🤡', name: 'Ei aprillipila' },
  { id: 'force', kind: 'theme', target: 1, emoji: '🌌', name: 'Voiman päivä' },
  { id: 'chocolate', kind: 'theme', target: 1, emoji: '🍫', name: 'Suklaalevyt' },
  { id: 'coffee', kind: 'theme', target: 1, emoji: '☕', name: 'Kahvipumppi' },
  { id: 'cinnamon', kind: 'theme', target: 1, emoji: '🥐', name: 'Korvapuusti\u00adpunnerrus' },
  { id: 'failure', kind: 'theme', target: 1, emoji: '💡', name: 'Pieleen meni' },
  { id: 'singles', kind: 'theme', target: 1, emoji: '☝️', name: 'Ykkösnosto' },
];

// Tunnisteet ovat samat kuin tietokannassa. hint kertoo, mistä merkin saa.
const EVENT_BADGES = [
  { id: 'friends1', kind: 'friends', target: 1, emoji: '🤝', name: '1 kaveri' },
  { id: 'friends5', kind: 'friends', target: 5, emoji: '🙌', name: '5 kaveria' },
  { id: 'friends10', kind: 'friends', target: 10, emoji: '🎉', name: '10 kaveria' },
  { id: 'confirmed', kind: 'event', emoji: '✅', name: 'Vahvistettu tulos', hint: 'Kun kaveri vahvistaa nostosi' },
  { id: 'confirmer', kind: 'event', emoji: '👀', name: 'Vahvistanut tuloksen', hint: 'Kun vahvistat kaverin noston' },
  { id: 'challenge', kind: 'event', emoji: '🏆', name: 'Kaveri\u00adhaasteen voittaja', hint: 'Kehityt kuussa eniten' },
  // Penkkitreeni samana päivänä kavereiden kanssa. Päivästä tulee yksi merkki, suurimman porukan mukaan.
  { id: 'pair', kind: 'event', emoji: '✌️', name: 'Penkkipari', hint: 'Sinä ja kaveri samana päivänä' },
  { id: 'trio', kind: 'event', emoji: '🔱', name: 'Kolmen kopla', hint: 'Sinä ja 2 kaveria samana päivänä' },
  { id: 'quad', kind: 'event', emoji: '🍀', name: 'Nelinveto', hint: 'Sinä ja vähintään 3 kaveria samana päivänä' },
];

/* Merkit välipäivän huolloista ja aerobisista. Päivät tallennetaan kuten treenit, ja merkit lasketaan niistä.
   Viikko- ja kuukausimerkin saa kerran kalenteriviikossa ja -kuukaudessa, joten kertoja ei kannata kerätä levon kustannuksella. */
const CARE_BADGES = [
  { id: 'care1', kind: 'care', period: 'all', target: 1, emoji: '🔧', name: 'Ensimmäinen huolto' },
  { id: 'careweek', kind: 'care', period: 'week', target: 2, emoji: '🧰', name: '2 huoltoa viikossa' },
  { id: 'caremonth', kind: 'care', period: 'month', target: 8, emoji: '🛡️', name: '8 huoltoa kuussa' },
];
const CARDIO_BADGES = [
  { id: 'move1', kind: 'cardio', period: 'all', target: 1, emoji: '👟', name: 'Ensimmäinen aerobinen' },
  { id: 'moveweek', kind: 'cardio', period: 'week', target: 2, emoji: '🚴', name: '2 aerobista viikossa' },
  { id: 'movemonth', kind: 'cardio', period: 'month', target: 8, emoji: '❤️‍🔥', name: '8 aerobista kuukaudessa' },
];

// Kellonajat tunteina. Aloitusaikaa ei kirjata, joten se päätellään tallennushetkestä.
const MORNING_FROM = 4;    // sitä aiemmin tallennettu on yön treeni
const MORNING_END = 10;    // treeni on aloitettava ennen tätä
const MORNING_ASK = 12;    // tähän asti tallennettu on voinut alkaa ennen kymmentä

/** Alkoiko päivän `date` treeni aamulla, kun se tallennettiin hetkellä `savedAt` (ms)? null, jos sitä pitää kysyä. */
function morningStart(date, savedAt) {
  const saved = new Date(savedAt);
  const [year, month, day] = date.split('-').map(Number);
  if (saved.getFullYear() !== year || saved.getMonth() + 1 !== month || saved.getDate() !== day) return false;
  const hour = saved.getHours();
  if (hour < MORNING_FROM || hour >= MORNING_ASK) return false;
  return hour < MORNING_END ? true : null;
}

/* ---------- Juhlapyhät ---------- */

const isoDay = (year, month, day) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);

/** Pääsiäissunnuntai gregoriaanisessa kalenterissa (Meeus–Jones–Butcher). */
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}

/** Juhannuspäivä on 20.–26.6. osuva lauantai. */
const midsummerDay = (year) => [6, 26 - (new Date(Date.UTC(year, 5, 26)).getUTCDay() + 1) % 7];

// day: juhlan kuukausi ja päivä, before ja after: montako päivää väli kestää ennen juhlaa ja sen jälkeen
const HOLIDAYS = {
  newyear: { day: () => [1, 1], before: 2, after: 2 },
  easter: { day: easterSunday, before: 2, after: 2 },
  mayday: { day: () => [5, 1], before: 2, after: 1 },
  midsummer: { day: midsummerDay, before: 2, after: 0 },
  independence: { day: () => [12, 6], before: 2, after: 2 },
  christmas: { day: () => [12, 25], before: 2, after: 2 },
  runeberg: { day: () => [2, 5], before: 0, after: 0 },
  sami: { day: () => [2, 6], before: 0, after: 0 },
  valentine: { day: () => [2, 14], before: 0, after: 0 },
  kalevala: { day: () => [2, 28], before: 0, after: 0 },
  april: { day: () => [4, 1], before: 0, after: 0 },
  force: { day: () => [5, 4], before: 0, after: 0 },
  chocolate: { day: () => [7, 7], before: 0, after: 0 },
  coffee: { day: () => [10, 1], before: 0, after: 0 },
  cinnamon: { day: () => [10, 4], before: 0, after: 0 },
  failure: { day: () => [10, 13], before: 0, after: 0 },
  singles: { day: () => [11, 11], before: 0, after: 0 },
};

/** Juhlan väli { from, to }, joka on käynnissä päivänä `date` tai alkaa seuraavaksi. */
function holidayWindow(id, date) {
  for (let year = Number(date.slice(0, 4)); ; year += 1) {
    const [month, day] = HOLIDAYS[id].day(year);
    const to = isoDay(year, month, day + HOLIDAYS[id].after);
    if (to >= date) return { from: isoDay(year, month, day - HOLIDAYS[id].before), to };
  }
}

/** Sen juhlan päivä, jonka väliin `date` osuu: 5.12. treenistä 6.12. ja 30.12. treenistä 1.1. */
function holidayDay(id, date) {
  const [year, month, day] = holidayWindow(id, date).to.split('-').map(Number);
  return isoDay(year, month, day - HOLIDAYS[id].after);
}

/** Päivän juhlat ja teemapäivät [{ id, from, to }]. Aprillipäivä voi osua pääsiäiseen. */
const holidaysOn = (date) => Object.keys(HOLIDAYS)
  .map((id) => ({ id, ...holidayWindow(id, date) }))
  .filter(({ from }) => from <= date);

/** Aikaväli lyhyesti: 26.–30.3., 30.12.–3.1. tai 5.2. */
function holidaySpan({ from, to }) {
  const [[fromMonth, fromDay], [toMonth, toDay]] = [from, to].map((iso) => iso.split('-').slice(1).map(Number));
  if (from === to) return `${toDay}.${toMonth}.`;
  return `${fromDay}.${fromMonth === toMonth ? '' : `${fromMonth}.`}–${toDay}.${toMonth}.`;
}

/** Merkki, josta muistutetaan: { ...merkki, from, to } tai null. Juhlasta muistutetaan sen aikana, teemapäivästä myös
    edellisenä päivänä, mutta ei, jos treeniä ehdotetaan (nextDay) vasta sen jälkeen. Näistä se, jolla on vähiten aikaa. */
function openHoliday(badges, today, nextDay) {
  const [year, month, day] = today.split('-').map(Number);
  const tomorrow = isoDay(year, month, day + 1);
  return badges.filter((b) => Object.hasOwn(HOLIDAYS, b.id))
    .map((b) => ({ ...b, ...holidayWindow(b.id, today) }))
    .filter(({ kind, date, from, to }) => (kind === 'theme' ? from <= tomorrow && nextDay <= to : from <= today) && !(date >= from))
    .sort((a, b) => a.to.localeCompare(b.to))[0] ?? null;
}

/* ---------- Penkkisynttärit ---------- */

const RELEASED = '2026-12-23';   // sovelluksen julkaisu: sitä vanhempi tallennushetki on väärin käyvästä kellosta tai puuttuu (0)
const BIRTHDAY_DAYS = 7;         // synttäripäivä ja kuusi seuraavaa

/** Käytön aloituspäivä treenien tallennushetkistä (ms), tai null. Jälkikäteen lisätty vanha treeni ei aikaista sitä. */
function birthdayStart(savedTimes) {
  const days = savedTimes.map((ms) => { const d = new Date(ms); return isoDay(d.getFullYear(), d.getMonth() + 1, d.getDate()); });
  return days.filter((day) => day >= RELEASED).sort()[0] ?? null;
}

/** Synttäriviikko { years, from, to }, joka on käynnissä päivänä `date` tai alkaa seuraavaksi.
    Karkauspäivänä aloittaneen vuosi täyttyy tavallisena vuonna 1.3. */
function birthdayWindow(start, date) {
  const [year, month, day] = start.split('-').map(Number);
  for (let years = 1; ; years += 1) {
    const to = isoDay(year + years, month, day + BIRTHDAY_DAYS - 1);
    if (to >= date) return { years, from: isoDay(year + years, month, day), to };
  }
}

/** Montako vuotta täyttyi, jos `date` on synttäriviikolla, muuten null. */
function birthdayYears(start, date) {
  if (start === null) return null;
  const { years, from } = birthdayWindow(start, date);
  return from <= date ? years : null;
}

/** Käynnissä oleva synttäriviikko, jos sen merkkiä ei ole vielä saatu, muuten null. */
function openBirthday(badges, start, today) {
  if (birthdayYears(start, today) === null) return null;
  const week = birthdayWindow(start, today);
  return badges.find((b) => b.kind === 'birthday').date >= week.from ? null : week;
}

/* ---------- Nostetut kilot ---------- */

const TOTAL_ONCE_UNTIL = '2026-12-25';   // tähän päivään asti auton ja norsun sai ensimmäisen kerran kaikista kiloista
const TOTAL_ONCE = ['car', 'elephant'];

/** Päivän kalenterikvartaalin ensimmäinen päivä. `ahead` on, montako kvartaalia siitä eteenpäin. */
function quarterStart(date, ahead = 0) {
  const [year, month] = date.split('-').map(Number);
  return isoDay(year, (Math.floor((month - 1) / 3) + ahead) * 3 + 1, 1);
}

const SPOTTER_SHARE = 0.9;   // raskas nosto: vähintään 90 % omasta maksimista, noin 3 toiston paino

const GRIT_SHARE = 0.95;     // Sisupussi: paras sarja vähintään näin lähellä aiempien päivien parasta

/** Peräkkäiset treeniviikot. `current` on 0, kun viime viikko jäi väliin: kesken oleva viikko ei vielä katkaise putkea. */
function weekStreak(weeks, thisWeek) {
  const sorted = [...new Set(weeks)].filter((week) => week <= thisWeek).sort((a, b) => a - b);
  let run = 0;
  let longest = 0;
  sorted.forEach((week, i) => {
    run = i > 0 && sorted[i - 1] === week - 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  const last = sorted[sorted.length - 1];
  return { current: last >= thisWeek - 1 ? run : 0, longest, doneThisWeek: last === thisWeek };
}

/** Treenimerkit: { ...merkki, value: tilanne nyt tai null, dates: ansaitut päivät,
    sessionIds: samassa järjestyksessä treenit, joista merkki tuli,
    numbers: samoin merkin numerot (1, 2, 3... tai synttäreissä vuodet), count: viimeisin numero, muuten 0, date: viimeisin ansaittu päivä tai null,
    nextFrom: päivä, josta alkaen merkin voi saada uudelleen, jos se on jo saatu tässä kvartaalissa, muuten null }.
    Kilomerkeissä value on kilot kohti seuraavaa merkkiä: `today`-päivän kvartaalin kilot, tai rekassa edellisen merkin jälkeiset. */
function badgeProgress(sessions, today = sessions.at(-1)?.date) {
  const now = { grit: 0, weight: 0, body: null, streak: 0, total: 0, morning: 0, holiday: 0, theme: 0, birthday: 0 };
  const earned = Object.fromEntries(BADGES.map((b) => [b.id, []]));   // treenit, joista merkki tuli
  const base = {};   // kehitysmerkin lähtötaso: ensimmäinen treenipäivä tai tulos, jolla merkki viimeksi tuli
  let quarter = null;   // käsiteltävän treenin kvartaali ja sen kilot
  let quarterTotal = 0;
  const value = ({ id, kind }) => (kind === 'growth' ? (base[id] ? (now.weight / base[id] - 1) * 100 : 0) : now[kind]);
  let first = null;   // ensimmäisen treenipäivän paras: siihen kehitystä verrataan
  let earlier = null;   // aiempien treenipäivien paras
  let day = null;
  let run = 0;
  let week = null;
  for (const session of sessions) {
    if (first === null || (session.date === first.date && session.max > first.max)) first = session;
    const newWeek = session.week !== week;
    if (newWeek) {
      run = week !== null && session.week === week + 1 ? run + 1 : 1;
      week = session.week;
    }
    if (session.date !== day) {
      if (day !== null) earlier = now.weight;
      day = session.date;
    }
    now.weight = Math.max(now.weight, session.max);
    now.streak = Math.max(now.streak, run);
    now.total += session.total;
    now.grit = session.whole && earlier !== null && session.max >= GRIT_SHARE * earlier - 1e-9 ? (session.whole / session.max - 1) * 100 : 0;   // tästä treenistä
    const start = quarterStart(session.date);
    quarterTotal = (start === quarter ? quarterTotal : 0) + session.total;
    quarter = start;
    if (session.bodyWeight !== null) now.body = Math.max(now.body ?? 0, session.max / session.bodyWeight);
    for (const badge of BADGES) {
      const { id, kind, target } = badge;
      if (kind === 'growth' && session.date === first.date) base[id] = first.max;
      if (kind === 'streak') {
        if (newWeek && run % target === 0) earned[id].push(session);
        continue;
      }
      if (kind === 'total') {
        const last = earned[id].at(-1);
        const reached = badge.period !== 'quarter' ? now.total >= (earned[id].length + 1) * target - 1e-6
          : !(last && last.date >= quarter) && (quarterTotal >= target - 1e-6
            || (!last && TOTAL_ONCE.includes(id) && session.date <= TOTAL_ONCE_UNTIL && now.total >= target - 1e-6));
        if (reached) earned[id].push(session);
        continue;
      }
      if (kind === 'grit') {
        const last = earned[id].at(-1);
        if (now.grit >= target - 1e-9 && !(last && last.date >= quarter)) earned[id].push(session);
        continue;
      }
      if (kind === 'morning') {
        if (session.morning && earned[id].at(-1)?.date !== session.date) now.morning = earned[id].push(session);
        continue;
      }
      if (kind === 'birthday') {
        if (session.birthday && earned[id].at(-1)?.birthday !== session.birthday) earned[id].push(session);
        continue;
      }
      if (kind === 'holiday' || kind === 'theme') {
        const holiday = session.holidays?.find((h) => h.id === id);
        const last = earned[id].at(-1)?.date ?? '';
        if (holiday && last < holiday.from) earned[id].push(session);
        continue;
      }
      if (kind !== 'growth' && earned[id].length > 0) continue;
      if (value(badge) === null || value(badge) < target - 1e-9) continue;
      earned[id].push(session);
      if (kind === 'growth') base[id] = now.weight;
    }
  }
  const thisQuarter = today ? quarterStart(today) : null;
  const totalValue = ({ id, period, target }) => (period !== 'quarter' ? now.total - earned[id].length * target : quarter === thisQuarter ? quarterTotal : 0);
  return BADGES.map((badge) => {
    const date = earned[badge.id].at(-1)?.date ?? null;
    const numbers = earned[badge.id].map((s, i) => (badge.kind === 'birthday' ? s.birthday : i + 1));
    return {
      ...badge,
      value: badge.kind === 'total' ? totalValue(badge) : value(badge),
      dates: earned[badge.id].map((s) => s.date),
      sessionIds: earned[badge.id].map((s) => s.id),
      numbers,
      count: numbers.at(-1) ?? 0,
      date,
      nextFrom: badge.period === 'quarter' && date !== null && date >= thisQuarter ? quarterStart(today, 1) : null,
    };
  });
}

/** Huolto- tai aerobisen merkit (badges) samassa muodossa. days: { date, week } vanhimmasta uusimpaan, today samoin.
    value on kertojen määrä merkin jaksolla: kaikki, kuluva viikko tai kuluva kuukausi. */
function periodProgress(badges, days, today) {
  const periodOf = { all: () => 'kaikki', week: (day) => day.week, month: (day) => day.date.slice(0, 7) };
  return badges.map((badge) => {
    const period = periodOf[badge.period];
    const done = new Map();
    const dates = [];
    for (const day of days) {
      const count = (done.get(period(day)) ?? 0) + 1;
      done.set(period(day), count);
      if (count === badge.target) dates.push(day.date);
    }
    return { ...badge, value: done.get(period(today)) ?? 0, dates, count: dates.length, date: dates.at(-1) ?? null };
  });
}

/** Tapahtumamerkit samassa muodossa. awards on palvelimelta: { tunniste: { count, date } }, tai null ilman tiliä. */
const eventProgress = (awards, friendCount) => EVENT_BADGES.map((badge) => ({
  ...badge,
  value: badge.kind === 'friends' ? Math.min(friendCount, badge.target) : null,
  count: awards?.[badge.id]?.count ?? 0,
  date: awards?.[badge.id]?.date ?? null,
}));

/** Rivi etusivulle, kun `count` kaveria on jo treenannut tänään. Nimiä ei kerrota. Kuva on siitä merkistä, jonka treenillä saisi. */
function friendsTodayText(count) {
  const { emoji } = EVENT_BADGES.find((b) => b.id === (count === 1 ? 'pair' : count === 2 ? 'trio' : 'quad'));
  return `${emoji} ${count === 1 ? 'Kaverisi on' : `${count} kaveriasi on`} jo treenannut tänään`;
}

/** Kaverilistan rivi kaverin viimeisimmästä penkkitreenin päivästä. Vuosi kerrotaan vain, jos se ei ole kuluva. */
function lastDayText(day, today) {
  const [[y, m, d], [thisYear]] = [day, today].map((iso) => iso.split('-').map(Number));
  const days = (Date.parse(today) - Date.parse(day)) / 86400000;   // pelkkä päivä on UTC-aikaa, joten kesäaika ei vaikuta
  if (days <= 0) return 'Treenasi tänään';
  if (days === 1) return 'Treenasi eilen';
  return `Treenasi viimeksi ${d}.${m}.${y === thisYear ? '' : y}`;
}

/** Merkit kavereille lähetettävänä listana: kg40, tai growth10x3, jos merkin on saanut monesti. Jokaisesta lähtee
    yksi tunniste, koska palvelin ottaa niitä enintään 50.
    Raja on nyt täynnä: ennen seuraavaa merkkiä nosta tietokannan rajaa (profiles_badges_check).
    Oman painon merkistä voisi päätellä painon, joten sitä ei jaeta. */
const badgeCodes = (badges) => badges.filter((b) => b.count > 0 && b.id !== 'body')
  .map((b) => (b.count === 1 ? b.id : `${b.id}x${b.count}`));

/** Kaverin merkit listasta: [{ ...merkki, count }]. */
function badgesFromCodes(codes) {
  const times = new Map((codes ?? []).map((code) => code.split('x')).filter(([, n]) => n > 1).map(([id, n]) => [id, Number(n)]));
  return [...BADGES, ...CARE_BADGES, ...CARDIO_BADGES, ...EVENT_BADGES].filter((b) => codes?.includes(b.id) || times.has(b.id)).map((b) => ({ ...b, count: times.get(b.id) ?? 1 }));
}

// Hall of Famen riville nostettavat merkit tärkeimmästä alkaen. Muista aiheista otetaan merkki vasta näiden jälkeen.
const TOP_KINDS = ['weight', 'streak', 'challenge', 'total', 'growth', 'care', 'cardio'];

/** Enintään `limit` merkkiä Hall of Famen riville: kustakin aiheesta ylin, jotta rivi kertoo muustakin kuin painosta. */
function topBadges(badges, limit) {
  const kindOf = (b) => (b.id === 'challenge' ? 'challenge' : b.kind);
  const best = TOP_KINDS.map((kind) => badges.filter((b) => kindOf(b) === kind).pop()).filter(Boolean);
  return [...best, ...badges.filter((b) => !best.includes(b))].slice(0, limit);
}

/** Merkit, jotka on saatu edellisen tilanteen jälkeen, ensimmäistä kertaa tai uudelleen. */
function newBadges(before, after) {
  const had = new Map(before.map((b) => [b.id, b.count]));
  return after.filter((b) => b.count > (had.get(b.id) ?? 0));
}

/** Lähimpänä oleva putki- tai kilomerkki. Kilomerkkiä ehdotetaan myös uudelleen, kun sen voi taas saada.
    Painorajaa ei tarjota tavoitteeksi, jottei se houkuttele kokeilemaan maksimia. */
const nextBadge = (badges) => badges.filter((b) => (b.kind === 'streak' && b.date === null) || (b.kind === 'total' && b.nextFrom === null))
  .sort((a, b) => b.value / b.target - a.value / a.target)[0];

/** Viimeksi saadut merkit, uusin ensin. Samana päivänä saaduista ensin luettelon myöhempi, esimerkiksi 60 kg ennen 40 kg:aa. */
const latestBadges = (badges, limit) => badges.filter((b) => b.date !== null).reverse()
  .sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);

/** Merkit, joita ei ole vielä käyty katsomassa. seen on { tunniste: count }. Vanhat merkit eivät ole uusia,
    vaikka laite tai kirjautuminen olisi: `since` on varhaisin päivä, jolta merkki voi olla uusi. */
const unseenBadges = (badges, seen, since) => badges.filter((b) => b.date !== null && b.date >= since && b.count > (seen[b.id] ?? 0));

/** Treenien tuomat merkit: Map treenin tunnisteesta sen merkkeihin. count on tässä merkin järjestysnumero, esimerkiksi 2 toisella kerralla. */
function sessionBadges(badges) {
  const result = new Map();
  for (const badge of badges) {
    badge.sessionIds.forEach((id, i) => result.set(id, [...(result.get(id) ?? []), { ...badge, count: badge.numbers[i] }]));
  }
  return result;
}

/** Kehityskäyrän merkit ryhminä, jotta lähekkäiset eivät mene päällekkäin.
    `days` on lista { x: paikka pikseleinä, badges } vasemmalta oikealle. Alle `gap` pikselin päässä ryhmän alusta
    olevat päivät yhdistetään, ja ryhmästä näytetään ensimmäisen päivän raskain painomerkki tai viimeinen muu merkki. */
function badgeGroups(days, gap) {
  const groups = [];
  for (const day of days) {
    const group = groups[groups.length - 1];
    if (group && day.x - group.x < gap) group.days.push(day);
    else groups.push({ x: day.x, days: [day], main: day.badges.filter((b) => b.kind === 'weight').pop() ?? day.badges[day.badges.length - 1] });
  }
  return groups.map((group) => ({ ...group, count: group.days.reduce((sum, day) => sum + day.badges.length, 0) }));
}

const ROW_LENGTH = 48;   // merkkejä rivillä, jotta kaavion selite mahtuu 360 pikselin näytölle

/** Merkkien nimet kaavion selitteen riveinä: kaksi rivillä, jos ne mahtuvat. */
function badgeRows(names) {
  const rows = [];
  let single = false;   // onko viimeisellä rivillä yksi nimi
  for (const name of names) {
    const pair = `${rows.at(-1)}   ${name}`;
    single = !(single && [...pair].length <= ROW_LENGTH);
    if (single) rows.push(name);
    else rows[rows.length - 1] = pair;
  }
  return rows;
}

/** Onko paino niin lähellä omaa maksimia, että varmistaja on tarpeen. */
const needsSpotter = (weight, max) => max !== null && weight >= SPOTTER_SHARE * max - 1e-9;

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { isoDay, BADGES, EVENT_BADGES, weekStreak, badgeProgress, eventProgress, friendsTodayText, lastDayText, CARE_BADGES, CARDIO_BADGES, periodProgress, badgeCodes, badgesFromCodes, topBadges, newBadges, nextBadge, latestBadges, unseenBadges, badgeGroups, sessionBadges, needsSpotter, morningStart, holidayWindow, holidayDay, holidaysOn, holidaySpan, openHoliday, badgeRows, birthdayStart, birthdayWindow, birthdayYears, openBirthday };
