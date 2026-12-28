'use strict';

/* Merkkien selitykset Hall of Famessa: mitä merkki tarkoittaa ja miten sen saa.
   Tietokoneella selitys aukeaa osoittimella tai klikkaamalla, puhelimessa napauttamalla ja näppäimistöllä Enterillä.
   Ladataan app.js:n jälkeen. Merkkien säännöt ovat badges.js:ssä: jos sääntö muuttuu, muuta myös teksti täällä.

   Ryhävalaan painon lähteet: https://www.nps.gov/chis/learn/nature/humpback-whale.htm (vähintään 35 lyhyttä tonnia eli noin 32 000 kg)
   ja https://en.wikipedia.org/wiki/Humpback_whale (enintään 40 000 kg)

   Päiviä koskevien tietojen lähteet:
   - Runebergin päivä: https://en.wikipedia.org/wiki/Runeberg_Day
   - saamelaisten kansallispäivä: https://yle.fi/a/20-152184
   - ystävänpäivä: https://yle.fi/a/20-150671
   - Kalevalan päivä ja Sampo: https://en.wikipedia.org/wiki/Kalevala_Day, https://en.wikipedia.org/wiki/Sampo
   - aprillipäivä: https://www.mtvuutiset.fi/artikkeli/nain-aprillipaivaa-vietetaan-maailmalla/4955046
   - toukokuun neljäs: https://www.starwars.com/news/the-history-of-may-the-4th
   - suklaapäivä: https://en.wikipedia.org/wiki/World_Chocolate_Day
   - kahvipäivä: https://www.ico.org/show_news.asp?id=490
   - korvapuustipäivä: https://en.wikipedia.org/wiki/Cinnamon_Roll_Day
   - epäonnistumisen päivä: https://yle.fi/a/74-20250674
   - sinkkujen päivä: https://www.mtvuutiset.fi/artikkeli/mika-ihmeen-singles-day-tasta-on-kyse/9253654
   - pääsiäinen: https://yle.fi/a/20-152321
   - vappu: https://uusikielemme.fi/finnish-culture/finnish-celebrations/vappu-1-5-may-day-finnish-vocabulary
   - juhannus: https://uusikielemme.fi/finnish-culture/juhannus-midsummer-eve-finnish-vocabulary
   - itsenäisyyspäivä: https://verkkouutiset.fi/a/miksi-itsenaisyyspaiva-on-6-joulukuuta
   - pyhäpäivät: https://www.norden.org/fi/info-norden/suomen-pyhapaivat */

const WEIGHT_HOW = (kg) => `Nosta ${kg}\u00a0kg tai tee sarja, josta arvioitu maksimi on vähintään ${kg}\u00a0kg. Maksimia ei siis tarvitse kokeilla.`;
const QUARTER_HOW = (kg) => `Nosta penkkitreeneissä yhteensä vähintään ${kg}\u00a0kg saman kvartaalin aikana. Merkin voi saada kerran kvartaalissa, ja kilot alkavat alusta 1.1., 1.4., 1.7. ja 1.10.`;
const FRIENDS_KEPT = 'Merkki säilyy, vaikka kaveri myöhemmin poistuisi.';
const JOINT = 'Paikalla ei ole väliä. Kirjaa treeni viimeistään seuraavana päivänä. Päivästä tulee yksi merkki suurimman porukan mukaan.';

