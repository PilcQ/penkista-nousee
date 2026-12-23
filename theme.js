'use strict';

/* Ulkoasun valinta. Ladataan <head>-osassa ennen tyylejä, jotta oletus ei välähdä.
   Värit ovat themes.css-tiedostossa, oletuksen arvot style.css:n alussa. Valinta koskee vain tätä laitetta. */

const DEFAULT_THEME = 'kirkas';
// Selaimen yläpalkin väri, sama kuin ulkoasun --canvas
const THEME_BARS = { kirkas: '#F4F6F8', neonyo: '#0B1016', raakarauta: '#181818' };

/** Tuntematon tai puuttuva valinta on oletus. */
const validTheme = (name) => (Object.hasOwn(THEME_BARS, String(name)) ? name : DEFAULT_THEME);

if (typeof window !== 'undefined') {
  const THEME_KEY = 'penkista-nousee:ulkoasu';
  const root = document.documentElement;

  const applyTheme = (name) => {
    if (name === DEFAULT_THEME) delete root.dataset.theme;
    else root.dataset.theme = name;
    document.querySelector('meta[name="theme-color"]').content = THEME_BARS[name];
    document.querySelectorAll('input[name="theme"]').forEach((radio) => { radio.checked = radio.value === name; });
  };
  const changeTheme = (name) => {
    applyTheme(name);
    window.dispatchEvent(new Event('themechange'));
  };
  const savedTheme = () => {
    try { return validTheme(localStorage.getItem(THEME_KEY)); } catch { return DEFAULT_THEME; }
  };

  applyTheme(savedTheme());

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(savedTheme());   // valintapainikkeet ovat nyt sivulla
    document.querySelectorAll('input[name="theme"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        try { localStorage.setItem(THEME_KEY, radio.value); } catch { /* tallennustila ei käytössä: valinta kestää sivun ajan */ }
        changeTheme(radio.value);
      });
    });
  });
  // Toisessa välilehdessä tehty valinta
  window.addEventListener('storage', (e) => { if (e.key === THEME_KEY || e.key === null) changeTheme(savedTheme()); });
}

if (typeof module !== 'undefined') module.exports = { validTheme, THEME_BARS };
