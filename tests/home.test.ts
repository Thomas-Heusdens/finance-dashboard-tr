import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPANS, fewer, initials, periodOf, priceChart, valueChart } from '../src/app/data/home.ts';
import { holdingDetail } from '../src/app/data/holding.ts';
import { area, curve, handles } from '../src/app/look/curve.ts';
import { overview } from '../src/app/data/overview.ts';
import { buildLedger } from '../src/import/ledger.ts';
import { parseExport } from '../src/import/parse.ts';
import { priceBook, priceFileSchema } from '../src/prices/book.ts';
import { belgium } from '../src/tax/be/index.ts';
import { FUND, deposit, ledgerOf, trade } from './helpers.ts';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const TODAY = '2026-12-28';
const prices = priceBook(priceFileSchema.parse(JSON.parse(read('sample-prices.json'))));
const answers = JSON.parse(read('sample-answers.json'));

describe('the break-even line', () => {
  const at = (ledger: ReturnType<typeof ledgerOf>, period: Parameters<typeof overview>[4], today = TODAY) => {
    const o = overview(ledger, prices, today, belgium(prices), period);
    return { o, points: valueChart(ledger, prices, period!, o.since ?? '', o.priceDate, today) };
  };
  it('ends exactly the gain of the period below the value, in every period and with a tax refund', () => {
    for (const refunds of [{}, { refunds: { 2026: { amount: '5.00', date: '2026-12-22' } } }]) {
      const ledger = buildLedger(parseExport(read('sample.csv')), { ...answers, ...refunds });
      const custom = { kind: 'custom', from: '2026-03-02', to: '2026-10-20' } as const;
      for (const period of [...SPANS.map((s) => periodOf(s, TODAY)), periodOf('month', TODAY), periodOf('year', TODAY), custom]) {
        const { o, points } = at(ledger, period);
        const last = points.at(-1)!;
        expect(o.gain.ok && last.value!.minus(last.even!).minus(o.gain.value).toFixed(8), JSON.stringify(period)).toBe('0.00000000');
      }
    }
  });
  it('starts at the value when the period starts, and does not move without new money', () => {
    const { points } = at(buildLedger(parseExport(read('sample.csv')), answers), { kind: 'custom', from: '2026-08-03', to: '2026-08-28' });
    expect(points[0]!.even!.toFixed(2)).toBe(points[0]!.value!.toFixed(2));
    expect(new Set(points.map((p) => p.even!.toFixed(2))).size).toBe(1);
  });
  it('steps up with a purchase: 100 bought with 1.00 fee, then 100 more', () => {
    const book = priceBook({ [FUND]: { exchange: 'TEST', closes: { '2026-03-02': '10', '2026-03-03': '11', '2026-03-04': '11' } } });
    const ledger = ledgerOf([deposit('2026-03-01', '500'), trade('BUY', '2026-03-02', '10', '10', { fee: '-1.00' }), trade('BUY', '2026-03-04', '10', '11')]);
    const points = valueChart(ledger, book, { kind: 'all' }, '2026-03-02', '2026-03-04', '2026-03-04');
    expect(points.map((p) => [p.value!.toFixed(2), p.even!.toFixed(2)])).toEqual([['100.00', '101.00'], ['110.00', '101.00'], ['220.00', '211.00']]);
  });
  it('leaves a gap when a price is missing', () => {
    const book = priceBook({ [FUND]: { exchange: 'TEST', closes: { '2026-03-03': '11' } } });
    const points = valueChart(ledgerOf([trade('BUY', '2026-03-02', '10', '10')]), book, { kind: 'all' }, '2026-03-02', '2026-03-03', '2026-03-03');
    expect(points.map((p) => p.value?.toFixed(2) ?? null)).toEqual([null, '110.00']);
  });
});

describe('periods', () => {
  it('go back a week and a month, also from a long month to a short one', () => {
    expect(periodOf('week', '2026-12-28')).toEqual({ kind: 'custom', from: '2026-12-22', to: '2026-12-28' });
    expect(periodOf('month1', '2026-12-28')).toEqual({ kind: 'custom', from: '2026-11-29', to: '2026-12-28' });
    expect(periodOf('month1', '2026-03-31')).toEqual({ kind: 'custom', from: '2026-03-01', to: '2026-03-31' });
    expect(periodOf('month1', '2027-01-15')).toEqual({ kind: 'custom', from: '2026-12-16', to: '2027-01-15' });
  });
});

