'use strict';

/* Raskaimman noston ennätys ja treenien ennätysmerkinnät. Pelkkää laskentaa, ei sivun käsittelyä. */

/** Raskain nosto treenien raskaimmista sarjoista { weight, reps }, vanhimmasta uusimpaan.
    Samalla painolla enemmän toistoja voittaa, ja tasatuloksessa ennätys pysyy ensin tehdyllä.
    index: ennätyssarjan paikka. kind: 'weight' = viimeisin treeni toi uuden painon, 'reps' = viimeisin treeni toi
    lisää toistoja samalla painolla, 'own' = ennätys on aiemmasta treenistä. null, jos sarjoja ei ole. */
function liftRecord(sets) {
  if (sets.length === 0) return null;
  let index = 0;
  let kind = 'weight';
  sets.forEach((set, i) => {
    const best = sets[index];
    if (set.weight > best.weight) [index, kind] = [i, 'weight'];
    else if (set.weight === best.weight && set.reps > best.reps) [index, kind] = [i, 'reps'];
  });
  return { index, kind: index === sets.length - 1 ? kind : 'own' };
}

/** Treenit, jotka olivat tekohetkellään ennätyksiä: Map tunnisteesta tietoon { lift: 'weight' | 'reps' | null, max: true | false }.
    lifts on { id, set: treenin raskain sarja, max: arvioitu maksimi } vanhimmasta uusimpaan. Säännöt ovat samat kuin Ennätykset-kortissa. */
function recordHistory(lifts) {
  const result = new Map();
  let best = null;
  let bestMax = -Infinity;
  for (const { id, set, max } of lifts) {
    const { kind } = liftRecord(best === null ? [set] : [best, set]);
    if (kind !== 'own') best = set;
    const record = { lift: kind === 'own' ? null : kind, max: max > bestMax + 1e-9 };
    if (record.max) bestMax = max;
    if (record.lift !== null || record.max) result.set(id, record);
  }
  return result;
}

const recordLabel = ({ lift, max }) => (lift === 'reps' ? (max ? 'Uusi ennätys: toistot ja arvio' : 'Uusi toistoennätys')
  : !max ? 'Uusi ennätys: nosto' : lift ? 'Uusi ennätys: nosto ja arvio' : 'Uusi ennätys: arvioitu maksimi');

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { liftRecord, recordHistory, recordLabel };
