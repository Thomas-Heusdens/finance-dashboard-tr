import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runJob } from '../alerts/src/job.ts';
import type { Message } from '../alerts/src/message.ts';
import { newsLink } from '../alerts/src/message.ts';
import { check, checkPrice, emptyState, highest, lastClose } from '../alerts/src/rules.ts';
import type { Closes, State } from '../alerts/src/rules.ts';
import { TEXTS } from '../alerts/src/texts.ts';
import type { Item, Rule } from '../alerts/src/watchlist.ts';
import { watchlistSchema } from '../alerts/src/watchlist.ts';
import { PARTS, partOf } from '../src/prices/files.ts';

const ISIN = 'US0378331005';
const item = (rules: Rule[], extra: Partial<Item> = {}): Item => ({ isin: ISIN, name: 'Invented Inc', rules, ...extra });
const types = (r: ReturnType<typeof check>) => r.alerts.flatMap((a) => a.findings.map((f) => (f.type === 'price' ? f.rule.kind : f.type)));

/** Runs the check day after day, remembering what was sent, and says on which days a message came. */
function over(rule: Rule, days: [string, string | null][], before: Closes = {}) {
  let sent: State['sent'] = {};
  const closes = { ...before };
  return days.flatMap(([day, price]) => {
    if (price) closes[day] = price;
    const r = check([item([rule])], () => ({ ...closes }), day, sent);
    sent = { ...r.keep, ...Object.fromEntries(r.alerts.flatMap((a) => a.keys.map((k) => [k, day]))) };
    return r.alerts.length > 0 ? [day] : [];
  });
}

describe('price rules', () => {
  it('big drop: exactly at 15% below the highest close counts', () => {
    const rule: Rule = { kind: 'high', percent: '15' };
    const at = (p: string) => checkPrice(rule, { '2026-12-01': '200', '2026-12-28': p }, lastClose({ '2026-12-28': p }, '2026-12-29')!);
    expect([at('170').met, at('170.01').met, at('170').trigger.toFixed()]).toEqual([true, false, '170']);
  });
  it('looks at the last 90 days only', () => {
    const closes = { '2026-09-28': '500', '2026-09-29': '300', '2026-09-30': '250', '2026-12-28': '100' };
    expect(highest(closes, '2026-12-28')).toMatchObject({ day: '2026-09-30' }); // 90 days before is 29 September: that day is out
  });
  it('percentage since it was added', () => {
    expect(over({ kind: 'since-added', percent: '10', from: '50', since: '2026-12-01' }, [['2026-12-02', '46'], ['2026-12-03', '45'], ['2026-12-04', '44']])).toEqual(['2026-12-03']);
  });
  it('target price, falling and rising', () => {
    const days: [string, string][] = [['2026-12-01', '100'], ['2026-12-02', '90'], ['2026-12-03', '110']];
    expect(over({ kind: 'target', direction: 'down', price: '90' }, days)).toEqual(['2026-12-02']);
    expect(over({ kind: 'target', direction: 'up', price: '110' }, days)).toEqual(['2026-12-03']);
  });
  it('comes once, and again only after a recovery and a new fall', () => {
    expect(over({ kind: 'below', price: '100' }, [
      ['2026-12-01', '99'], ['2026-12-02', '98'], ['2026-12-03', '101'], // just above: not recovered yet
      ['2026-12-04', '99'], ['2026-12-07', '102'], ['2026-12-08', '99.5'], ['2026-12-09', '90'],
    ])).toEqual(['2026-12-01', '2026-12-08']);
  });
  it('does not repeat itself in a weekend without new prices', () => {
    expect(over({ kind: 'below', price: '100' }, [['2026-12-04', '99'], ['2026-12-05', null], ['2026-12-06', null]])).toEqual(['2026-12-04']);
  });
  it('says so once when there is no recent price', () => {
    expect(over({ kind: 'below', price: '100' }, [['2026-12-15', null], ['2026-12-16', null]], { '2026-12-01': '50' })).toEqual(['2026-12-15']);
    expect(types(check([item([{ kind: 'below', price: '1' }])], () => null, '2026-12-15', {}))).toEqual(['no-price']);
  });
  it('a changed target price is a new rule', () => {
    const at = (price: string, sent: State['sent']) => check([item([{ kind: 'target', direction: 'down', price }])], () => ({ '2026-12-28': '80' }), '2026-12-28', sent);
    const first = Object.fromEntries(at('90', {}).alerts.flatMap((a) => a.keys.map((k) => [k, 'x'])));
    expect([at('90', first).alerts.length, at('85', first).alerts.length]).toEqual([0, 1]);
  });
  it('is exact where ordinary numbers are not', () => {
    // 0.1 + 0.2 territory: 10% below 1.1 is exactly 0.99.
    const closes = { '2026-12-28': '0.99' };
    expect(checkPrice({ kind: 'since-added', percent: '10', from: '1.1', since: '2026-12-01' }, closes, lastClose(closes, '2026-12-28')!).met).toBe(true);
  });
});

describe('dates', () => {
  const days = (from: number, to: number): [string, null][] => Array.from({ length: to - from + 1 }, (_, i) => [`2027-01-${String(from + i).padStart(2, '0')}`, null]);
  it('results: 3 days before and on the day', () => expect(over({ kind: 'results', date: '2027-01-20' }, days(10, 25))).toEqual(['2027-01-17', '2027-01-20']));
  it('added late: no early message any more', () => expect(over({ kind: 'results', date: '2027-01-20' }, days(20, 22))).toEqual(['2027-01-20']));
  it('a missed morning is made up for', () => expect(over({ kind: 'reminder', date: '2027-01-20', text: 'x' }, days(21, 24))).toEqual(['2027-01-21']));
  it('still works without prices', () => expect(types(check([item([{ kind: 'reminder', date: '2027-01-20', text: 'x' }, { kind: 'below', price: '5' }])], null, '2027-01-20', {}))).toEqual(['reminder']));
  it('keeps the memory of prices when prices can’t be read', () => {
    const sent = { [`${ISIN}:below`]: '2026-12-01' };
    expect(check([item([{ kind: 'below', price: '5' }])], null, '2026-12-03', sent)).toEqual({ alerts: [], keep: sent });
  });
});

