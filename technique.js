'use strict';

/* Näin penkkaat: tekniikan neljä vaihetta, tavallisimmat virheet ja turvallinen penkkaus yksin. Ladataan care.js:n jälkeen,
   koska piirrokset käyttävät sen apufunktioita (body, move, thing, head).

   Lähteet: https://us.humankinetics.com/blogs/excerpt/a-step-by-step-guide-for-a-proper-bench-press (ote, jalat, tangon reitti,
   kyynärpäät 45–60 astetta vartalosta), https://stronglifts.com/bench-press/ (silmät tangon alla, lapaluut, ranteet, peukalot)
   ja https://repfitness.com/blogs/training/how-to-fail-heavy-lifts (turvaraudat, epäonnistunut nosto, lukot).
   Tangon kallistaminen on lähteiden mukaan viimeinen keino, joten se on ohjeessakin viimeisenä. */

{
  const plate = (x, y, faded = false) => `<g${faded ? ' opacity=".35"' : ''}><circle class="tech-plate" cx="${x}" cy="${y}" r="13"/><circle class="tech-hub" cx="${x}" cy="${y}" r="3.5"/></g>`;
  const hand = (x, y) => `<circle class="tech-hand" cx="${x}" cy="${y}" r="7"/>`;
  const aim = (d) => `<path class="tech-aim" d="${d}"/>`;
  const next = (d) => `<path class="care-next" d="${d}"/>`;
  const thick = (d) => `<path class="care-thing tech-thick" d="${d}"/>`;
  const trunk = (d) => `<path class="care-body tech-trunk" d="${d}"/>`;
  const drawing = (parts) => `<svg class="care-drawing tech-drawing mt-2" viewBox="0 0 280 130" aria-hidden="true">${parts}</svg>`;

  const ground = '<path class="care-floor" d="M20 122H260"/>';
  const bench = thing('M66 88H172M80 88V121M158 88V121');
  const lifter = head(74, 72) + body('M94 76H158L198 72 194 117H208');
  const side = (parts) => drawing(ground + bench + lifter + parts);

  const STEPS = [
    ['Asetu penkille', 'Silmät tangon alla, jalat tukevasti lattiassa. Vedä lapaluut yhteen ja pidä pakarat penkissä.',
      side(thing('M52 121V38M52 46H64') + aim('M74 46V60') + move('M98 74 78 34') + plate(74, 30))],
    ['Ota tangosta kiinni', 'Hieman hartioita leveämmältä. Kierrä peukalot tangon ympäri.',
      drawing(thing('M112 118H168') + trunk('M114 98H166') + aim('M110 88V18M170 88V18') + move('M110 96 98 38M170 96 182 38')
        + thing('M30 32H250') + thick('M44 8V56M236 8V56') + hand(98, 32) + hand(182, 32) + head(140, 80))],
    ['Laske rinnan keskelle', 'Rauhallisesti. Kyynärpäät viistosti, eivät suoraan sivuille.',
      drawing(thing('M30 76H250') + thick('M44 52V100M236 52V100') + head(140, 20) + body('M112 46H168L160 122H120Z')
        + move('M112 48 86 76M168 48 194 76') + hand(86, 76) + hand(194, 76) + thing('M86 76H194'))],
    ['Työnnä ylös', 'Tanko nousee rinnalta takaisin hartioiden yläpuolelle.',
      side(move('M98 74V30') + plate(122, 58, true) + plate(98, 24) + next('M140 56Q138 32 120 25M128 22 119 25 125 32'))],
  ];
  const MISTAKES = ['Tanko pomppaa rinnasta', 'Pakarat nousevat penkistä', 'Ranteet taipuvat taakse', 'Peukalot jäävät tangon samalle puolelle kuin sormet'];

  $('#technique-steps').innerHTML = STEPS.map(([name, text, picture], i) => `
    <li><h3 class="font-bold">${i + 1}. ${name}</h3><p class="mt-1 text-sm">${text}</p>${picture}</li>`).join('');
  $('#technique-mistakes').innerHTML = MISTAKES.map((text) => `<li class="row">${text}</li>`).join('');
  $('#technique-pins').innerHTML = drawing(ground + bench + thing('M52 121V16M214 121V16') + move('M52 58H214')
    + head(78, 76) + body('M96 80H158L186 74 184 117H196') + plate(122, 43));
  $('#technique-tilt').innerHTML = drawing(`<g transform="rotate(14 140 66)">${thing('M40 62H240') + thick('M56 38V86')}</g>`
    + trunk('M114 92H166') + head(140, 76) + thing('M112 114H168') + move('M252 78V122') + next('M214 100 234 108M226 100 235 108 224 112'));

  const showPart = (part) => {
    document.querySelector(`input[name="technique"][value="${part}"]`).checked = true;
    $('#technique-form').hidden = part !== 'form';
    $('#technique-safety').hidden = part !== 'safety';
  };
  document.querySelectorAll('input[name="technique"]').forEach((radio) => radio.addEventListener('change', () => showPart(radio.value)));
  document.querySelectorAll('[data-technique]').forEach((button) => button.addEventListener('click', () => {
    showPart('form');
    $('#technique-dialog').showModal();
    $('#technique-dialog').focus();
    $('#technique-dialog').scrollTop = 0;
  }));
  $('#technique-close').addEventListener('click', () => $('#technique-dialog').close());
}
