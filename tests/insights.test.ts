import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPANS, periodOf } from '../src/app/data/home.ts';
import { PARTS, insights, shares, sides } from '../src/app/data/insights.ts';
import { overview, yes } from '../src/app/data/overview.ts';
import type { HoldingRow, Line, Period } from '../src/app/data/overview.ts';
import { arc, spread } from '../src/app/look/arc.ts';
import { streams } from '../src/app/look/flow.ts';
import { buildLedger } from '../src/import/ledger.ts';
import { parseExport } from '../src/import/parse.ts';
import { ZERO, dec, sum } from '../src/money.ts';
import { priceBook, priceFileSchema } from '../src/prices/book.ts';
import { incomeOf } from '../src/tax/be/year.ts';
import { belgium } from '../src/tax/be/index.ts';
import { FUND, deposit, ledgerOf, row, trade } from './helpers.ts';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const TODAY = '2026-12-28';
const prices = priceBook(priceFileSchema.parse(JSON.parse(read('sample-prices.json'))));
const refunds = { refunds: { 2026: { amount: '5.00', date: '2026-12-22' } } };
const sample = buildLedger(parseExport(read('sample.csv')), { ...JSON.parse(read('sample-answers.json')), ...refunds });
const flat = priceBook({ [FUND]: { exchange: 'TEST', closes: { '2026-01-02': '10', '2026-03-09': '11', '2026-03-10': '11', '2026-03-11': '11', '2026-12-28': '10' } } });
const look = (ledger: typeof sample, period: Period, book = prices) => {
  const o = overview(ledger, book, TODAY, belgium(book), period);
  return { o, d: insights(ledger, o) };
};
const cents = (d: ReturnType<typeof dec>) => d.toFixed(8);
const PERIODS: Period[] = [...SPANS.map((s) => periodOf(s, TODAY)), periodOf('month', TODAY), periodOf('year', TODAY), { kind: 'custom', from: '2026-03-02', to: '2026-10-20' }];

/** Every split must come to exactly the total that the overview shows for that line. */
const same = (ledger: typeof sample, period: Period, book = prices) => {
  const { o, d } = look(ledger, period, book);
  const line = (lines: Line[], key: string) => { const v = lines.find((l) => l.key === key)?.value ?? yes(ZERO); return v.ok ? cents(v.value) : v.reason; };
  const of = (parts: { amount: ReturnType<typeof dec> }[]) => cents(sum(parts.map((p) => p.amount)));
  const name = JSON.stringify(period);
  expect(cents(sum(d.own.map((x) => x.total))), name).toBe(line(o.went, 'own'));
  expect(of(d.fees), name).toBe(line(o.went, 'fees'));
  expect(of(d.purchaseTaxes), name).toBe(line(o.went, 'purchaseTaxes'));
  expect(of(d.refunds), name).toBe(line(o.earned, 'taxRefund'));
  expect(cents(incomeOf(d.dividends).gross), name).toBe(line(o.earned, 'dividends'));
  expect(cents(incomeOf(d.interest).gross), name).toBe(line(o.earned, 'interest'));
  expect(cents(sum(d.market.map((m) => (m.gain.ok ? m.gain.value : ZERO)))), name).toBe(line(o.earned, 'market'));
  const { addedTotal, costTotal } = sides(o.earned);
  expect(addedTotal.ok && costTotal.ok && o.gain.ok && cents(addedTotal.value.plus(costTotal.value).minus(o.gain.value)), name).toBe('0.00000000');
};

describe('the parts behind each line of Insights', () => {
  it('add up to that line, in every period of the sample', () => { for (const period of PERIODS) same(sample, period); });

  it('add up with a rebuy, a gift and Saveback, also when a period starts between the sale and the rebuy', () => {
    const rows = [
      deposit('2026-01-04', '5000'), trade('BUY', '2026-01-05', '100', '10', { fee: '-1', tax: '-1.2' }),
      trade('BUY', '2026-01-06', '5', '10', { description: 'Savings plan execution x' }),
      row('2026-01-07', 'CASH', 'BENEFITS_SAVEBACK', { amount: '5', symbol: FUND, name: 'Test fund', asset_class: 'FUND' }), trade('BUY', '2026-01-08', '0.5', '10'),
      trade('SELL', '2026-03-10', '105.5', '11', { fee: '-1', tax: '-1.39' }), trade('BUY', '2026-03-11', '105.5', '11', { fee: '-1', tax: '-1.39' }),
    ];
    const questions = ledgerOf(rows).attention.filter((x) => x.code === 'rebuy');
    expect(questions).toHaveLength(1);
    const ledger = ledgerOf(rows, { rebuys: Object.fromEntries(questions.map((q) => [q.key, true])) });
    expect(ledger.rebuys).toHaveLength(1);
    for (const from of ['2026-01-05', '2026-03-10', '2026-03-11', '2026-03-12']) same(ledger, { kind: 'custom', from, to: TODAY }, flat);
    same(ledger, { kind: 'all' }, flat);
  });

  it('keep own orders and savings plans apart, without what Saveback paid for', () => {
    const { d } = look(sample, { kind: 'all' });
    const total = Object.fromEntries(d.own.map((x) => [x.source, x.total.toFixed(2)]));
    expect(total).toEqual({ manual: '1279.28', plan: '600.00' });
  });
});