describe('the daily run', () => {
  const list = (items: Item[], language = 'en') => JSON.stringify({ version: 1, made: '2026-12-01', language, items });
  const files = (days: string[], c: (number | null)[]) => async (file: string) =>
    (file === 'latest.json' ? { version: 1, days: [...days].reverse(), updated: 'x', prices: {} } : { version: 1, days, closes: file === `${partOf(ISIN)}.json` ? { [ISIN]: { from: 0, c } } : {} });
  const run = async (o: Partial<Parameters<typeof runJob>[0]>, fail = false) => {
    const out: Message[] = []; const log: string[] = [];
    const r = await runJob({ watchlist: list([item([{ kind: 'high', percent: '15' }], { note: 'Check the news' })]), state: null, today: '2026-12-29', test: false, confirm: false,
      getJson: files(['2026-12-01', '2026-12-28'], [200, 160]), log: (l) => log.push(l), send: async (m) => { if (fail) throw new Error('HTTP 500'); out.push(m); }, ...o });
    return { ...r, out, log };
  };
  it('writes a calm message with the reason, the note and the source', async () => {
    const { out, ok, state } = await run({});
    expect(ok).toBe(true);
    expect(out).toHaveLength(1);
    expect(out[0]!.title).toBe('Invented Inc: big drop, time to take a look');
    expect(out[0]!.message.replaceAll('\u00a0', ' ').split('\n')).toEqual([
      'Last close: € 160,00 on 28 December (Tradegate).', '20% below the highest close of the last 90 days, € 200,00 on 1 December.',
      'A fall can have a good reason. Read the news first.', 'Your note: Check the news', 'Tap to search the news.', 'Market data by Sparcero.',
    ]);
    expect(state.sent).toEqual({ [`${ISIN}:high:15`]: '2026-12-29' });
    expect((await run({ state: JSON.stringify(state) })).out).toEqual([]);
  });
  it('mentions a stock split when the price halves in a day', async () => expect((await run({ getJson: files(['2026-12-01', '2026-12-28'], [200, 50]) })).out[0]!.message).toContain('stock split'));
  it('does not remember a message that was not sent', async () => { const r = await run({}, true); expect([r.ok, r.state.sent]).toEqual([false, {}]); });
  it('warns after 3 failing days, once, and starts again after a success', async () => {
    const broken = { getJson: async () => { throw new Error('HTTP 404'); } };
    let state: string | null = null; const messages: number[] = [];
    for (const day of ['26', '27', '27', '28', '29']) { const r = await run({ ...broken, state, today: `2026-12-${day}` }); state = JSON.stringify(r.state); messages.push(r.out.length); expect(r.ok).toBe(false); }
    expect(messages).toEqual([0, 0, 0, 1, 0]);
    expect((await run({ state })).state).toMatchObject({ failed: [], failureSent: false });
  });
  it('treats old prices as a failure', async () => { const r = await run({ today: '2027-01-03' }); expect([r.ok, r.out.length, r.state.failed]).toEqual([false, 0, ['2027-01-03']]); });
  it('says when the file can’t be read, and never crashes on it', async () => { for (const watchlist of ['', '{}', list([item([{ kind: 'high', percent: '-5' }])])]) expect((await run({ watchlist, confirm: true })).out[0]!.title).toBe('Your watchlist can’t be read'); });
  it('confirms a new file and can send a test', async () => {
    expect((await run({ confirm: true, watchlist: list([], 'nl') })).out.map((m) => m.title)).toEqual(['Nieuwe volglijst ontvangen']);
    expect((await run({ test: true })).out.map((m) => m.title)).toEqual(['The alerts work']);
  });
  it('survives a damaged memory', async () => expect((await run({ state: 'broken' })).out).toHaveLength(1));
});

describe('agreements', () => {
  it('uses the same price files as the app', () => {
    const source = readFileSync('alerts/src/job.ts', 'utf8');
    expect(source).toContain(`const PARTS = ${PARTS};`);
    expect(source).toContain('(hash * 31 + c.charCodeAt(0)) >>> 0');
  });
  it('has every text in three languages with the same blanks, and never says buy now', () => {
    const blanks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
    for (const lang of ['fr', 'nl'] as const) for (const [k, v] of Object.entries(TEXTS.en)) expect(blanks(TEXTS[lang][k as keyof typeof TEXTS.en]), `${lang} ${k}`).toEqual(blanks(v));
    expect(JSON.stringify(TEXTS)).not.toMatch(/buy now|achetez|koop nu/i);
  });
  it('refuses amounts and quantities in the file', () => {
    const base = { version: 1, made: '2026-12-01', language: 'en' };
    expect(watchlistSchema.safeParse({ ...base, items: [{ ...item([]), shares: '5' }] }).success).toBe(false);
    expect(watchlistSchema.safeParse({ ...base, items: [item([]), item([])] }).success).toBe(false);
  });
  it('starts with a file the check can read', () => { expect(watchlistSchema.safeParse(JSON.parse(readFileSync('alerts/watchlist.json', 'utf8'))).success).toBe(true); expect(emptyState().failed).toEqual([]); });
  it('makes a safe news link', () => expect(newsLink('A&B "x"', ISIN)).toBe('https://duckduckgo.com/?q=A%26B%20%22x%22&ia=news&iar=news'));
});
