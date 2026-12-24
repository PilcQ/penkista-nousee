'use strict';

/* Penkkisynttärit: yhteenveto sovelluksessa treenatuista vuosista. Laskenta, tekstit ja kuvan piirto. Kortin avaa card.js.
   Ladataan app.js:n ja year.js:n jälkeen ja ennen card.js:ää. Synttäriviikon ja merkin säännöt ovat badges.js:ssä.
   Mitään ei tallenneta eikä lähetetä, vaan kaikki lasketaan treeneistä. */

/** Luvut käytön aloituspäivästä `start` merkin päivään. Syöte vanhimmasta uusimpaan: { date, max: paras arvioitu maksimi, total: nostetut kilot, reps: toistot }.
    badge on saatu merkki: count kertoo vuodet. careDates ja cardioDates ovat huoltojen ja aerobisten päivät.
    Aloitusta vanhemmat, jälkikäteen lisätyt merkinnät eivät ole mukana. */
function birthdaySummary(sessions, start, badge, careDates = [], cardioDates = []) {
  const during = (date) => date >= start && date <= badge.date;
  const own = sessions.filter((s) => during(s.date));
  const sum = (key) => own.reduce((total, s) => total + s[key], 0);
  const top = (list) => Math.max(...list.map((s) => s.max));
  return {
    years: badge.count,
    days: new Set(own.map((s) => s.date)).size,
    total: sum('total'),
    reps: sum('reps'),
    gain: Math.round((top(own) - top(own.filter((s) => s.date === own[0].date))) * 10) / 10,   // ensimmäisen treenipäivän parhaaseen verrattuna
    care: careDates.filter(during).length,
    cardio: cardioDates.filter(during).length,
  };
}

/** Juhlaikkunan lause ja kuvan tekstit. tiles: [arvo, selite]. Huollot ja aerobiset jäävät pois, jos niitä ei ole. */
function birthdayTexts({ years, days, total, reps, gain, care, cardio }, name = '') {
  const number = (n) => n.toLocaleString('fi-FI', { maximumFractionDigits: 1 });
  const time = `${years} ${years === 1 ? 'vuosi' : 'vuotta'}`;
  const training = [number(days), days === 1 ? 'treeni' : 'treeniä'];
  const kilos = number(Math.round(total));
  const extras = [
    ...(care > 0 ? [[number(care), care === 1 ? 'välipäivän huolto' : 'välipäivän huoltoa']] : []),
    ...(cardio > 0 ? [[number(cardio), cardio === 1 ? 'aerobinen' : 'aerobista']] : []),
  ];
  const done = [time, ...[training, ...extras].map((item) => item.join('\u00a0'))].join(', ');
  return {
    badge: 'Penkkisynttärit',
    time: `${time} täynnä`,
    value: kilos,
    title: 'nostettu penkistä',
    comparison: total >= CAR_KG ? yearComparison(total) : '',
    tiles: [training, gain > 0 ? [`+${number(gain)} kg`, 'arvioitu maksimi'] : [number(reps), reps === 1 ? 'toisto' : 'toistoa'], ...extras],
    sentence: gain > 0 ? `${done}, ${kilos}\u00a0kg nostettu ja arvioitu maksimi +${number(gain)}\u00a0kg` : `${done} ja ${kilos}\u00a0kg nostettu`,
    name: name.trim(),
  };
}

if (typeof window !== 'undefined') {
  /** Viimeksi saatujen synttärien luvut, tai null, jos merkkiä ei ole. Kova väite ei ole mukana. */
  window.getBirthdaySummary = () => {
    const badge = getBadges().find((b) => b.kind === 'birthday');
    if (badge.date === null) return null;
    return birthdaySummary(sortedSessions().filter((s) => !isImpossible(s)).map((s) => ({
      date: s.date,
      max: sessionMax(s),
      total: totalWeight(s.sets),
      reps: s.sets.reduce((sum, { reps }) => sum + reps, 0),
    })), firstUseDay(), badge, careDays(), cardioDays());
  };

  /** Piirtää synttärikuvan. brush on card.js:n piirtovälineet. */
  window.drawBirthdayCard = ({ line, pill, tile, amount, link }, texts, style) => {
    const bold = { weight: style.weight };
    const [first, second] = [texts.tiles.slice(0, 2), texts.tiles.slice(2)];
    // Toinen ruuturivi tarvitsee tilaa, joten sen kanssa yläosa on tiiviimpi.
    const at = second.length === 0 ? { cake: 700, cakeSize: 220, time: 860, value: 1090, title: 1168, comparison: 1246, tiles: 1310, name: 1570, nameSize: 56 }
      : { cake: 616, cakeSize: 160, time: 752, value: 960, title: 1034, comparison: 1108, tiles: 1168, name: 1598, nameSize: 48 };
    const row = (items, y) => {
      const width = items.length === 1 ? 840 : 410;
      items.forEach((item, i) => tile(item, 120 + i * 430, y, width, 74));
    };
    pill(texts.badge, 345);
    line('🎂', at.cake, at.cakeSize);
    line(texts.time, at.time, 104, { ...bold, font: style.title });
    amount(texts.value, at.value, 200, 80);
    line(texts.title, at.title, 54, bold);
    if (texts.comparison) line(texts.comparison, at.comparison, 48, { ...bold, color: style.gain });
    row(first, at.tiles);
    row(second, at.tiles + 188);
    if (texts.name) line(texts.name, at.name, at.nameSize, bold);
    link(texts.name ? 1630 : 1580);
  };
}

if (typeof module !== 'undefined') {
  Object.assign(globalThis, { CAR_KG: 1500, yearComparison: require('./year.js').yearComparison });
  module.exports = { birthdaySummary, birthdayTexts };
}
