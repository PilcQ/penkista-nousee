'use strict';

/* Raskaimman noston ennätys. Pelkkää laskentaa, ei sivun käsittelyä. */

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

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { liftRecord };
