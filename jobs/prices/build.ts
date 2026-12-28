import { PARTS, partOf } from '../../src/prices/files.ts';
import type { Closes, Latest, Part } from '../../src/prices/files.ts';

export type History = Map<string, Closes>;

const germanTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' });

/** Is this day's close final? Tradegate closes at 22:00 in Germany, and Sparcero publishes trades up to 20 minutes later. */
export const isClosed = (day: string, now: Date) => germanTime.format(now) >= `${day} 22:20`;

/** Turns all closes into the files to publish. */
export function buildFiles(history: History, updated: string): { latest: Latest; parts: Part[] } {
  const counts = new Map<string, number>();
  for (const closes of history.values()) for (const d of Object.keys(closes)) counts.set(d, (counts.get(d) ?? 0) + 1);
  // A day counts as a trading day only if many securities traded: a stray price must not shift the calendar.
  const most = Math.max(0, ...counts.values());
  const days = [...counts].filter(([, n]) => n >= most * 0.2).map(([d]) => d).sort();
  const newestFirst = [...days].reverse();
  const latest: Latest = { version: 1, updated, days: newestFirst.slice(0, 15), prices: {} };
  const parts: Part[] = Array.from({ length: PARTS }, () => ({ version: 1, days, closes: {} }));
  for (const [isin, closes] of [...history].sort(([a], [b]) => a.localeCompare(b))) {
    const from = days.findIndex((d) => closes[d] !== undefined);
    if (from < 0) continue;
    const to = days.findLastIndex((d) => closes[d] !== undefined);
    const c = days.slice(from, to + 1).map((d) => (closes[d] === undefined ? null : Number(closes[d])));
    const part = parts[partOf(isin)];
    if (part) part.closes[isin] = { from, c };
    const age = latest.days.indexOf(days[to] ?? '');
    const last = c.at(-1);
    if (age >= 0 && last) latest.prices[isin] = [last, age];
  }
  return { latest, parts };
}

/** Reasons not to publish. Empty means the files are good. The old files then simply stay online. */
export function problems(next: Latest, previous: Latest | null, today: string): string[] {
  const found: string[] = [];
  const fresh = (l: Latest) => Object.values(l.prices).filter(([, age]) => age === 0).length;
  const count = Object.keys(next.prices).length;
  if (count < 5000) found.push(`only ${count} securities, expected at least 5000`);
  const newest = next.days[0] ?? '';
  if (newest > today) found.push(`newest day ${newest} is in the future`);
  if ((Date.parse(today) - Date.parse(newest)) / 86_400_000 > 7) found.push(`newest day ${newest} is more than a week old`);
  if (previous) {
    const before = Object.keys(previous.prices).length;
    if (count < before * 0.9) found.push(`${count} securities, but ${before} last time`);
    if (fresh(next) < fresh(previous) * 0.5) found.push(`${fresh(next)} securities traded on the newest day, but ${fresh(previous)} last time`);
    if (newest < (previous.days[0] ?? '')) found.push(`newest day ${newest} is older than what is online`);
    // Many prices far from yesterday's point to a wrong currency or unit.
    const both = Object.entries(next.prices).filter(([isin]) => previous.prices[isin]);
    const jumped = both.filter(([isin, [p]]) => { const old = previous.prices[isin]?.[0] ?? p; return p > old * 2 || p < old / 2; });
    if (both.length > 0 && jumped.length > both.length * 0.02) found.push(`${jumped.length} prices doubled or halved`);
  }
  return found;
}