// about: mistä merkki tai sen päivä kertoo (voi puuttua), how: miten merkin saa
const BADGE_INFO = {
  kg40: { how: WEIGHT_HOW(40) },
  kg60: { about: '20 kilon tanko ja 20 kilon levy kummallakin puolella.', how: WEIGHT_HOW(60) },
  kg80: { how: WEIGHT_HOW(80) },
  kg100: { about: 'Kolminumeroinen tulos on monen penkkaajan iso tavoite.', how: WEIGHT_HOW(100) },
  kg120: { how: WEIGHT_HOW(120) },
  kg140: { about: '20 kilon tanko ja kolme 20 kilon levyä kummallakin puolella.', how: WEIGHT_HOW(140) },
  body: { about: 'Nostat penkistä itsesi verran.', how: 'Arvioitu maksimi on vähintään oma painosi. Siihen tarvitaan paino profiilissa. Kaverit eivät näe tätä merkkiä.' },
  growth10: { how: 'Arvioitu maksimi kasvaa 10\u00a0% ensimmäisestä treenipäivästäsi. Seuraava 10\u00a0% lasketaan siitä tuloksesta, jolla merkki viimeksi tuli.' },
  growth25: { how: 'Arvioitu maksimi kasvaa 25\u00a0% ensimmäisestä treenipäivästäsi. Seuraava 25\u00a0% lasketaan siitä tuloksesta, jolla merkki viimeksi tuli.' },
  streak4: { how: 'Treenaa penkkiä vähintään kerran viikossa 4 viikkoa peräkkäin. Merkki tulee uudelleen aina, kun samaan putkeen kertyy 4 viikkoa lisää.' },
  streak12: { how: 'Treenaa penkkiä vähintään kerran viikossa 12 viikkoa peräkkäin. Merkki tulee uudelleen aina, kun samaan putkeen kertyy 12 viikkoa lisää.' },
  streak26: { how: 'Treenaa penkkiä vähintään kerran viikossa 26 viikkoa peräkkäin. Merkki tulee uudelleen aina, kun samaan putkeen kertyy 26 viikkoa lisää.' },
  car: { about: 'Henkilöauto painaa noin 1\u00a0500\u00a0kg.', how: QUARTER_HOW('1\u00a0500') },
  elephant: { about: 'Afrikannorsu painaa noin 5\u00a0000\u00a0kg.', how: QUARTER_HOW('5\u00a0000') },
  whale: { about: 'Aikuinen ryhävalas painaa noin 30\u00a0000\u00a0kg, suurimmat jopa 40\u00a0000\u00a0kg.', how: QUARTER_HOW('30\u00a0000') },
  truck: { about: 'Suomen teillä rekka saa painaa kuormineen enintään 76\u00a0000\u00a0kg.', how: 'Kaikkien treeniesi nostetut kilot ovat yhteensä vähintään 76\u00a0000\u00a0kg. Kilot eivät nollaudu, ja merkki tulee uudelleen aina, kun uusi 76\u00a0000\u00a0kg täyttyy.' },
  morning: { how: 'Aloita penkkitreeni ennen klo\u00a010 ja kirjaa se samana päivänä. Merkin voi saada kerran päivässä.' },
  grit: { about: 'Sisupussi on sisukas ihminen, joka ei anna periksi.', how: 'Kirjaa treenin kaikki sarjat. Koko treenistä arvioitu maksimi on vähintään 5\u00a0% suurempi kuin parhaasta sarjasta arvioitu, eli nostat kovaa vielä väsyneenä. Parhaan sarjan pitää olla vähintään 95\u00a0% aiemmasta parhaastasi. Merkin voi saada kerran kvartaalissa (alkaen 1.1., 1.4., 1.7. ja 1.10.), joten joka treenissä ei tarvitse väsyttää itseään.' },
  birthday: { about: 'Vuosi täynnä sovelluksen parissa. Merkin numero kertoo vuodet.', how: 'Tee penkkitreeni synttäripäivänä tai kuutena seuraavana päivänä. Vuosi lasketaan päivästä, jona kirjasit ensimmäisen treenisi.' },

  newyear: { about: 'Vuosi vaihtuu, ja uusi treenivuosi alkaa.', how: 'Tee penkkitreeni 30.12.–3.1.' },
  easter: { about: 'Pääsiäispäivä on yleensä kevätpäiväntasausta seuraavan täydenkuun jälkeinen sunnuntai, joten päivä vaihtuu joka vuosi. Muna on syntymän ja elämän vertauskuva.', how: 'Tee penkkitreeni pääsiäispäivänä tai enintään 2 päivää ennen sitä tai sen jälkeen.' },
  mayday: { about: 'Vappu on kevään, työväen ja opiskelijoiden juhla. Nimi tulee pyhästä Valburgista, keskiajalla eläneestä abbedissasta.', how: 'Tee penkkitreeni 29.4.–2.5.' },
  midsummer: { about: 'Keskikesän juhla, jota vietetään kesäkuun 20.–26. päivän lauantaina. Kristillisessä perinteessä juhannus on Johannes Kastajan syntymäjuhla.', how: 'Tee penkkitreeni juhannuspäivänä tai kahtena sitä edeltävänä päivänä.' },
  independence: { about: 'Eduskunta hyväksyi Suomen itsenäisyysjulistuksen 6.12.1917. Itsenäisyyspäivä on pyhäpäivä ja liputuspäivä.', how: 'Tee penkkitreeni 4.–8.12.' },
  christmas: { about: 'Joulupäivä on 25.12. ja tapaninpäivä 26.12. Kinkku sulaa penkin alla.', how: 'Tee penkkitreeni 23.–27.12.' },

  runeberg: { about: 'Kansallisrunoilija Johan Ludvig Runeberg syntyi 5.2.1804, ja päivä on liputuspäivä. Silloin syödään Runebergin torttuja, joiden päällä on vadelmahilloa ja sokerikuorrutetta.', how: 'Tee penkkitreeni 5.2.' },
  sami: { about: 'Ensimmäinen pohjoismainen saamelaiskokous alkoi Trondheimissa 6.2.1917. Päivä valittiin kansallispäiväksi Helsingin saamelaiskonferenssissa 1992.', how: 'Tee penkkitreeni 6.2.' },
  valentine: { about: 'Ystävänpäivä tuli Suomen kalenteriin 1980-luvun lopulla. Hyvä päivä pyytää kaveri varmistajaksi.', how: 'Tee penkkitreeni 14.2.' },
  kalevala: { about: 'Kalevalan päivä on myös suomalaisen kulttuurin päivä. Elias Lönnrot allekirjoitti Kalevalan ensimmäisen painoksen esipuheen 28.2.1835. Kalevalassa seppä Ilmarinen takoo Sammon, joka tuo omistajalleen vaurautta.', how: 'Tee penkkitreeni 28.2.' },
  april: { about: 'Aprillipäivänä huijataan kaveria, ja uhri lähetetään syömään silliä ja juomaan kuravettä. Tämä treeni on kuitenkin totta.', how: 'Tee penkkitreeni 1.4.' },
  force: { about: 'Star Wars -fanien juhlapäivä. Englanniksi toukokuun neljäs, ”May the Fourth”, kuulostaa samalta kuin toivotus ”May the Force be with you”, olkoon Voima kanssasi.', how: 'Tee penkkitreeni 4.5.' },
  chocolate: { about: 'Maailman suklaapäivää on vietetty 7.7. vuodesta 2009. Levyjä on kahdenlaisia: tangossa ja kaapissa.', how: 'Tee penkkitreeni 7.7.' },
  coffee: { about: 'Ensimmäistä virallista kansainvälistä kahvipäivää vietettiin 1.10.2015. Päivä juhlistaa kahvia ja sen viljelijöitä.', how: 'Tee penkkitreeni 1.10.' },
  cinnamon: { about: 'Korvapuustipäivä alkoi Ruotsissa vuonna 1999 Hembakningsrådetin eli kotileivonnan neuvoston aloitteesta. Sitä vietetään myös Suomessa.', how: 'Tee penkkitreeni 4.10.' },
  failure: { about: 'Epäonnistumisen päivää vietettiin ensi kerran 13.10.2010 Aalto-yliopiston opiskelijoiden aloitteesta. Se kannustaa puhumaan virheistä ilman häpeää. Ensi kerralla nousee!', how: 'Tee penkkitreeni 13.10. Kaikki sarjat kelpaavat, eikä yhdenkään tarvitse epäonnistua.' },
  singles: { about: 'Sinkkujen päivä eli Singles’ Day sai alkunsa kiinalaisten opiskelijoiden keskuudessa. Ykkönen kuvaa yksin olevaa ihmistä, ja päivämäärässä 11.11. ykkösiä on neljä.', how: 'Tee penkkitreeni 11.11.' },

  care1: { how: 'Tee välipäivän huolto kerran ja merkitse se tehdyksi.' },
  careweek: { how: 'Tee 2 välipäivän huoltoa samalla viikolla (ma–su). Merkin voi saada kerran viikossa.' },
  caremonth: { how: 'Tee 8 välipäivän huoltoa saman kalenterikuukauden aikana. Merkin voi saada kerran kuussa.' },
  move1: { how: 'Tee aerobinen kerran ja merkitse se tehdyksi välipäivän huollon ikkunassa. Laji on vapaa.' },
  moveweek: { how: 'Tee aerobinen 2 kertaa samalla viikolla (ma–su). Merkin voi saada kerran viikossa.' },
  movemonth: { how: 'Tee aerobinen 8 kertaa saman kalenterikuukauden aikana. Merkin voi saada kerran kuussa.' },

  friends1: { how: `Kirjaudu ja lisää ensimmäinen kaveri kutsulinkillä tai koodilla. ${FRIENDS_KEPT}` },
  friends5: { how: `Sinulla on 5 kaveria sovelluksessa. ${FRIENDS_KEPT}` },
  friends10: { how: `Sinulla on 10 kaveria sovelluksessa. ${FRIENDS_KEPT}` },
  confirmed: { about: 'Kaveri todistaa, että nosto on tehty.', how: 'Kaveri vahvistaa nostosi sovelluksessa.' },
  confirmer: { about: 'Olet todistanut kaverin noston.', how: 'Vahvista kaverin nosto sovelluksessa.' },
  challenge: { about: 'Kaverihaasteessa voittaa kuukauden suurin kehitys prosentteina, ei raskain nosto.', how: 'Arvioitu maksimisi kehittyy kuukaudessa eniten kaveriporukassa. Tasatuloksessa kaikki voittajat saavat merkin.' },
  pair: { how: `Sinä ja kaverisi teette penkkitreenin samana päivänä. ${JOINT}` },
  trio: { how: `Sinä ja 2 kaveriasi teette penkkitreenin samana päivänä. ${JOINT}` },
  quad: { how: `Sinä ja vähintään 3 kaveriasi teette penkkitreenin samana päivänä. ${JOINT}` },
};

