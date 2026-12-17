// The color theme, the same on every page: it follows the system until the reader picks one.
import { $, $$ } from './dom.js';

/** Plain text: the script in each page's head reads it before the first paint. */
const KEY = 'moteflux:theme';

export const isDark = () => document.documentElement.dataset.theme === 'dark';

/** The compositions draw their lines in ink: on the dark theme they switch to a light-ink version. */
export function syncThemeArt() {
  for (const image of $$('img[data-dark-src]')) {
    image.dataset.lightSrc ??= image.getAttribute('src');
    image.setAttribute('src', isDark() ? image.dataset.darkSrc : image.dataset.lightSrc);
  }
}

/** Wires the theme button. `onSwitch` runs once the page has its new colors. */
export function listenTheme(onSwitch) {
  const button = $('#theme');
  const label = () => button.setAttribute('aria-label', `Switch to the ${isDark() ? 'light' : 'dark'} theme`);
  const change = dark => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    label();
    syncThemeArt();
    onSwitch();
  };
  label();
  button.hidden = false;
  button.addEventListener('click', () => {
    change(!isDark());
    try { localStorage.setItem(KEY, document.documentElement.dataset.theme); } catch {}
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ({ matches }) => {
    let saved;
    try { saved = localStorage.getItem(KEY); } catch {}
    if (!saved && matches !== isDark()) change(matches);
  });
}
