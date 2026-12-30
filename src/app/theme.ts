import type { Settings } from './data/db.ts';

type Theme = NonNullable<Settings['theme']>;
const KEY = 'theme';

/** Puts the theme on the page. Dark unless the user chose something else; 'auto' follows the device. */
export function showTheme(theme: Theme = 'dark'): void {
  document.documentElement.dataset.theme = theme;
  paintBar();
  // A copy next to the settings, only so the next start does not begin dark and then turn light.
  try { if (theme === 'dark') localStorage.removeItem(KEY); else localStorage.setItem(KEY, theme); } catch { /* It starts dark. */ }
}

/** The bar of the phone or the browser gets the colour of the page. */
function paintBar(): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).backgroundColor);
}

/** Before the settings are read. */
export function startTheme(): void {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* It starts dark. */ }
  if (saved === 'light' || saved === 'auto') document.documentElement.dataset.theme = saved;
  paintBar();
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', paintBar);
}
