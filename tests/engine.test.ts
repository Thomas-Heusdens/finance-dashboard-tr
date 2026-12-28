import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { periodGain, yearlyRate } from '../src/engine/returns.ts';
import { snapshot } from '../src/engine/snapshot.ts';
import type { Maybe } from '../src/engine/types.ts';
import { dec } from '../src/money.ts';
import { priceBook } from '../src/prices/book.ts';
import { belgium } from '../src/tax/be/index.ts';
import { FUND, deposit, ledgerOf, row, run, trade } from './helpers.ts';

const two = (m: Maybe) => (m.ok ? m.value.toFixed(2) : m.reason);
const stock = { asset_class: 'STOCK' };

describe('percentages', () => {
  it('divides by everything paid after costs: 9 / 101', () => {
    const h = run([deposit('2026-01-02', '200'), trade('BUY', '2026-01-03', '1', '100', { fee: '-1.00' })], { [FUND]: '110' }).holdings[0]!;
    expect(h.gainAfterCostsPct.ok && h.gainAfterCostsPct.value.toFixed(4)).toBe('0.0891');
    expect(h.gainBeforeCostsPct.ok && h.gainBeforeCostsPct.value.toFixed(4)).toBe('0.1000');
  });
});

describe('own money invested', () => {
  const buy = trade('BUY', '2026-01-03', '4', '100', { fee: '-1.00' });
  const sell = trade('SELL', '2026-02-03', '4', '125', { fee: '-1.00' });
  it('does not grow when sale money is invested again', () => {
    const t = run([deposit('2026-01-02', '403'), buy, sell, trade('BUY', '2026-03-03', '5', '100', { fee: '-1.00' })], { [FUND]: '100' }).totals;
    expect([t.ownMoney, t.totalPaid].map((d) => d.toFixed(2))).toEqual(['400.00', '403.00']);
  });
  it('grows again once the sale money was withdrawn', () => {
    const out = row('2026-02-10', 'CASH', 'TRANSFER_INSTANT_OUTBOUND', { amount: '-501' });
    const t = run([deposit('2026-01-02', '403'), buy, sell, out, deposit('2026-02-20', '600'), trade('BUY', '2026-03-03', '5', '100')], { [FUND]: '100' }).totals;
    expect(t.ownMoney.toFixed(2)).toBe('900.00');
  });
});

describe('account costs', () => {
  it('keeps the card fee out of total gain, and the check still balances', () => {
    const s = run([deposit('2026-01-02', '10'), row('2026-01-03', 'CASH', 'CARD_ORDERING_FEE', { amount: '0.000000', fee: '-5.00' })], {});
    expect(two(s.totals.totalGain)).toBe('0.00');
    expect(s.totals.otherAccountCosts.toFixed(2)).toBe('5.00');
    expect(s.totals.cash.toFixed(2)).toBe('5.00');
    expect(s.reconciliation.status).toBe('ok');
  });
});

describe('missing data', () => {
  const rows = [deposit('2026-01-02', '100'), trade('BUY', '2026-01-03', '1', '10')];
  it('says not available when a price is missing', () => {
    const s = run(rows, {});
    expect(two(s.totals.portfolioValue)).toBe('price-missing');
    expect(two(s.totals.totalGain)).toBe('price-missing');
    expect(s.reconciliation.status).toBe('not-possible');
  });
  it('refuses a price that is too old', () => {
    const book = priceBook({ [FUND]: { exchange: 'TEST', closes: { '2026-01-03': '10' } } });
    expect(book(FUND, '2026-01-13').ok).toBe(true);
    expect(book(FUND, '2026-01-14')).toEqual({ ok: false, reason: 'price-too-old' });
    expect(book(FUND, '2026-01-02')).toEqual({ ok: false, reason: 'no-price-that-early' });
  });
  it('warns when more is sold than bought, and gives no gain', () => {
    const s = run([deposit('2026-01-02', '100'), trade('BUY', '2026-01-03', '1', '10'), trade('SELL', '2026-01-10', '3', '10')], { [FUND]: '10' });
    expect(s.attention.map((a) => a.code)).toContain('sold-more-than-bought');
    expect(two(s.totals.totalGain)).toBe('purchase-missing');
  });
  it('warns when cash goes below zero', () => {
    expect(run([trade('BUY', '2026-01-03', '1', '10')], { [FUND]: '10' }).attention.map((a) => a.code)).toEqual(['negative-cash']);
  });
});

