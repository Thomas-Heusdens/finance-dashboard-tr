import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromText, toText } from '../src/app/data/db.ts';
import { holdingDetail } from '../src/app/data/holding.ts';
import { daysOf, overview, periodPct } from '../src/app/data/overview.ts';
import type { Line } from '../src/app/data/overview.ts';
import { isIsin, readPrice } from '../src/app/data/prices.ts';
import { summaryCsv, taxPage, taxStatus } from '../src/app/data/tax.ts';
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
import { belgium } from '../src/tax/be/index.ts';
import answers from './sample-answers.json';
import samplePrices from './sample-prices.json';

const csv = readFileSync('tests/sample.csv', 'utf8');
const ledger = buildLedger(parseExport(csv), answers);
const prices = priceBook(samplePrices);
const TODAY = '2026-12-28';
const tax = belgium(prices);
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
  const all = overview(ledger, prices, TODAY, tax);
  it.each([
    ['all', all],
    ['a year', overview(ledger, prices, TODAY, tax, { kind: 'year' })],
    ['own dates', overview(ledger, prices, TODAY, tax, { kind: 'custom', from: '2026-10-01', to: '2026-12-10' })],
  ])('shows lines that add up to their total: %s', (_, o) => {
    expect(add(o.went)).toBe(value(o.paid));
    expect(add(o.earned)).toBe(value(o.gain));
    for (const l of [...o.went, ...o.earned]) if (l.parts) expect(add(l.parts), l.key).toBe(value(l.value));
  });
  it('splits the whole time into periods without losing a cent', () => {
    const part = (from: string, to: string) => overview(ledger, prices, TODAY, tax, { kind: 'custom', from, to }).gain;
    const [a, b] = [part('2026-01-01', '2026-06-30'), part('2026-07-01', TODAY)];
    expect(a.ok && b.ok && a.value.plus(b.value).toFixed(8)).toBe(value(all.gain));
  });
  it('divides the gain of a period by the value at the start plus the money added', () => {
    const pct = (start: string, added: string) => periodPct({ ok: true, value: dec('60') }, { ok: true, value: dec(start) }, dec(added));
    expect(value(pct('1000', '200'))).toBe('0.05000000');
    expect(pct('0', '0')).toEqual({ ok: false, reason: 'nothing-paid' });
  });
  it('gives the same percentage as since the first purchase when a period covers everything', () => {
    const o = overview(ledger, prices, TODAY, tax, { kind: 'custom', from: '2026-01-01', to: TODAY });
    expect(value(o.share!.pct)).toBe(value(all.now.totals.totalGainPct));
    expect(o.holdings.map((h) => value(h.gainPct))).toEqual(all.holdings.map((h) => value(h.gainPct)));
    expect(all.share).toBeNull();
  });
  it('can recalculate the percentage of a period from the amounts it shows', () => {
    const o = overview(ledger, prices, TODAY, tax, { kind: 'custom', from: '2026-10-01', to: '2026-12-10' });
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
    for (const { isin } of overview(ledger, prices, TODAY, tax).now.holdings) {
      const d = holdingDetail(ledger, prices, TODAY, tax, isin)!;
      expect(add(d.gain), isin).toBe(value(d.holding.gainBeforeCosts));
      expect(add([...d.gain, ...d.costs]), isin).toBe(value(d.holding.gainAfterCosts));
      expect(sum(d.sources.map((s) => s.amount)).toFixed(8)).toBe(d.holding.purchases.toFixed(8));
    }
  });
  it('shows the rebuy, and nothing for an unknown security', () => {
    expect(holdingDetail(ledger, prices, TODAY, tax, 'IE00BK5BQT80')?.rebuys).toHaveLength(1);
    expect(holdingDetail(ledger, prices, TODAY, tax, 'XX')).toBeNull();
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

describe('tax page and yearly summary', () => {
  const page = (choices = {}, year = 2026) => taxPage(ledger, prices, TODAY, tax, choices, year);
  it('gives the sales, dividends and interest of the sample, with totals that match the overview', () => {
    const { data } = page();
    const s = snapshot(ledger, prices, TODAY, tax);
    // SAP: 597.48 - 498.96. All-World: 444.68 - (100 + 2.35 + 100 + 4.10 + 100 + 100).
    expect(data.sales.map((x) => value(x.gain).slice(0, -6))).toEqual(['98.52', '38.23']);
    expect(data.withheld.toFixed(2)).toBe(s.totals.taxes['capital-gains-withheld']?.toFixed(2));
    expect(sum(data.dividends.map((d) => d.amount)).toFixed(2)).toBe(s.totals.dividends.toFixed(2));
    expect(sum(data.interest.map((d) => d.amount)).toFixed(2)).toBe(s.totals.interest.toFixed(2));
  });
  it('keeps the choice of a year until it is changed', () => {
    const choices = { taxStatus: { 2027: 'out', 2029: 'in' } } as const;
    expect([2026, 2027, 2028, 2029, 2030].map((y) => taxStatus(choices, y))).toEqual(['in', 'out', 'out', 'in', 'in']);
  });
  it('writes a CSV that a Belgian spreadsheet can open, without formulas', () => {
    const evil = { ...ledger, txs: ledger.txs.map((t) => (t.kind === 'sell' ? { ...t, name: '=1+1' } : t)) };
    const lines = summaryCsv(taxPage(evil, prices, TODAY, tax, {}, 2026).data, (k) => k).replace('\uFEFF', '').split('\r\n');
    expect(lines).toHaveLength(1 + 2 + 1 + 1);
    expect(lines[0]).toMatch(/^summary\.csv\.type;summary\.csv\.date;/);
    expect(lines[1]).toMatch(/^tx\.sell;2026-10-16;'=1\+1;DE0007164600;3;2026-03-16;597,48;498,96;98,52;/);
    expect(new Set(lines.map((l) => l.split(';').length))).toEqual(new Set([12]));
  });
  it('gives the same gain with the tax pages switched off', () => {
    expect(value(overview(ledger, prices, TODAY, null).gain)).toBe(value(overview(ledger, prices, TODAY, tax).gain));
  });
  it('checks the last digit of an ISIN', () => {
    expect(['IE00BK5BQT80', 'US0378331005', 'IE00BK5BQT81', 'IE00BK5BQT8', ''].map(isIsin)).toEqual([true, true, false, false, false]);
  });
});

describe('texts', () => {
  it('exist for every key the screens name, so no code name shows up on a page', () => {
    const find = (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
    const files = readdirSync('src/app', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
    const keys = files.flatMap((f) => [...readFileSync(`src/app/${f}`, 'utf8').matchAll(/(?:\bt\(|i18nKey=)'?"?([a-z]\w*(?:\.\w+)*)['"]/g)].map((m) => m[1] ?? ''));
    expect(keys.length).toBeGreaterThan(100);
    expect(keys.filter((k) => !['', '_one', '_other'].some((end) => typeof find(k + end) === 'string'))).toEqual([]);
  });
  it('says in words that importing the same file again added nothing', () => {
    for (const l of [en, fr, nl]) expect(l.import.added_zero).toMatch(/^[A-Z][^{]+\.$/);
  });
});

describe('the switch to before costs', () => {
  it('leaves out exactly the fees and taxes, for all time and for a period', () => {
    const l = buildLedger(parseExport(csv), answers);
    for (const period of [{ kind: 'all' }, { kind: 'year' }, { kind: 'month' }] as const) {
      const o = overview(l, prices, TODAY, tax, period);
      const start = period.kind === 'all' ? null : overview(l, prices, period.kind === 'year' ? '2025-12-31' : '2026-11-30', tax);
      for (const h of [...o.holdings, ...o.closed]) {
        const old = start?.now.holdings.find((x) => x.isin === h.isin);
        const costs = (x?: typeof h | NonNullable<typeof old>) => (x ? x.orderFees.plus(sum(Object.values(x.taxes))) : dec(0));
        const [net, gross] = [h.gain, h.beforeCosts.gain];
        if (!net.ok || !gross.ok) throw new Error(h.name);
        expect(gross.value.minus(net.value).toFixed(8), `${h.name} ${period.kind}`).toBe(costs(h).minus(costs(old)).toFixed(8));
      }
    }
  });
});
