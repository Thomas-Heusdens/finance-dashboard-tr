import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { projection } from '../src/app/data/projection.ts';
import type { Choices } from '../src/app/data/db.ts';
import { averageMonthly, inTodaysMoney, project } from '../src/engine/projection.ts';
import { dec } from '../src/money.ts';
import { priceBook } from '../src/prices/book.ts';
import { latestRules } from '../src/tax/be/config.ts';
import { belgium } from '../src/tax/be/index.ts';
import { taxAtEnd } from '../src/tax/be/projection.ts';
import { FUND, deposit, ledgerOf, row, trade } from './helpers.ts';

const end = (start: number, monthly: number, years: number, rate: string, change?: { after: number; monthly: number }) => {
  const p = project({ start: dec(start), monthly: dec(monthly), years, change: change && { after: change.after, monthly: dec(change.monthly) } }, dec(rate)).at(-1)!;
  return [p.added.toFixed(2), p.value.toFixed(2)];
};

describe('the calculation', () => {
  it('only adds the money when nothing grows', () => expect(end(1000, 100, 10, '0')).toEqual(['12000.00', '13000.00']));
  it('grows by exactly the yearly return', () => expect(end(1000, 0, 10, '0.04')).toEqual(['0.00', '1480.24'])); // 1000 x 1.04^10
  it('counts each month from its end', () => expect(end(0, 100, 1, '0.06')).toEqual(['1200.00', '1232.65'])); // 100 x 0.06 / (1.06^(1/12) - 1)
  it('changes the monthly amount after the chosen year', () => {
    expect(end(0, 100, 5, '0', { after: 2, monthly: 200 })).toEqual(['9600.00', '9600.00']);
    expect(end(0, 100, 5, '0', { after: 0, monthly: 200 })).toEqual(['12000.00', '12000.00']);
  });
  it('gives one point per year, starting today', () => expect(project({ start: dec(5), monthly: dec(1), years: 3 }, dec('0.05')).map((p) => p.year)).toEqual([0, 1, 2, 3]));
  it('takes inflation out', () => expect(inTodaysMoney(dec('1218.99'), dec('0.02'), 10).toFixed(2)).toBe('1000.00'));
  it('matches the closed formula for any input', () => {
    const n = (max: number) => fc.integer({ min: 0, max });
    return fc.assert(fc.property(n(100000), n(3000), fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 150 }), (start, monthly, years, permille) => {
      const r = permille / 1000;
      const formula = start * (1 + r) ** years + (monthly * ((1 + r) ** years - 1)) / ((1 + r) ** (1 / 12) - 1);
      expect(Math.abs(Number(end(start, monthly, years, String(r))[1]) - formula)).toBeLessThan(0.01 + formula * 1e-9);
    }), { numRuns: 60 });
  });
});

describe('average own money per month', () => {
  const own = (rows: Parameters<typeof ledgerOf>[0], asOf: string) => { const a = averageMonthly(ledgerOf([deposit('2025-01-02', '99999'), ...rows]), asOf); return a && [a.amount.toFixed(2), a.months, a.full]; };
  it('uses full months only, and months without a purchase count too', () => {
    expect(own([trade('BUY', '2026-01-20', '3', '100'), trade('BUY', '2026-03-02', '1', '150'), trade('BUY', '2026-04-02', '9', '100')], '2026-04-15')).toEqual(['150.00', 3, true]);
  });
  it('uses the last 12 full months of a long history', () => {
    expect(own([trade('BUY', '2025-02-03', '50', '100'), trade('BUY', '2025-12-10', '12', '100'), trade('BUY', '2026-11-30', '12', '100')], '2026-12-28')).toEqual(['200.00', 12, true]);
  });
  it('says so when there is no full month yet', () => expect(own([trade('BUY', '2026-12-10', '2', '100')], '2026-12-28')).toEqual(['200.00', 1, false]));
  it('does not count money of a sale that is invested again', () => {
    expect(own([trade('BUY', '2026-01-05', '4', '100'), trade('SELL', '2026-02-05', '4', '100'), trade('BUY', '2026-02-20', '4', '100', { symbol: 'IE0000000002' })], '2026-03-01')).toEqual(['200.00', 2, true]);
  });
  it('counts new money again once the sale money was withdrawn', () => {
    const rows = [trade('BUY', '2026-01-05', '4', '100'), trade('SELL', '2026-02-05', '4', '100'), row('2026-02-10', 'CASH', 'TRANSFER_INSTANT_OUTBOUND', { amount: '-99999' }), deposit('2026-02-15', '400'), trade('BUY', '2026-02-20', '4', '100')];
    expect(own(rows, '2026-03-01')).toEqual(['400.00', 2, true]);
  });
  it('is not there without a purchase', () => expect(own([], '2026-12-28')).toBeNull());
});

