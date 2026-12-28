import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromText, toText } from '../src/app/data/db.ts';
import { holdingDetail } from '../src/app/data/holding.ts';
import { daysOf, overview, periodPct } from '../src/app/data/overview.ts';
import type { Line } from '../src/app/data/overview.ts';
import { readPrice } from '../src/app/data/prices.ts';
import en from '../src/app/locales/en.json';
import fr from '../src/app/locales/fr.json';
import nl from '../src/app/locales/nl.json';
import { history } from '../src/engine/history.ts';
import { snapshot } from '../src/engine/snapshot.ts';
import type { Maybe } from '../src/engine/types.ts';
import { buildLedger } from '../src/import/ledger.ts';
import { mergeExports, parseExport } from '../src/import/parse.ts';
import { dec, sum } from '../src/money.ts';
import { priceBook } from '../src/prices/book.ts';
import answers from './sample-answers.json';
import samplePrices from './sample-prices.json';

const csv = readFileSync('tests/sample.csv', 'utf8');
const ledger = buildLedger(parseExport(csv), answers);
const prices = priceBook(samplePrices);
const TODAY = '2026-12-28';
const value = (m: Maybe) => (m.ok ? m.value.toFixed(8) : m.reason);
const add = (lines: Line[]) => sum(lines.filter((l) => !l.within).map((l) => { if (!l.value.ok) throw new Error(l.key); return l.value.value; })).toFixed(8);

describe('translations', () => {
  const flat = (o: object, at = ''): [string, string][] =>
    Object.entries(o).flatMap(([k, v]): [string, string][] => (typeof v === 'string' ? [[at + k, v]] : flat(v as object, `${at}${k}.`)));
  const holes = (text: string) => (text.match(/\{\{\w+\}\}|<\d\/>/g) ?? []).sort();
  it.each([['fr', fr], ['nl', nl]])('%s has every text, with the same blanks to fill in', (_, other) => {
    const mine = new Map(flat(other));
    expect([...mine.keys()].sort()).toEqual(flat(en).map(([k]) => k).sort());
    for (const [k, v] of flat(en)) expect(holes(mine.get(k) ?? ''), k).toEqual(holes(v));
  });
  it('never tells anyone to buy now', () => {
    for (const texts of [en, fr, nl]) expect(JSON.stringify(texts)).not.toMatch(/buy now|achetez maintenant|koop nu/i);
  });
});

