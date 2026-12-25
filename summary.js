'use strict';

/* Jaettava yhteenveto: nostetut kilot, tulokset, treenit ja merkit yhdessä kuvassa. Laskenta, tekstit ja kuvan piirto.
   Kortin avaa card.js. Ladataan app.js:n ja year.js:n jälkeen ja ennen card.js:ää. Mitään ei tallenneta eikä lähetetä. */

const SUMMARY_BADGES = 16;   // kaksi riviä merkkejä; jos niitä on enemmän, viimeisellä paikalla on loppujen määrä

/** Kuvaan mahtuvat merkit uusimmasta alkaen ja niiden määrä, jotka eivät mahtuneet. */
function summaryBadges(earned) {
  if (earned.length <= SUMMARY_BADGES) return { shown: earned, more: 0 };
  return { shown: earned.slice(0, SUMMARY_BADGES - 1), more: earned.length - SUMMARY_BADGES + 1 };
}

/** Kuvan tekstit. results ja counts: [arvo, selite]. Nollia ei näytetä. badges on ansaitut merkit, uusin ensin. */
function summaryTexts({ total, lift, max, workouts, streak, care, cardio, badges }, name = '') {
  const number = (n, digits = 0) => n.toLocaleString('fi-FI', { minimumFractionDigits: digits, maximumFractionDigits: 1 });
  const counts = [
    [number(workouts), workouts === 1 ? 'treeni' : 'treeniä'],
    ...(streak > 1 ? [[`${number(streak)} vk`, 'putki']] : []),
    ...(care > 0 ? [[number(care), care === 1 ? 'huolto' : 'huoltoa']] : []),
    ...(cardio > 0 ? [[number(cardio), cardio === 1 ? 'aerobinen' : 'aerobista']] : []),
  ];
  return {
    badge: 'Näin penkki nousee 💪',
    value: number(Math.round(total)),
    title: 'nostettu penkistä',
    comparison: total >= CAR_KG ? yearComparison(total) : '',
    results: [[`${number(lift)} kg`, 'raskain nosto'], [`${number(max, 1)} kg`, 'arvioitu maksimi']],
    counts,
    badgeTitle: badges.length === 0 ? '' : `${badges.length} ${badges.length === 1 ? 'merkki' : 'merkkiä'}`,
    emojis: summaryBadges(badges).shown.map((b) => b.emoji),
    name: name.trim(),
  };
}

if (typeof window !== 'undefined') {
  /** Kuvan luvut tai null, jos muille näytettäviä treenejä ei ole. Kova väite ja tulevat päivät jäävät pois. */
  window.getShareSummary = () => {
    const sessions = sortedSessions().filter((s) => s.date <= toIsoDate() && !isImpossible(s));
    if (sessions.length === 0) return null;
    const best = (metric) => Math.max(...sessions.map(metric));
    return {
      total: liftedTotal(),
      lift: best(sessionWeight),
      max: best(sessionMax),
      workouts: sessions.length,
      streak: weekStreak(sessions.map((s) => weekIndex(s.date)), weekIndex(toIsoDate())).longest,
      care: careDays().length,
      cardio: cardioDays().length,
      // Oman painon merkistä voisi päätellä painon, joten sitä ei jaeta. Yksinkertaisessa näkymässä merkkejä ei vielä ole.
      badges: window.isSimpleView?.() ? [] : latestBadges(window.getAllBadges(), Infinity).filter((b) => b.id !== 'body'),
    };
  };

  /** Piirtää yhteenvedon. brush on card.js:n piirtovälineet. */
  window.drawSummaryCard = ({ ctx, fill, box, line, pill, tile, panel, amount, barbell, link }, summary, texts, style) => {
    const left = 120;
    const width = 840;
    const bold = { weight: style.weight };
    const row = (items, y, size) => {
      const w = (width - (items.length - 1) * 20) / items.length;
      items.forEach((item, i) => tile(item, left + i * (w + 20), y, w, size));
    };

    pill(texts.badge, 345);
    amount(texts.value, 645, 220, 88);
    line(texts.title, 720, 54, bold);
    if (texts.comparison) line(texts.comparison, 792, 46, { ...bold, color: style.gain });
    row(texts.results, 836, 74);
    row(texts.counts, 1024, 66);

    if (summary.badges.length === 0) {
      barbell(summary.lift, 1390);
    } else {
      const { shown, more } = summaryBadges(summary.badges);
      const size = 88;
      const step = 106;
      const perRow = 8;
      const count = shown.length + (more > 0 ? 1 : 0);
      line(texts.badgeTitle, 1262, 46, bold);
      for (let i = 0; i < count; i += 1) {
        const inRow = Math.min(perRow, count - Math.floor(i / perRow) * perRow);
        const x = CARD_SIZE.width / 2 + (i % perRow - (inRow - 1) / 2) * step;
        const y = (count > perRow ? 1334 : 1390) + Math.floor(i / perRow) * step;
        ctx.fillStyle = panel;
        ctx.strokeStyle = fill(style.badge, x - size / 2, x + size / 2);
        ctx.lineWidth = 5;
        box(x - size / 2, y - size / 2, size, size, Math.min(style.radius, size / 2));
        ctx.stroke();
        if (i === shown.length) { line(`+${more}`, y + 13, 36, { ...bold, x, max: size - 16 }); continue; }
        line(shown[i].emoji, y + 17, 48, { x });
        if (shown[i].count > 1) {
          const w = shown[i].count > 9 ? 52 : 40;
          ctx.fillStyle = fill(style.badge, x, x + size);
          box(x + 50 - w, y - 54, w, 40, Math.min(style.radius, 20));
          line(String(shown[i].count), y - 24, 29, { ...bold, x: x + 50 - w / 2, color: style.onBadge });
        }
      }
    }

    if (texts.name) line(texts.name, 1566, 48, bold);
    link(1600);
  };
}

if (typeof module !== 'undefined') {
  Object.assign(globalThis, { CAR_KG: 1500, yearComparison: require('./year.js').yearComparison });
  module.exports = { summaryBadges, summaryTexts };
}
