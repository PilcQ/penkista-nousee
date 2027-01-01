'use strict';

/* Treenien ja omien tietojen yhdistäminen laitteen ja tilin välillä. Ei sivun käsittelyä eikä verkkoa.
   Jokainen funktio palauttaa uuden tilan ja jättää vanhan ennalleen.

   Tilan synkronointikentät (app.js: defaultState):
     owner        tili, jolle tilan treenit kuuluvat, tai null, jos ne ovat vain tällä laitteella
     seq          viimeisin palvelimelta haettu muutosnumero
     deleted      poistettujen treenien tunnisteet: poistettu ei palaa toiselta laitteelta
     unsent       treenit, joiden lisäys tai poisto (muokkaus on molemmat) pitää vielä lähettää
     unsentProfile { kenttä: muutoksen aika ms }, omien tietojen lähettämättömät muutokset
     care         välipäivän huollot { id, date }. Ne kulkevat tilille samassa jonossa treenien kanssa, merkintänä kind: 'care'
     cardio       välipäivän aerobinen { id, date, type }, samoin merkintänä kind: 'cardio'
     skipDevice   true, kun käyttäjä on kertonut, etteivät laitteen tilittömät treenit ole hänen */

const PROFILE_FIELDS = ['name', 'goal', 'sex', 'birthYear', 'bodyWeight'];
const MARKS = ['care', 'cardio'];   // päivämerkinnät, jotka kulkevat treenien jonossa
const SYNC_BATCH = 200;   // muutoksia yhdessä lähetyksessä

const union = (a, b) => [...new Set([...a, ...b])];

/** Tunniste palautetulle treenille: a, a~2, a~3... Poistettu tunniste ei kelpaa uudelleen. */
function freeId(id, deleted) {
  let next = id;
  while (deleted.has(next)) {
    const [, base, n] = /^(.*)~(\d+)$/.exec(next) ?? [null, next, 1];
    next = `${base}~${Number(n) + 1}`;
  }
  return next;
}

/** Lisää treenit tai huollot (key). Jo tallessa olevaa ei lisätä kahdesti, ja aiemmin poistettu saa uuden tunnisteen. */
function addItems(state, key, items) {
  const deleted = new Set(state.deleted);
  const known = new Set(state[key].map((s) => s.id));
  const added = [];
  for (const item of items) {
    const id = freeId(item.id, deleted);
    if (known.has(id)) continue;
    known.add(id);
    added.push({ ...item, id });
  }
  const unsent = state.owner === null ? state.unsent : union(state.unsent, added.map((s) => s.id));
  return { ...state, [key]: [...state[key], ...added], unsent };
}

function removeItems(state, key, ids) {
  const gone = new Set(ids);
  const next = { ...state, [key]: state[key].filter((s) => !gone.has(s.id)) };
  if (state.owner === null) return next;
  return { ...next, deleted: union(state.deleted, ids), unsent: union(state.unsent, ids) };
}

const addSessions = (state, sessions) => addItems(state, 'sessions', sessions);
const removeSessions = (state, ids) => removeItems(state, 'sessions', ids);

/** Merkitsee huollot tehdyiksi. Tunniste tulee päivästä, joten saman päivän huolto on kaikilla laitteilla sama. */
const addCare = (state, dates) => addItems(state, 'care', dates
  .filter((date) => !state.care.some((c) => c.date === date))
  .map((date) => ({ id: `huolto-${date}`, date })));
const removeCare = (state, date) => removeItems(state, 'care', state.care.filter((c) => c.date === date).map((c) => c.id));

/** Merkitsee päivän aerobisen. Yksi merkintä päivässä, ja lajin voi vaihtaa perumalla merkinnän. */
const addCardio = (state, date, type) => (state.cardio.some((c) => c.date === date) ? state
  : addItems(state, 'cardio', [{ id: `liike-${date}`, date, type }]));
const removeCardio = (state, date) => removeItems(state, 'cardio', state.cardio.filter((c) => c.date === date).map((c) => c.id));

/** Kaikki huollot ja aerobiset toisesta tilasta, esimerkiksi varmuuskopiosta. */
const addMarks = (state, from) => from.cardio.reduce((next, { date, type }) => addCardio(next, date, type),
  addCare(state, from.care.map((c) => c.date)));
const removeMarks = (state) => MARKS.reduce((next, key) => removeItems(next, key, next[key].map((c) => c.id)), state);

/** Korvaa treenin muokatulla. Tilillä muokattu treeni saa uuden tunnisteen ja vanha poistuu, joten muutos kulkee
    muille laitteille samoilla säännöillä kuin lisäys ja poisto. Jos sama treeni muokataan kahdella laitteella
    ilman verkkoa, molemmat saavat saman tunnisteen: ensin perille ehtinyt jää voimaan eikä treeni monistu. */
const replaceSession = (state, id, session) => addSessions(removeSessions(state, [id]), [{ ...session, id }]);

/** Muuttaa omia tietoja ja merkitsee muuttuneet kentät lähetettäviksi. */
function setProfileFields(state, values, now) {
  const changed = PROFILE_FIELDS.filter((key) => key in values && values[key] !== state[key]);
  const next = { ...state };
  for (const key of changed) next[key] = values[key];
  if (state.owner !== null) next.unsentProfile = { ...state.unsentProfile, ...Object.fromEntries(changed.map((key) => [key, now])) };
  return next;
}