describe('overview', () => {
  const all = overview(ledger, prices, TODAY);
  it.each([
    ['all', all],
    ['a year', overview(ledger, prices, TODAY, { kind: 'year' })],
    ['own dates', overview(ledger, prices, TODAY, { kind: 'custom', from: '2026-10-01', to: '2026-12-10' })],
  ])('shows lines that add up to their total: %s', (_, o) => {
    expect(add(o.went)).toBe(value(o.paid));
    expect(add(o.earned)).toBe(value(o.gain));
    for (const l of [...o.went, ...o.earned]) if (l.parts) expect(add(l.parts), l.key).toBe(value(l.value));
  });
  it('splits the whole time into periods without losing a cent', () => {
    const part = (from: string, to: string) => overview(ledger, prices, TODAY, { kind: 'custom', from, to }).gain;
    const [a, b] = [part('2026-01-01', '2026-06-30'), part('2026-07-01', TODAY)];
    expect(a.ok && b.ok && a.value.plus(b.value).toFixed(8)).toBe(value(all.gain));
  });
  it('divides the gain of a period by the value at the start plus the money added', () => {
    const pct = (start: string, added: string, reused = '0', sold = '0') =>
      periodPct({ ok: true, value: dec('60') }, { ok: true, value: dec(start) }, dec(added), dec(reused), dec(sold));
    expect(value(pct('1000', '200'))).toBe('0.05000000');
    expect(pct('0', '0')).toEqual({ ok: false, reason: 'nothing-paid' });
    // Sold and bought again inside the period: that money is already in the value at the start.
    expect(value(pct('1000', '200', '500', '500'))).toBe('0.05000000');
    // Bought with money of a sale before the period: it is in neither number.
    expect(pct('0', '200', '500', '0')).toEqual({ ok: false, reason: 'older-sale-money' });
  });
  it('gives the same percentage as since the first purchase when a period covers everything', () => {
    const o = overview(ledger, prices, TODAY, { kind: 'custom', from: '2026-01-01', to: TODAY });
    expect(value(o.share!.pct)).toBe(value(all.now.totals.totalGainPct));
    expect(o.holdings.map((h) => value(h.gainPct))).toEqual(all.holdings.map((h) => value(h.gainPct)));
    expect(all.share).toBeNull();
  });
  it('can recalculate the percentage of a period from the amounts it shows', () => {
    const o = overview(ledger, prices, TODAY, { kind: 'custom', from: '2026-10-01', to: '2026-12-10' });
    if (!o.gain.ok || !o.share?.start.ok) throw new Error('missing');
    expect(value(o.share.pct)).toBe(o.gain.value.div(o.share.start.value.plus(o.share.added)).toFixed(8));
  });
  it('knows the first day of each period', () => {
    expect(daysOf({ kind: 'all' }, TODAY)).toBeNull();
    expect(daysOf({ kind: 'year' }, TODAY)?.from).toBe('2026-01-01');
    expect(daysOf({ kind: 'month' }, TODAY)?.from).toBe('2026-12-01');
    expect(daysOf({ kind: 'months12' }, TODAY)?.from).toBe('2025-12-28');
    expect(daysOf({ kind: 'months12' }, '2028-02-29')?.from).toBe('2027-02-28');
  });
  it('gives the chart the same numbers as the calculation', () => {
    const points = history(ledger, prices, '2026-01-19', '2026-12-23');
    expect(points.length).toBeGreaterThan(200);
    for (const p of points.filter((_, i) => i % 7 === 0)) {
      const s = snapshot(ledger, prices, p.day, null);
      expect(p.value?.toFixed(8), p.day).toBe(value(s.totals.portfolioValue));
      expect(p.cost.toFixed(8)).toBe(sum(s.holdings.map((h) => h.realCost)).toFixed(8));
    }
  });
});

describe('holding page', () => {
  it('shows lines that add up to the gain before and after costs', () => {
    for (const { isin } of overview(ledger, prices, TODAY).now.holdings) {
      const d = holdingDetail(ledger, prices, TODAY, isin)!;
      expect(add(d.gain), isin).toBe(value(d.holding.gainBeforeCosts));
      expect(add([...d.gain, ...d.costs]), isin).toBe(value(d.holding.gainAfterCosts));
      expect(sum(d.sources.map((s) => s.amount)).toFixed(8)).toBe(d.holding.purchases.toFixed(8));
    }
  });
  it('shows the rebuy, and nothing for an unknown security', () => {
    expect(holdingDetail(ledger, prices, TODAY, 'IE00BK5BQT80')?.rebuys).toHaveLength(1);
    expect(holdingDetail(ledger, prices, TODAY, 'XX')).toBeNull();
  });
});

describe('saving on the device', () => {
  const parsed = parseExport(csv);
  it('keeps every number exact, and still recognises the same transactions', () => {
    const back = fromText(toText(parsed.txs));
    expect(back).toEqual(parsed.txs);
    const merged = mergeExports({ txs: back, attention: [] }, parsed);
    expect([merged.txs.length, merged.duplicates, merged.attention.length]).toEqual([26, 26, 0]);
  });
});

describe('typed prices', () => {
  it.each([['12,50', '12.5'], ['€ 1.234,50', '1234.5'], ['12.50', '12.5'], ['1.234.567', '1234567'], ['0,0042', '0.0042']])('reads %s', (text, price) => expect(readPrice(text)).toBe(price));
  it.each(['', 'abc', '-5', '0', '1.234', '1,2,3', '12.3456,7'])('refuses %j', (text) => expect(readPrice(text)).toBeNull());
});
