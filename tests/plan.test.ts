import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { planOf } from '../src/app/data/plan.ts';
import { activePlans, allocation, planMonths, splitNewMoney } from '../src/engine/plan.ts';
import { dec, sum } from '../src/money.ts';
import { FUND, deposit, ledgerOf, row, run, trade } from './helpers.ts';

const d = (...n: number[]) => n.map((x) => dec(x));
const OTHER = 'IE0000000002';

describe('where new money goes', () => {
  const split = (values: number[], targets: number[], amount: number) => splitNewMoney(d(...values), d(...targets), dec(amount)).map((x) => x.toFixed(2));
  it('follows the target when everything is on target', () => expect(split([600, 300, 100], [60, 30, 10], 100)).toEqual(['60.00', '30.00', '10.00']));
  it('fills what is behind, and leaves alone what is ahead', () => {
    expect(split([900, 100], [50, 50], 200)).toEqual(['0.00', '200.00']);
    expect(split([300, 100], [50, 50], 400)).toEqual(['100.00', '300.00']);
  });
  it('starts a fund that is not owned yet', () => expect(split([500, 0], [90, 10], 40)).toEqual(['0.00', '40.00']));
  it('divides cents without losing one', () => expect(split([0, 0, 0], [1, 1, 1], 100)).toEqual(['33.34', '33.33', '33.33']));
  it('gives nothing without a target or an amount', () => { expect(split([1], [0], 5)).toEqual(['0.00']); expect(split([1], [5], 0)).toEqual(['0.00']); });
  it('always adds up, never sells, and no other split ends closer to the target', () => {
    const list = fc.array(fc.tuple(fc.integer({ min: 0, max: 100000 }), fc.integer({ min: 0, max: 500 })), { minLength: 1, maxLength: 6 });
    return fc.assert(fc.property(list, fc.integer({ min: 1, max: 1000000 }), (rows, cents) => {
      const targets = d(...rows.map((r) => r[1]));
      if (sum(targets).isZero()) return;
      const amount = dec(cents).div(100);
      const parts = splitNewMoney(d(...rows.map((r) => r[0])), targets, amount);
      expect(sum(parts).toFixed(2)).toBe(amount.toFixed(2));
      expect(parts.every((p) => p.gte(0))).toBe(true);
      // Everything that got money ends at the same level; everything else was already above it.
      const levels = rows.map((r, i) => ({ got: parts[i]!.gt('0.01'), level: targets[i]!.gt(0) ? parts[i]!.plus(r[0]).div(targets[i]!).toNumber() : null }));
      const filled = levels.filter((l) => l.got && l.level !== null).map((l) => l.level!);
      for (const l of levels) if (l.level !== null) for (const f of filled) expect(l.level).toBeGreaterThan(f - 0.05);
    }), { numRuns: 2000 });
  });
});

describe('allocation', () => {
  const rows = [deposit('2026-01-02', '9000'), trade('BUY', '2026-01-05', '3', '100'), trade('BUY', '2026-01-05', '1', '100', { symbol: OTHER })];
  const targets = [{ isin: FUND, name: 'A', amount: dec(50) }, { isin: OTHER, name: 'B', amount: dec(50) }];
  it('compares the split now, the target and the split after', () => {
    const a = allocation(run(rows, { [FUND]: '100', [OTHER]: '100' }).holdings, targets, dec(100));
    expect(a.rows.map((r) => [r.actual?.toFixed(2), r.target?.toFixed(2), r.add?.toFixed(2), r.after?.toFixed(2)])).toEqual([['0.75', '0.50', '0.00', '0.60'], ['0.25', '0.50', '100.00', '0.40']]);
  });
  it('gives no advice when a price is missing', () => {
    const a = allocation(run(rows, { [FUND]: '100' }).holdings, targets, dec(100));
    expect([a.total, a.missing.length, a.rows[0]!.add, a.rows[1]!.value]).toEqual([null, 1, null, null]);
  });
});

