import { PARTS, partOf } from '../../src/prices/files.ts';
import type { Closes, Latest, Now, Part } from '../../src/prices/files.ts';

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

/** The newest trade of every security: price, and time in seconds since 1970. */
export type LastTrades = Map<string, { p: number; t: number }>;

/** Prices of a day that is not over yet. Only trades of today count: older ones are in the closes. */
export function buildNow(trades: LastTrades, at: Date): Now {
  const day = germanTime.format(at).slice(0, 10);
  const now: Now = { version: 1, updated: at.toISOString(), day, prices: {} };
  if (isClosed(day, at)) return now;
  for (const [isin, { p, t }] of [...trades].sort(([a], [b]) => a.localeCompare(b))) {
    const [date, time = ''] = germanTime.format(new Date(t * 1000)).split(' ');
    const [hours = 0, minutes = 0] = time.split(':').map(Number);
    if (date === day && p > 0) now.prices[isin] = [p, hours * 60 + minutes];
  }
  return now;
}

/** True when too many prices are far from the last close: probably a wrong unit. */
export function nowLooksWrong(now: Now, latest: Latest): boolean {
  const both = Object.entries(now.prices).flatMap(([isin, [p]]) => { const close = latest.prices[isin]?.[0]; return close ? [p / close] : []; });
  return both.filter((x) => x > 2 || x < 0.5).length > Math.max(5, both.length * 0.02);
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
