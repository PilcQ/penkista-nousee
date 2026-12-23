'use strict';

/* Viikkoputki ja merkit. Pelkkää laskentaa, ei sivun käsittelyä.

   Merkkejä ei tallenneta mihinkään, vaan ne lasketaan aina treeneistä. Siksi ne ovat samat kaikilla laitteilla,
   ja jos treenin poistaa, myös sen tuoma merkki poistuu.

   Putki lasketaan kalenteriviikoista (ma–su), jotta lepopäivät eivät katkaise sitä. Merkeissä palkitaan
   säännöllisyydestä ja kehityksestä, ja painorajat saa myös teoreettisella maksimilla, jottei maksimia
   tarvitse kokeilla merkin takia.

   Syöte on lista treeneistä vanhimmasta uusimpaan:
     { date: 'VVVV-KK-PP', week: viikon järjestysnumero, max: paras 1RM, total: nostetut kilot, bodyWeight: oma paino tai null } */

const BADGES = [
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
  // Suuntaa antavat painot: henkilöauto 1 500 kg, afrikannorsu 5 000 kg. 76 000 kg on Suomen teiden suurin sallittu yhdistelmäpaino.
  { id: 'car', kind: 'total', target: 1500, emoji: '🚗', name: 'Auton verran' },
  { id: 'elephant', kind: 'total', target: 5000, emoji: '🐘', name: 'Norsun verran' },
  { id: 'truck', kind: 'total', target: 76000, emoji: '🚛', name: 'Rekan verran' },
];

const SPOTTER_SHARE = 0.9;   // raskas nosto: vähintään 90 % omasta maksimista, noin 3 toiston paino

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

/** Kaikki merkit: { ...merkki, value: tilanne nyt tai null, date: ansaittu päivä tai null }. */
function badgeProgress(sessions) {
  const now = { weight: 0, body: null, growth: 0, streak: 0, total: 0 };
  const dates = {};
  let first = null;   // ensimmäisen treenipäivän paras: siihen kehitystä verrataan
  let run = 0;
  let week = null;
  for (const session of sessions) {
    if (first === null || (session.date === first.date && session.max > first.max)) first = session;
    if (session.week !== week) {
      run = week !== null && session.week === week + 1 ? run + 1 : 1;
      week = session.week;
    }
    now.weight = Math.max(now.weight, session.max);
    now.growth = Math.max(0, (now.weight / first.max - 1) * 100);
    now.streak = Math.max(now.streak, run);
    now.total += session.total;
    if (session.bodyWeight !== null) now.body = Math.max(now.body ?? 0, session.max / session.bodyWeight);
    for (const { id, kind, target } of BADGES) {
      if (!(id in dates) && now[kind] !== null && now[kind] >= target - 1e-9) dates[id] = session.date;
    }
  }
  return BADGES.map((badge) => ({ ...badge, value: now[badge.kind], date: dates[badge.id] ?? null }));
}

/** Merkit, jotka ovat uusia edelliseen tilanteeseen verrattuna. */
function newBadges(before, after) {
  const had = new Set(before.filter((b) => b.date !== null).map((b) => b.id));
  return after.filter((b) => b.date !== null && !had.has(b.id));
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

/** Onko paino niin lähellä omaa maksimia, että varmistaja on tarpeen. */
const needsSpotter = (weight, max) => max !== null && weight >= SPOTTER_SHARE * max - 1e-9;

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') module.exports = { BADGES, weekStreak, badgeProgress, newBadges, badgeGroups, needsSpotter };