describe('savings plans and Saveback by month', () => {
  const plan = (at: string, size: string, symbol = FUND) => trade('BUY', at, '1', size, { description: 'Savings plan execution x', symbol });
  const saveback = (at: string, amount: string) => row(at, 'CASH', 'BENEFITS_SAVEBACK', { amount, symbol: FUND });
  const rows = [
    deposit('2026-01-02', '9000'), plan('2026-01-16', '40'), plan('2026-01-16', '10', OTHER), saveback('2026-02-02', '3.50'),
    trade('BUY', '2026-02-03', '1', '3.50', { description: 'Savings plan execution x' }), plan('2026-02-16', '40'), trade('BUY', '2026-02-20', '1', '500'),
  ];
  const months = (asOf: string) => planMonths(ledgerOf(rows), asOf).map((m) => [m.month, m.total.toFixed(2), m.saveback.toFixed(2), m.missing.map((x) => x.isin).join()]);
  it('counts only real plans, not Saveback purchases or own orders', () => {
    expect(months('2026-02-28')).toEqual([['2026-01', '50.00', '0.00', ''], ['2026-02', '40.00', '3.50', OTHER]]);
  });
  it('waits a few days before calling a plan missing', () => {
    expect(months('2026-02-20').at(-1)?.[3]).toBe('');
    expect(months('2026-02-22').at(-1)?.[3]).toBe(OTHER);
  });
  it('reports a stopped plan once, and shows empty months', () => {
    expect(months('2026-04-25').map((m) => m[3])).toEqual(['', OTHER, FUND, '']);
  });
});

describe('savings plans that run now', () => {
  const STOCK = 'US0000000002';
  const plan = (at: string, size: string, symbol = FUND, more = {}) => trade('BUY', at, '1', size, { description: 'Savings plan execution x', symbol, ...more });
  const own = (at: string, size: string, symbol: string, more = {}) => trade('BUY', at, '1', size, { description: 'Buy trade x', symbol, ...more });
  const ledger = (rows: Parameters<typeof ledgerOf>[0]) => ledgerOf([deposit('2025-01-02', '99999'), ...rows]);
  const active = (rows: Parameters<typeof ledgerOf>[0], asOf: string) => activePlans(ledger(rows), asOf).map((p) => [p.isin, p.amount.toFixed(2), p.rhythm]);

  it('takes savings plans and leaves out orders placed by hand, with or without a fee', () => {
    const rows = [plan('2026-12-16', '60'), plan('2026-12-16', '40', OTHER), own('2026-12-22', '300', STOCK, { fee: '-1.00' }), own('2026-12-28', '20', STOCK)];
    expect(active(rows, '2026-12-28')).toEqual([[FUND, '60.00', 'monthly'], [OTHER, '40.00', 'monthly']]);
  });
  it('follows a new amount, a new fund and a stock in the plan', () => {
    const rows = [plan('2026-12-16', '60'), plan('2027-01-04', '25', STOCK, { asset_class: 'STOCK' }), plan('2027-01-18', '70'), plan('2027-01-18', '10', OTHER)];
    expect(active(rows, '2027-01-20')).toEqual([[FUND, '70.00', 'monthly'], [STOCK, '25.00', 'monthly'], [OTHER, '10.00', 'monthly']]);
  });
  it('counts weekly, twice a month and every three months as euros per month', () => {
    const weekly = ['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23'].map((d) => plan(d, '30'));
    expect(active(weekly, '2026-12-28')).toEqual([[FUND, '130.00', 'weekly']]);
    expect(active(['2026-11-16', '2026-12-02', '2026-12-16'].map((d) => plan(d, '30')), '2026-12-28')).toEqual([[FUND, '60.00', 'twice']]);
    expect(active(['2026-06-16', '2026-09-16', '2026-12-16'].map((d) => plan(d, '30')), '2026-12-28')).toEqual([[FUND, '10.00', 'quarterly']]);
  });
  it('does not count double when a monthly plan moves to another day', () => {
    expect(active([plan('2026-12-16', '60'), plan('2027-01-02', '60')], '2027-01-05')).toEqual([[FUND, '60.00', 'monthly']]);
  });
  it('leaves out a plan that stopped, and what happened after the file', () => {
    expect(active([plan('2026-11-16', '60'), plan('2026-12-16', '40', OTHER)], '2026-12-28')).toEqual([[OTHER, '40.00', 'monthly']]);
    expect(active([plan('2026-12-16', '60')], '2026-12-10')).toEqual([]);
  });
  it('uses the file until the user types a target, and says when the two differ', () => {
    const l = ledger([plan('2026-12-16', '60')]);
    const page = (amount?: string) => { const p = planOf(l, '2026-12-28', amount ? { targets: [{ isin: FUND, name: 'A', amount }] } : {}); return [p.typed, p.monthly.toFixed(2), p.other?.toFixed(2) ?? null]; };
    expect([page(), page('60'), page('80')]).toEqual([[false, '60.00', null], [true, '60.00', null], [true, '80.00', '60.00']]);
    expect(planOf(l, '2026-12-28', { targets: [] }).typed).toBe(false);
  });
});