describe('the price of one holding', () => {
  const ledger = buildLedger(parseExport(read('sample.csv')), answers);
  const detail = holdingDetail(ledger, prices, TODAY, belgium(prices), 'IE00BK5BQT80')!;
  it('runs from the first purchase, or from the close before the period', () => {
    const all = priceChart(detail, { kind: 'all' }, TODAY);
    expect(all[0]!.day).toBe(detail.holding.firstPurchase);
    expect(all.at(-1)!.day).toBe(detail.holding.priceDate);
    expect(all.every((p) => p.even!.eq(detail.holding.averagePrice.ok ? detail.holding.averagePrice.value : 0))).toBe(true);
    expect(priceChart(detail, periodOf('week', TODAY), TODAY).map((p) => p.day)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23']);
    expect(priceChart(detail, { kind: 'custom', from: '2026-03-02', to: '2026-03-06' }, TODAY).map((p) => p.day))
      .toEqual(['2026-02-27', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06']);
  });
  it('keeps the days of purchases when a long period is shown per week', () => {
    const all = priceChart(detail, { kind: 'all' }, TODAY);
    const kept = fewer(all, 40, new Set(['2026-02-10']));
    expect(kept.length).toBeLessThan(60);
    expect(all.some((p) => p.day === '2026-02-10') && kept.some((p) => p.day === '2026-02-10')).toBe(true);
  });
});

describe('the rounded line', () => {
  it('goes through every close and never higher or lower than the two closes around it', () => {
    const ledger = buildLedger(parseExport(read('sample.csv')), answers);
    const dots = valueChart(ledger, prices, { kind: 'all' }, '2026-01-19', '2026-12-23', TODAY).map((p, i) => ({ x: i * 6, y: p.value!.toNumber() }));
    dots.push({ x: dots.length * 6, y: 3000 }, { x: dots.length * 6 + 6, y: 10 }, { x: dots.length * 6 + 40, y: 11 });
    handles(dots).forEach(([a, b], i) => {
      const [from, to] = [dots[i]!, dots[i + 1]!];
      for (let s = 0; s <= 1; s += 0.05) {
        const y = (1 - s) ** 3 * from.y + 3 * (1 - s) ** 2 * s * a.y + 3 * (1 - s) * s * s * b.y + s ** 3 * to.y;
        expect(y).toBeGreaterThanOrEqual(Math.min(from.y, to.y) - 1e-6);
        expect(y).toBeLessThanOrEqual(Math.max(from.y, to.y) + 1e-6);
      }
    });
    expect(curve(dots).split('C')).toHaveLength(dots.length);
    expect([curve([]), curve([{ x: 1, y: 2 }])]).toEqual(['', 'M1.0 2.0']);
  });
  it('keeps a straight line straight', () => {
    const line = [0, 10, 30, 35, 80].map((x) => ({ x, y: 100 - 2 * x }));
    for (const h of handles(line).flat()) expect(h.y).toBeCloseTo(100 - 2 * h.x, 9);
  });
  it('closes the space between two lines, with round corners inside it', () => {
    const [roof, floor] = [[0, 10, 20].map((x) => ({ x, y: 50 - x })), [0, 10, 20].map((x) => ({ x, y: 50 }))];
    const path = area(roof, floor, 4);
    expect(path.startsWith('M0.0 50.0C')).toBe(true);
    expect(path).toContain('16.0 34.0Q20.0 30.0 20.0 34.0L20.0 46.0Q20.0 50.0 16.0 50.0C');
    expect(path.endsWith('0.0 50.0Z')).toBe(true);
    // Two equal lines have no space, and one year has almost no room for a corner.
    expect(area(floor, floor, 4)).toContain('20.0 50.0Q20.0 50.0 20.0 50.0L20.0 50.0');
    expect(area([], [], 4)).toBe('');
  });
});

describe('small helpers', () => {
  it('keeps real closes only when there are too many', () => {
    const ledger = buildLedger(parseExport(read('sample.csv')), answers);
    const all = valueChart(ledger, prices, { kind: 'all' }, '2026-01-19', '2026-12-23', TODAY);
    const kept = fewer(all, 70);
    expect(kept.length).toBeLessThanOrEqual(70);
    expect(kept.every((p) => all.includes(p))).toBe(true);
    expect([kept[0], kept.at(-1)]).toEqual([all[0], all.at(-1)]);
    expect(fewer(all.slice(0, 5), 70)).toHaveLength(5);
  });
  it('makes initials', () => {
    expect(['FTSE All-World USD (Acc)', 'Core S&P 500 USD (Acc)', 'ASML Holding', 'Apple', 'LVMH', 'L’Oréal', '3M', ''].map(initials)).toEqual(['FT', 'CS', 'AS', 'AP', 'LV', 'LO', '3M', '?']);
  });
});
