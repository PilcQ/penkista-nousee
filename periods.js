'use strict';

/* Nostetut kilot -kortin luvut kuluvalta viikolta, kuukaudelta ja vuodelta. Pelkkää laskentaa, ei sivun käsittelyä. */

/** Kuluvan kalenteriviikon, -kuukauden ja -vuoden summat. Syöte: { date: 'VVVV-KK-PP', value }, kuluvan viikon maanantai ja tämä päivä.
    Vuodenvaihteessa viikko voi alkaa edellisen vuoden puolelta, jolloin viikon summa voi olla vuoden summaa suurempi. */
function periodSums(items, monday, today) {
  const sum = (from) => items.reduce((total, { date, value }) => (date >= from && date <= today ? total + value : total), 0);
  return { week: sum(monday), month: sum(`${today.slice(0, 7)}-01`), year: sum(`${today.slice(0, 4)}-01-01`) };
}

// Testit ajetaan Nodessa, selaimessa funktio on suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { periodSums };