describe('tax split', () => {
  const taxesOf = (extra: Record<string, string>, price: string) => {
    const t = run([deposit('2026-01-02', '9000'), trade('BUY', '2026-01-03', '1', price, extra)], { [FUND]: price, FR0000000001: price }).totals.taxes;
    return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.toFixed(2)]));
  };
  it('separates Belgian TOB from the French tax', () => {
    // 250.00: TOB 0.35% = 0.88, French 0.4% = 1.00
    expect(taxesOf({ ...stock, symbol: 'FR0000000001', tax: '-1.88' }, '250')).toEqual({ tob: '0.88', 'french-transaction-tax': '1.00' });
  });
  it('recognises each TOB rate', () => {
    expect(taxesOf({ tax: '-0.30' }, '250')).toEqual({ tob: '0.30' });
    expect(taxesOf({ tax: '-3.30' }, '250')).toEqual({ tob: '3.30' });
    expect(taxesOf({ ...stock, tax: '-0.88' }, '250')).toEqual({ tob: '0.88' });
  });
  it('does not explain a tax it does not know', () => {
    expect(taxesOf({ ...stock, tax: '-5.00' }, '250')).toEqual({ unexplained: '5.00' });
    expect(taxesOf({ ...stock, tax: '-1.88' }, '250')).toEqual({ unexplained: '1.88' });
  });
  it('finds the 10% withheld on a sale', () => {
    const t = run([deposit('2026-01-02', '900'), trade('BUY', '2026-06-03', '1', '100', stock),
      trade('SELL', '2026-08-03', '1', '150', { ...stock, tax: '-5.53' })], {}).totals.taxes;
    expect([t.tob?.toFixed(2), t['capital-gains-withheld']?.toFixed(2)]).toEqual(['0.53', '5.00']);
  });
});

describe('shares bought before 2026', () => {
  const gain = (bought: string, reference: string | null, sold: string) => {
    const rows = [deposit('2025-01-02', '900'), trade('BUY', '2025-02-03', '1', bought), trade('SELL', '2026-08-03', '1', sold)];
    const book = priceBook(reference ? { [FUND]: { exchange: 'TEST', closes: { '2025-12-31': reference } } } : {});
    const tax = belgium(book);
    return two(tax.taxableGain(snapshot(ledgerOf(rows), book, '2026-12-28', tax).sales[0]!));
  };
  it('uses the value on 31 December 2025 (official example: 5,000, 7,000, 10,000)', () => expect(gain('50', '70', '100')).toBe('30.00'));
  it('never turns an old loss into a deduction (official example: 15,000, 9,000, 12,000)', () => expect(gain('150', '90', '120')).toBe('0.00'));
  it('counts a loss from the value on 31 December 2025 (official situation 4: 1,750, 2,000, 1,500)', () => expect(gain('17.5', '20', '15')).toBe('-5.00'));
  it('uses a higher original price when that still gives a gain', () => expect(gain('100', '90', '120')).toBe('20.00'));
  it('says so when the reference price is missing', () => expect(gain('50', null, '100')).toBe('reference-price-missing'));
  it('counts only the loss since 31 December 2025 when sold below both values', () => expect(gain('150', '90', '80')).toBe('-10.00'));
});

