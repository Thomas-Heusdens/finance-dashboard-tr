// The address of a page ends up in the browser history, which can be synchronised, and add-ons can read it.
// So it holds a number that means nothing outside this device, not the ISIN.

const KEY = 'pages';
let known: string[] | null = null;
let forgotten = false;
function list(): string[] {
  if (known) return known;
  try { const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); known = Array.isArray(saved) ? saved.filter((x) => typeof x === 'string') : []; } catch { known = []; }
  return known;
}
const reload = () => { known = null; return list(); };

export function pageOf(screen: 'holding' | 'watch', isin: string): string {
  let at = list().indexOf(isin);
  if (at < 0) {
    // Another tab may have added some.
    const all = reload();
    at = all.indexOf(isin);
    if (at < 0) { at = all.push(isin) - 1; try { if (!forgotten) localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* Works until the page closes. */ } }
  }
  return `#/${screen}/${at + 1}`;
}
export function isinOf(id: string): string | null {
  if (!/^\d{1,6}$/.test(id)) return null;
  const at = Number(id) - 1;
  return list()[at] ?? reload()[at] ?? null;
}
/** Also stops saving: the page can still be drawn once more before it opens again. */
export const forgetPages = () => { forgotten = true; known = null; try { localStorage.removeItem(KEY); } catch { /* Nothing was saved. */ } };
