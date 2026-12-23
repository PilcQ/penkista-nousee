'use strict';

/* Treenifiilis ja muistiinpano: vaihtoehdot, tarkistus ja tekstirivit. Ei sivun käsittelyä.
   Treeniin tallennetaan fiiliksen id, joten emojin tai tekstin voi vaihtaa rikkomatta vanhoja treenejä. */

const FEELINGS = [
  { id: 'great', emoji: '🤩', label: 'Superhienoa' },
  { id: 'good', emoji: '😊', label: 'Hyvä fiilis' },
  { id: 'ok', emoji: '😐', label: 'Ihan ok' },
  { id: 'tired', emoji: '😴', label: 'Väsynyt' },
  { id: 'bad', emoji: '😖', label: 'Ei kulkenut' },
];
const NOTE_MAX = 100;   // merkkiä

const findFeeling = (id) => FEELINGS.find((f) => f.id === id) ?? null;
const cleanFeeling = (id) => findFeeling(id)?.id ?? null;

/** Yhden rivin muistiinpano. Merkit, joita tietokanta ei hyväksy, poistetaan. Katkaisu ei jätä puolikasta emojia loppuun. */
function cleanNote(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\0\p{Cs}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
}

/** Fiilis ja muistiinpano riveinä, joissa on enintään `width` merkkiä. Tyhjä lista, jos kumpaakaan ei ole. */
function feelingLines({ feeling, note }, width = 32) {
  const found = findFeeling(feeling);
  const text = [found && `${found.emoji} ${found.label}`, note].filter(Boolean).join(': ');
  const lines = [];
  let line = '';
  for (let word of text.split(' ')) {
    if (line && line.length + 1 + word.length > width) { lines.push(line); line = ''; }
    while (word.length > width) { lines.push(word.slice(0, width)); word = word.slice(width); }
    line = line ? `${line} ${word}` : word;
  }
  return line ? [...lines, line] : lines;
}

// Selaimessa nämä ovat app.js:n käytössä sellaisinaan, Nodessa testit lataavat ne tästä.
if (typeof module !== 'undefined') module.exports = { FEELINGS, NOTE_MAX, cleanFeeling, cleanNote, feelingLines };