describe('periods and yearly rate', () => {
  const rows = [deposit('2026-01-02', '500'), trade('BUY', '2026-01-05', '1', '100', { fee: '-1.00' }), trade('BUY', '2026-06-10', '1', '120', { fee: '-1.00' })];
  const book = priceBook({ [FUND]: { exchange: 'TEST', closes: { '2026-01-05': '100', '2026-05-31': '110', '2026-06-30': '130' } } });
  it('gain of a period = end value - start value - net money added', () => {
    const p = periodGain(ledgerOf(rows), book, '2026-06-01', '2026-06-30', belgium(book));
    // 260 - 110 - (120 + 1.00 fee)
    expect(two(p.total)).toBe('29.00');
    expect(two(p.beforeCosts)).toBe('30.00');
    expect(two(p.holdings.get(FUND)!)).toBe('29.00');
  });
  it('months add up to the whole', () => {
    const l = ledgerOf(rows);
    const a = periodGain(l, book, '2026-01-01', '2026-05-31', null).total;
    const b = periodGain(l, book, '2026-06-01', '2026-06-30', null).total;
    const all = periodGain(l, book, '2026-01-01', '2026-06-30', null).total;
    expect(a.ok && b.ok && all.ok && a.value.plus(b.value).eq(all.value)).toBe(true);
  });
  it('finds a known yearly rate', () => {
    expect(yearlyRate([{ date: '2025-01-01', amount: dec(-100) }, { date: '2026-01-01', amount: dec(110) }])).toEqual({ ok: true, value: dec('0.1') });
    // Published XIRR example of Excel: 37.3363%
    const excel: [string, number][] = [['2008-01-01', -10000], ['2008-03-01', 2750], ['2008-10-30', 4250], ['2009-02-15', 3250], ['2009-04-01', 2750]];
    const r = yearlyRate(excel.map(([date, v]) => ({ date, amount: dec(v) })));
    expect(r.ok && r.value.toFixed(4)).toBe('0.3734');
  });
});

describe('any history', () => {
  it('always balances, and both cost records always hold the right shares', async () => {
    const step = fc.record({
      type: fc.constantFrom('deposit', 'withdraw', 'card', 'buy', 'buy', 'sell', 'interest', 'gift'),
      gap: fc.integer({ min: 0, max: 4 }), size: fc.integer({ min: 1, max: 5000 }), price: fc.integer({ min: 500, max: 20000 }),
      isin: fc.constantFrom('IE0000000001', 'IE0000000002'), confirm: fc.boolean(),
    });
    await fc.assert(fc.property(fc.array(step, { maxLength: 25 }), (steps) => {
      const held: Record<string, number> = {};
      const rows = [deposit('2026-01-02', '1000000')];
      let day = Date.parse('2026-01-03');
      for (const s of steps) {
        day += s.gap * 86_400_000;
        const at = new Date(day).toISOString().slice(0, 10);
        const price = (s.price / 100).toFixed(2);
        const shares = s.size / 100;
        const extra = { symbol: s.isin, fee: '-1.00' };
        if (s.type === 'deposit') rows.push(deposit(at, (s.size / 10).toFixed(2)));
        if (s.type === 'withdraw') rows.push(row(at, 'CASH', 'TRANSFER_INSTANT_OUTBOUND', { amount: `-${s.size / 10}` }));
        if (s.type === 'card') rows.push(row(at, 'CASH', 'CARD_TRANSACTION', { amount: `-${s.size / 100}` }));
        if (s.type === 'interest') rows.push(row(at, 'CASH', 'INTEREST_PAYMENT', { amount: `${s.size / 100}`, tax: '-0.01' }));
        if (s.type === 'gift') rows.push(row(at, 'CASH', 'REFERRAL', { amount: `${s.size / 100}` }));
        if (s.type === 'buy') { rows.push(trade('BUY', at, shares.toFixed(2), price, extra)); held[s.isin] = +((held[s.isin] ?? 0) + shares).toFixed(2); }
        if (s.type === 'sell' && (held[s.isin] ?? 0) > 0) {
          const n = Math.min(shares, held[s.isin]!);
          rows.push(trade('SELL', at, n.toFixed(2), price, extra)); held[s.isin] = +(held[s.isin]! - n).toFixed(2);
        }
      }
      const prices = { IE0000000001: '88.5', IE0000000002: '41.25' };
      const day2 = '2027-06-30';
      const questions = ledgerOf(rows).attention.filter((a) => a.code === 'rebuy');
      const answers = { rebuys: Object.fromEntries(questions.map((q, i) => [q.key, steps[i % steps.length]!.confirm])) };
      const s = run(rows, prices, answers, day2);
      expect(s.reconciliation.status).toBe('ok');
      for (const h of s.holdings) {
        expect(h.shares.toFixed(2)).toBe((held[h.isin] ?? 0).toFixed(2));
        expect(h.realCost.gte(0)).toBe(true);
      }
      expect(s.totals.ownMoney.gte(0)).toBe(true);
      expect(s.totals.ownMoney.lte(s.totals.purchases)).toBe(true);
    }), { numRuns: 5000 });
  }, 60_000);
});