/** Oma tilanne: montako kertaa merkki on saatu, ja kilomerkeissä, juhlapyhissä ja teemapäivissä seuraava mahdollisuus.
    badge on merkki tilanteineen (badges.js), today 'VVVV-KK-PP'. */
function badgeStatus({ id, kind, period, target, value, nextFrom, date, count }, today) {
  const day = (iso) => iso.split('-').map(Number).reverse().join('.');
  const lines = [];
  if (date === null) lines.push('Et ole vielä saanut tätä.');
  else if (count > 1 && kind !== 'birthday') lines.push(`Saatu ${count} kertaa, viimeksi ${day(date)}.`);
  else lines.push(`Saatu ${day(date)}.`);
  if (kind === 'total') {
    const kg = (n) => `${n.toLocaleString('fi-FI', { maximumFractionDigits: 1 })}\u00a0kg`;
    const left = Math.ceil((target - value) * 10 - 1e-6) / 10;
    const where = period === 'quarter' ? 'Tässä kvartaalissa koossa' : date === null ? 'Koossa' : 'Seuraavaan koossa';
    lines.push(nextFrom ? `Seuraava mahdollisuus: ${day(nextFrom)} alkaen.` : `${where} ${kg(target - left)}, puuttuu ${kg(left)}.`);
  }
  if (kind === 'grit' && date !== null) lines.push(nextFrom ? `Seuraava mahdollisuus: ${day(nextFrom)} alkaen.` : 'Voit saada sen nyt uudelleen.');
  if (kind === 'holiday' || kind === 'theme') {
    const now = holidayWindow(id, today);
    const [year, month, last] = now.to.split('-').map(Number);
    // Tämän kerran merkki on jo saatu: kerrotaan ensi vuoden päivä
    const next = date !== null && date >= now.from ? holidayWindow(id, isoDay(year, month, last + 1)) : now;
    lines.push(next.from <= today ? 'Mahdollisuus on juuri nyt.' : `Seuraava mahdollisuus: ${holidaySpan(next)}${next.to.slice(0, 4)}.`);
  }
  return lines.join(' ');
}

