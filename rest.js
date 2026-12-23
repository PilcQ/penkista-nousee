'use strict';

/* Lepopäivät edellisen penkkitreenin jälkeen. Pelkkää laskentaa, ei sivun käsittelyä.

   Miesten penkkimaksimi oli tutkimuksessa alentunut vielä 24 tunnin kuluttua, mutta ei enää 48 tunnin
   (https://pubmed.ncbi.nlm.nih.gov/20625191/). Loppuun asti tehtyjen sarjojen jälkeen lihasvauriomerkit
   palautuivat 48–72 tunnissa (https://pubmed.ncbi.nlm.nih.gov/30779596/). Siksi tavallisen treenin jälkeen
   ehdotetaan yhtä lepopäivää ja raskaan jälkeen kahta. Raskaan treenin rajat ovat harkittuja lähtöarvoja.

   Syöte on lista treenipäivistä vanhimmasta uusimpaan. Saman päivän treenit ovat yksi päivä:
     { day: päivän järjestysnumero, max: paras 1RM, weight: raskain paino,
       total: nostetut kilot tai null, jos päivästä on kirjattu vain paras sarja,
       feelings: [fiiliksen id], other: true, jos tehtiin myös muita rinta- tai olkapääliikkeitä } */

const REST = {
  maxWeeklyDays: 3,     // tavoitellaan 2–3 treeniä viikossa
  compareDays: 42,      // tavallinen treeni: viimeiset 6 viikkoa
  minCompare: 3,        // treenejä vähintään, ennen kuin tavallinen määrä tunnetaan
  heavyFactor: 1.2,     // raskas: vähintään 20 % tavallista enemmän kiloja
  tiredFeelings: ['tired', 'bad'],
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Syy kahteen lepopäivään, tai null, kun yksi riittää: 'record' | 'heavy' | 'tired' | 'other' | 'frequent'. */
function extraRestReason(days) {
  const last = days[days.length - 1];
  const earlier = days.slice(0, -1);

  // Ensimmäinen treeni ei ole vielä ennätys, koska vertailukohtaa ei ole.
  const beats = (key) => earlier.length > 0 && earlier.every((d) => last[key] > d[key] + 1e-9);
  if (beats('max') || beats('weight')) return 'record';

  const totals = earlier.filter((d) => d.total !== null && last.day - d.day <= REST.compareDays).map((d) => d.total);
  if (last.total !== null && totals.length >= REST.minCompare
    && last.total >= REST.heavyFactor * median(totals) - 1e-9) return 'heavy';

  if (last.feelings.some((id) => REST.tiredFeelings.includes(id))) return 'tired';
  if (last.other) return 'other';

  // Montako treeniä 7 päivään tulisi, jos seuraava olisi jo yhden lepopäivän jälkeen.
  const recent = days.filter((d) => last.day + 2 - d.day < 7).length;
  return recent >= REST.maxWeeklyDays ? 'frequent' : null;
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { extraRestReason };
