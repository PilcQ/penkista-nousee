'use strict';

/* Penkkisynttärit: yhteenveto sovelluksessa treenatuista vuosista. Laskenta, tekstit ja kuvan piirto. Kortin avaa card.js.
   Ladataan app.js:n ja year.js:n jälkeen ja ennen card.js:ää. Synttäriviikon ja merkin säännöt ovat badges.js:ssä.
   Mitään ei tallenneta eikä lähetetä, vaan kaikki lasketaan treeneistä. */

/** Luvut käytön aloituspäivästä `start` merkin päivään. Syöte vanhimmasta uusimpaan: { date, max: paras arvioitu maksimi, total: nostetut kilot, reps: toistot }.
    badge on saatu merkki: count kertoo vuodet. Aloitusta vanhemmat, jälkikäteen lisätyt treenit eivät ole mukana. */
function birthdaySummary(sessions, start, badge) {
  const own = sessions.filter((s) => s.date >= start && s.date <= badge.date);
  const sum = (key) => own.reduce((total, s) => total + s[key], 0);
  const top = (list) => Math.max(...list.map((s) => s.max));
  return {
    years: badge.count,
    days: new Set(own.map((s) => s.date)).size,
    total: sum('total'),
    reps: sum('reps'),
    gain: Math.round((top(own) - top(own.filter((s) => s.date === own[0].date))) * 10) / 10,   // ensimmäisen treenipäivän parhaaseen verrattuna
  };
}

/** Juhlaikkunan lause ja kuvan tekstit. tiles: [arvo, selite]. */
function birthdayTexts({ years, days, total, reps, gain }, name = '') {
  const number = (n) => n.toLocaleString('fi-FI', { maximumFractionDigits: 1 });
  const time = `${years} ${years === 1 ? 'vuosi' : 'vuotta'}`;
  const training = [number(days), days === 1 ? 'treeni' : 'treeniä'];
  const kilos = number(Math.round(total));
  const done = `${time}, ${training.join(' ')}`;
  return {
    badge: 'Penkkisynttärit',
    time: `${time} täynnä`,
    value: kilos,
    title: 'nostettu penkistä',
    comparison: total >= CAR_KG ? yearComparison(total) : '',
    tiles: [training, gain > 0 ? [`+${number(gain)} kg`, 'arvioitu maksimi'] : [number(reps), reps === 1 ? 'toisto' : 'toistoa']],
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
    })), firstUseDay(), badge);
  };

  /** Piirtää synttärikuvan. brush on card.js:n piirtovälineet. */
  window.drawBirthdayCard = ({ line, pill, tile, amount, link }, texts, style) => {
    const bold = { weight: style.weight };
    pill(texts.badge, 345);
    line('🎂', 700, 220);
    line(texts.time, 860, 104, { ...bold, font: style.title });
    amount(texts.value, 1090, 200, 80);
    line(texts.title, 1168, 54, bold);
    if (texts.comparison) line(texts.comparison, 1246, 48, { ...bold, color: style.gain });
    texts.tiles.forEach((item, i) => tile(item, 120 + i * 430, 1310, 410, 74));
    if (texts.name) line(texts.name, 1570, 56, bold);
    link(texts.name ? 1630 : 1580);
  };
}

if (typeof module !== 'undefined') {
  Object.assign(globalThis, { CAR_KG: 1500, yearComparison: require('./year.js').yearComparison });
  module.exports = { birthdaySummary, birthdayTexts };
}