describe('tax when everything is sold at the end', () => {
  const { rules } = latestRules(2026);
  const tax = (gain: number, inflation: string, years: number) => { const r = taxAtEnd(dec(gain), rules, dec(inflation), years); return [r.exemption.toFixed(2), r.taxable.toFixed(2), r.tax.toFixed(2)]; };
  it('is 10% above one yearly exemption', () => expect(tax(30000, '0', 10)).toEqual(['10000.00', '20000.00', '2000.00']));
  it('raises the exemption with inflation', () => expect(tax(30000, '0.02', 10)).toEqual(['12189.94', '17810.06', '1781.01']));
  it('is zero below the exemption or with a loss', () => { expect(tax(9000, '0', 1)[2]).toBe('0.00'); expect(tax(-500, '0', 1)[2]).toBe('0.00'); });
  it('uses the newest known rules for a later year', () => expect(latestRules(2035).year).toBe(2026));
});

describe('the page', () => {
  const page = (choices: Choices, closes: Record<string, string> = { '2026-12-28': '110' }, taxed = true) => {
    const book = priceBook({ [FUND]: { exchange: 'TEST', closes } });
    const ledger = ledgerOf([deposit('2026-01-02', '9000'), trade('BUY', '2026-10-05', '10', '100'), trade('BUY', '2026-11-05', '5', '100')]);
    return projection(ledger, book, '2026-12-28', '2026-12-28', taxed ? belgium(book) : null, choices);
  };
  it('starts from the real value and the real average', () => {
    const p = page({});
    expect([p.start.ok && p.start.value.toFixed(2), p.monthly.toFixed(2), p.years, p.endYear, p.scenarios.map((s) => s.percent)]).toEqual(['1650.00', '750.00', 20, 2046, ['4', '6', '8']]);
  });
  it('adds the monthly plan when there is one, not the orders placed by hand', () => {
    const book = priceBook({ [FUND]: { exchange: 'TEST', closes: { '2026-12-28': '110' } } });
    const ledger = ledgerOf([deposit('2026-01-02', '9000'), trade('BUY', '2026-12-16', '1', '60', { description: 'Savings plan execution x' }), trade('BUY', '2026-12-22', '5', '100', { fee: '-1.00' })]);
    const of = (choices: Choices) => { const p = projection(ledger, book, '2026-12-28', '2026-12-28', null, choices); return [p.source, p.monthly.toFixed(2)]; };
    expect([of({}), of({ targets: [{ isin: FUND, name: 'A', amount: '75' }] }), of({ projection: { monthly: '10' } })]).toEqual([['plan', '60.00'], ['plan', '75.00'], ['typed', '10.00']]);
  });
  it('start + added + growth = value, and the tax counts the gain of today too', () => {
    const p = page({ projection: { monthly: '100', years: 10 } });
    for (const s of p.scenarios) {
      expect(dec(1650).plus(p.added).plus(s.growth).toFixed(6)).toBe(s.value.toFixed(6));
      expect(s.tax?.ok && s.tax.value.gain.toFixed(6)).toBe(s.growth.plus(150).toFixed(6));
      expect(s.income[0]!.toFixed(6)).toBe(s.today.times('0.0025').toFixed(6));
    }
  });
  it('puts the returns in order and keeps the ones that were not changed', () => expect(page({ projection: { rates: ['9', undefined, '2'] } }).scenarios.map((s) => s.percent)).toEqual(['2', '6', '9']));
  it('allows zero per month', () => expect(page({ projection: { monthly: '0' } }).added.toFixed()).toBe('0'));
  it('ignores a change that is not complete or comes too late', () => {
    expect(page({ projection: { changeAfter: '2' } }).change).toBeUndefined();
    expect(page({ projection: { years: 10, changeAfter: '10', changeTo: '5' } }).change).toBeUndefined();
  });
  it('shows no numbers when a price is missing', () => { const p = page({}, {}); expect([p.start.ok, p.scenarios]).toEqual([false, []]); });
  it('leaves the tax out when it is switched off', () => expect(page({}, undefined, false).scenarios[0]!.tax).toBeNull());
});
