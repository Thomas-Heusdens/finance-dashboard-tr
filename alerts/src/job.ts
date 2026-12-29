import { z } from 'zod';
import { alertMessage, writer } from './message.ts';
import type { Message } from './message.ts';
import { check, daysBetween, emptyState } from './rules.ts';
import type { Closes, State } from './rules.ts';
import type { Language } from './texts.ts';
import { watchlistSchema } from './watchlist.ts';
import type { Watchlist } from './watchlist.ts';

// The price files of the dashboard. Each one holds many securities, so reading them does not show which ones you follow.
const PARTS = 64;
function partOf(isin: string): number {
  let hash = 0;
  for (const c of isin) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return hash % PARTS;
}
const price = z.number().positive();
const latestSchema = z.object({ version: z.literal(1), days: z.array(z.string()).min(1) });
const partSchema = z.object({
  version: z.literal(1), days: z.array(z.string()), closes: z.record(z.string(), z.object({ from: z.number().int().min(0), c: z.array(price.nullable()) })),
});
const stateSchema = z.object({ version: z.literal(1), sent: z.record(z.string(), z.string()), failed: z.array(z.string()), failureSent: z.boolean() });

/** Easter and Christmas close the exchange for up to four days in a row, and the check runs a day later. */
const MAX_AGE = 5;
/** Failing days in a row before a message. */
export const FAILURES = 3;

export interface Job {
  watchlist: string;
  /** Null on the first run. */
  state: string | null;
  today: string;
  /** Only send a test message. */
  test: boolean;
  /** Confirm that a new watchlist arrived. */
  confirm: boolean;
  getJson: (file: string) => Promise<unknown>;
  send: (message: Message) => Promise<void>;
  log: (line: string) => void;
}

/** One run. Returns what to remember, and whether something went wrong. */
export async function runJob({ watchlist, state: oldState, today, test, confirm, getJson, send, log }: Job): Promise<{ state: State; ok: boolean }> {
  /** A message that can't be sent must not lose what was already remembered. */
  const trySend = async (message: Message): Promise<boolean> => {
    try { await send(message); return true; } catch (e) { log(`Message not sent: ${e instanceof Error ? e.message : 'unknown problem'}`); return false; }
  };
  // A damaged memory only means that an alert can come twice.
  const state: State = readState(oldState) ?? emptyState();
  const list = readWatchlist(watchlist);
  const language: Language = list?.language ?? 'en';
  const { t, date } = writer(language);
  if (!list) {
    log('watchlist.json can’t be read.');
    if (confirm || test || !state.failureSent) state.failureSent = await trySend({ title: t('wrongTitle'), message: t('wrong'), tags: ['warning'] });
    return { state, ok: false };
  }
  if (test) {
    const ok = await trySend({ title: t('testTitle'), message: t('test', { count: list.items.length }), tags: ['white_check_mark'] });
    if (ok) log('Test message sent.');
    return { state, ok };
  }

  let problem: string | null = null;
  let prices: ((isin: string) => Closes | null) | null = null;
  if (list.items.length > 0) {
    try {
      const newest = latestSchema.parse(await getJson('latest.json')).days[0] ?? '';
      if (daysBetween(newest, today) > MAX_AGE) problem = t('pricesOld', { date: date(newest) });
      else prices = await readPrices(list, getJson);
    } catch (e) { log(`Prices: ${e instanceof Error ? e.message : 'unknown problem'}`); problem = t('pricesFailed'); }
  }

  const { alerts, keep } = check(list.items, prices, today, state.sent);
  state.sent = keep;
  let unsent = 0;
  for (const alert of alerts) {
    // Only what was really sent is remembered: the rest is tried again tomorrow.
    if (await trySend(alertMessage(alert, language, today))) for (const k of alert.keys) state.sent[k] = today;
    else unsent += 1;
  }
  log(`${list.items.length} securities, ${alerts.length - unsent} messages sent${unsent > 0 ? `, ${unsent} failed` : ''}${problem ? `. Problem: ${problem}` : '.'}`);
  if (confirm) await trySend({ title: t('receivedTitle'), message: t('received', { count: list.items.length, rules: list.items.reduce((n, i) => n + i.rules.length, 0) }), tags: ['white_check_mark'] });

  if (problem === null && unsent === 0) return { state: { ...state, failed: [], failureSent: false }, ok: true };
  if (!state.failed.includes(today)) state.failed.push(today);
  if (problem !== null && state.failed.length >= FAILURES && !state.failureSent) {
    state.failureSent = await trySend({ title: t('failTitle'), message: t('fail', { count: state.failed.length, problem }), tags: ['warning'] });
  }
  return { state, ok: false };
}

function readState(text: string | null): State | null {
  try { return text === null ? null : stateSchema.parse(JSON.parse(text)); } catch { return null; }
}
function readWatchlist(text: string): Watchlist | null {
  try { return watchlistSchema.parse(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { return null; }
}

async function readPrices(list: Watchlist, getJson: Job['getJson']): Promise<(isin: string) => Closes | null> {
  const parts = new Map(await Promise.all([...new Set(list.items.map((i) => partOf(i.isin)))].map(async (n) => [n, partSchema.parse(await getJson(`${n}.json`))] as const)));
  return (isin) => {
    const part = parts.get(partOf(isin));
    const entry = part?.closes[isin];
    if (!part || !entry) return null;
    const closes: Closes = {};
    entry.c.forEach((c, i) => { const day = part.days[entry.from + i]; if (c !== null && day) closes[day] = String(c); });
    return closes;
  };
}