/** Liittää laitteen tiedot tiliin. Vain täytetyt kentät lähetetään, eikä aika 0 korvaa tilillä jo olevaa tietoa. */
function adoptState(state, owner, defaults) {
  const filled = PROFILE_FIELDS.filter((key) => state[key] !== defaults[key]);
  return {
    ...state,
    owner,
    seq: 0,
    deleted: [],
    unsent: [...state.sessions, ...MARKS.flatMap((key) => state[key])].map((s) => s.id),
    unsentProfile: Object.fromEntries(filled.map((key) => [key, 0])),
    skipDevice: false,
  };
}

/** Irrottaa tiedot tilistä. Treenit ja omat tiedot jäävät laitteelle. */
const releaseState = (state) => ({
  ...state, owner: null, seq: 0, deleted: [], unsent: [], unsentProfile: {}, skipDevice: false,
});

/** Seuraava lähetettävä erä. */
function nextBatch(state) {
  const ids = new Set(state.unsent.slice(0, SYNC_BATCH));
  const deleted = new Set(state.deleted);
  return {
    add: [...state.sessions, ...MARKS.flatMap((kind) => state[kind].map((c) => ({ ...c, kind })))].filter((s) => ids.has(s.id)),
    remove: [...ids].filter((id) => deleted.has(id)),
    profile: Object.fromEntries(Object.entries(state.unsentProfile).map(([key, at]) => [key, { value: state[key], at }])),
  };
}

/** Yhdistää palvelimen vastauksen tilaan, joka on voinut muuttua lähetyksen aikana.
    `clean` tarkistaa treenit ja omat tiedot samoilla säännöillä kuin laitteelta luettaessa. */
function applySync(state, batch, { seq, rows, profile }, clean) {
  const deleted = new Set(state.deleted);
  const byId = (list) => new Map(list.map((s) => [s.id, s]));
  const sessions = byId(state.sessions);
  const marks = MARKS.map((key) => ({ key, items: byId(state[key]) }));
  const unsent = new Set(state.unsent);
  const ofKind = (kind) => rows.map((r) => r.data).filter((data) => (MARKS.includes(data?.kind) ? data.kind : null) === kind);
  const cleaned = clean({ sessions: ofKind(null), ...Object.fromEntries(MARKS.map((key) => [key, ofKind(key)])) });
  const newSessions = byId(cleaned.sessions);
  for (const mark of marks) mark.incoming = byId(cleaned[mark.key]);
  for (const { id, data } of rows) {
    if (data === null) {
      sessions.delete(id);
      for (const { items } of marks) items.delete(id);
      deleted.add(id);
      unsent.delete(id);
    } else if (!deleted.has(id)) {   // lähetyksen aikana poistettu odottaa vielä poiston lähetystä
      if (newSessions.has(id)) sessions.set(id, newSessions.get(id));   // palvelimen versio on kaikille laitteille sama
      for (const { items, incoming } of marks) if (incoming.has(id)) items.set(id, incoming.get(id));
      unsent.delete(id);
    }
  }

  const next = { ...state };
  const unsentProfile = { ...state.unsentProfile };
  for (const key of PROFILE_FIELDS) {
    if (!profile[key]) continue;
    // Lähetyksen aikana muutettu kenttä jää odottamaan seuraavaa lähetystä.
    if (key in unsentProfile && unsentProfile[key] !== batch.profile[key]?.at) continue;
    delete unsentProfile[key];
    next[key] = clean({ [key]: profile[key].value })[key];
  }
  return {
    ...next,
    seq: Math.max(state.seq, seq),
    sessions: [...sessions.values()],
    ...Object.fromEntries(marks.map(({ key, items }) => [key, [...items.values()]])),
    deleted: [...deleted],
    unsent: [...unsent],
    unsentProfile,
  };
}

/** Laitteelle viimeksi tallennetut kaverit ja profiili, tai null, jos ne ovat jonkun muun. Päivän ja kuukauden mukaan
    vanhenevat tiedot poistetaan: eilisen treenaajat eivät ole tämän päivän, eikä viime kuun kehitys kuulu tähän haasteeseen. */
function savedAccount(saved, userId, today) {
  if (!saved?.profile || !Array.isArray(saved.friends) || !saved.invite || saved.user !== userId) return null;
  const previous = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  const month = saved.day.slice(0, 7);
  const wasLast = month === previous.toISOString().slice(0, 7);
  return {
    ...saved,
    profile: saved.day === today ? saved.profile : { ...saved.profile, friends_today: 0 },
    friends: month === today.slice(0, 7) ? saved.friends
      : saved.friends.map((f) => ({ ...f, growth: null, growth_before: wasLast ? f.growth : null })),
  };
}

// Selaimessa nämä ovat app.js:n ja social.js:n käytössä sellaisinaan, Nodessa testit lataavat ne tästä.
if (typeof module !== 'undefined') {
  module.exports = { SYNC_BATCH, addSessions, removeSessions, replaceSession, addCare, removeCare, addCardio, removeCardio, addMarks, removeMarks, setProfileFields, adoptState, releaseState, nextBatch, applySync, savedAccount };
}