/** Selityksen sisältö. */
const badgeInfoHtml = (badge, today) => {
  const { about, how } = BADGE_INFO[badge.id];
  return `${about ? `<p>${about}</p>` : ''}
    <p><strong>Näin saat sen:</strong> ${how}</p>
    <p class="badge-tip-status">${badgeStatus(badge, today)}</p>`;
};

if (typeof document !== 'undefined') {
  const HOVER_OPEN = 150;    // ms: ohi kulkeva osoitin ei avaa selityksiä
  const HOVER_CLOSE = 200;   // ms: osoittimen ehtii siirtää selityksen päälle
  const EDGE = 8;            // px: väli merkkiin ja näytön reunoihin
  const root = document.querySelector('#badge-lists');
  const tip = document.createElement('div');
  tip.className = 'badge-tip';
  tip.id = 'badge-tip';
  let item = null;      // merkki, jonka selitys on auki
  let pinned = false;   // avattu painamalla: pysyy auki, vaikka osoitin siirtyy pois
  let timer = 0;

  const buttonOf = (li) => li.querySelector('button');

  function close() {
    clearTimeout(timer);
    if (item === null) return;
    const button = buttonOf(item);
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-controls');
    tip.remove();
    item = null;
    pinned = false;
  }

  /** Merkin alle tai yläpuolelle, jos alla ei ole tilaa. Pysyy merkkilistan leveydellä. */
  function place() {
    const list = item.parentElement.getBoundingClientRect();
    const box = item.getBoundingClientRect();
    const bottom = innerHeight - document.querySelector('.bottom-nav').offsetHeight - 24;   // alapalkin ja sen plus-painikkeen yläreuna
    const { width, height } = tip.getBoundingClientRect();
    const center = box.left + box.width / 2;
    const left = Math.min(Math.max(center - width / 2, list.left), list.right - width);
    const above = box.bottom + EDGE + height > bottom && box.top - EDGE - height >= 0;
    tip.classList.toggle('above', above);
    tip.style.left = `${left - box.left}px`;
    tip.style.setProperty('--arrow', `${center - left}px`);
    const over = above ? 0 : box.bottom + 2 * EDGE + height - bottom;
    if (pinned && over > 0) window.scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function open(li, pin) {
    clearTimeout(timer);
    if (li !== item) {
      close();
      const badge = window.getAllBadges().find((b) => b.id === li.dataset.badge);
      item = li;
      tip.innerHTML = badgeInfoHtml(badge, toIsoDate());
      // Listan vasempaan reunaan ennen mittausta: yli reunan menevä selitys leventäisi hetkeksi puhelimen näkymää, ja mitat menisivät väärin
      tip.style.left = `${li.parentElement.getBoundingClientRect().left - li.getBoundingClientRect().left}px`;
      li.append(tip);   // heti painikkeen jälkeen, jotta ruudunlukija löytää sen
      buttonOf(li).setAttribute('aria-expanded', 'true');
      buttonOf(li).setAttribute('aria-controls', tip.id);
    }
    pinned = pin;
    place();
  }

  root.addEventListener('click', (event) => {
    if (tip.contains(event.target)) { close(); return; }   // selityksen napautus sulkee sen, sillä alla voi olla toinen merkki
    const button = event.target.closest('button');
    if (!button) return;
    const li = button.closest('li');
    if (li === item && pinned) close();
    else open(li, true);
  });
  // Vain hiirellä: kosketus avaa napauttamalla
  root.addEventListener('pointerover', (event) => {
    const li = event.target.closest('li');
    if (event.pointerType !== 'mouse' || !li || pinned) return;
    clearTimeout(timer);
    if (li !== item) timer = setTimeout(() => open(li, false), HOVER_OPEN);
  });
  root.addEventListener('pointerout', (event) => {
    if (event.pointerType !== 'mouse' || pinned || event.target.closest('li')?.contains(event.relatedTarget)) return;
    clearTimeout(timer);
    timer = setTimeout(close, HOVER_CLOSE);
  });
  root.addEventListener('focusout', (event) => {
    if (item !== null && event.relatedTarget && !item.contains(event.relatedTarget)) close();
  });
  document.addEventListener('click', (event) => { if (item !== null && !item.contains(event.target)) close(); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  window.addEventListener('hashchange', close);
  window.addEventListener('resize', close);

  /** Merkkilistan päivitys (app.js) kutsuu tätä ennen kuin se vaihtaa sisällön. Palauttaa funktion, joka avaa selityksen uudelleen. */
  window.keepBadgeInfo = () => {
    const focused = root.contains(document.activeElement) ? document.activeElement.closest('li')?.dataset.badge : null;
    const shown = pinned ? item.dataset.badge : null;
    close();
    const find = (id) => root.querySelector(`[data-badge="${id}"]`);
    return () => {
      if (focused) buttonOf(find(focused)).focus({ preventScroll: true });
      if (shown) open(find(shown), true);
    };
  };
}

// Testit ajetaan Nodessa, selaimessa funktiot ovat suoraan käytössä.
if (typeof module !== 'undefined') {
  const badges = require('./badges.js');
  globalThis.holidayWindow = badges.holidayWindow;
  globalThis.holidaySpan = badges.holidaySpan;
  globalThis.isoDay = badges.isoDay;
  module.exports = { BADGE_INFO, badgeStatus, badgeInfoHtml };
}