describe('the two sides of the gain', () => {
  const line = (key: string, value: string): Line => ({ key, value: yes(dec(value)) });
  it('puts a loss on the market with the costs', () => {
    const s = sides([line('market', '-20'), line('gifts', '5'), line('dividends', '0'), line('minusFees', '0'), line('minusTaxes', '-2')]);
    expect(s.added.map((l) => l.key)).toEqual(['gifts', 'dividends']);
    expect(s.cost.map((l) => l.key)).toEqual(['market', 'minusFees', 'minusTaxes']);
    expect(s.costTotal.ok && s.costTotal.value.toFixed(2)).toBe('-22.00');
  });
  it('does not make up a sum when a price is missing', () => {
    const s = sides([{ key: 'market', value: { ok: false, reason: 'price-missing' } }, line('gifts', '5')]);
    expect(s.addedTotal).toEqual({ ok: false, reason: 'price-missing' });
  });
});

describe('the ring of holdings', () => {
  const held = (values: (string | null)[]) => values.map((v, i) => ({ isin: `X${i}`, name: `X${i}`, value: v === null ? { ok: false, reason: 'price-missing' } : yes(dec(v)) })) as HoldingRow[];
  it('has six parts at most: the five largest and the rest', () => {
    expect(shares(held(['30', '20', '20', '10', '10', '10'])).parts.map((p) => p.key)).toEqual(['X0', 'X1', 'X2', 'X3', 'X4', 'X5']);
    const { parts, rows } = shares(held(['30', '20', '10', '10', '10', '10', '5', '5']));
    expect(parts).toHaveLength(PARTS);
    expect(parts.at(-1)).toMatchObject({ key: 'other', of: ['X5', 'X6', 'X7'] });
    expect(sum(parts.map((p) => p.share)).toFixed(8)).toBe('1.00000000');
    expect(rows).toHaveLength(8);
  });
  it('gives no shares when a price is missing, and no ring without holdings', () => {
    const { parts, rows } = shares(held(['30', null]));
    expect([parts, rows.map((r) => r.share)]).toEqual([[], [null, null]]);
    expect(shares([])).toEqual({ rows: [], parts: [] });
  });
  it('keeps a tiny part visible without making the ring longer', () => {
    const [big, small, tiny] = spread([0.7, 0.29, 0.01], 0.03);
    expect(tiny).toBe(0.03);
    expect(big! + small! + tiny!).toBeCloseTo(1, 10);
    expect(big! / small!).toBeCloseTo(0.7 / 0.29, 10);
    expect(spread([0.5, 0.5], 0.03)).toEqual([0.5, 0.5]);
    expect(spread([1], 0.03)).toEqual([1]);
    expect(spread([0.98, 0.005, 0.005, 0.005, 0.005], 0.03).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
  it('starts at the top and goes clockwise', () => {
    expect(arc(50, 40, 0, 0.25)).toBe('M50.00 10.00A40.00 40.00 0 0 1 90.00 50.00');
    expect(arc(50, 40, 0, 0.75)).toContain(' 0 1 1 10.00 50.00');
  });
});

describe('streams', () => {
  /** How wide a stream is where it ends. */
  const ends = (path: string | null) => { const [, left, right] = / (\S+) \S+V\S+H([\d.]+)V/.exec(path ?? '') ?? []; return Number(right) - Number(left); };
  it('makes every stream as wide as its part, and never lets them cross', () => {
    const [a, none, b] = streams([75, 0, 25], 300, 100, 60, 40);
    expect([a!.x, none!.x, b!.x]).toEqual([50, 150, 250]);
    expect(none!.path).toBeNull();
    expect([ends(a!.path), ends(b!.path)]).toEqual([30, 10]);
    // At the top they stand next to each other: 75% and 25% of 60, around the middle.
    expect([a!.path!.startsWith('M120.0 0'), a!.path!.endsWith(' 165.0 0Z'), b!.path!.startsWith('M165.0 0'), b!.path!.endsWith(' 180.0 0Z')]).toEqual([true, true, true, true]);
  });
  it('keeps a tiny part visible, and draws nothing when there is nothing to divide', () => {
    expect(ends(streams([9999, 1], 300, 100, 60, 40)[1]!.path)).toBeCloseTo(2, 5);
    expect(streams([0, 0], 300, 100, 60, 40).map((s) => s.path)).toEqual([null, null]);
    expect(streams([], 300, 100, 60, 40)).toEqual([]);
  });
});
