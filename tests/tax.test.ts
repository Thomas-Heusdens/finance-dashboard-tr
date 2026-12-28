import { describe, expect, it } from 'vitest';
import { overview } from '../src/app/data/overview.ts';
import { snapshot } from '../src/engine/snapshot.ts';
import type { Answers, Maybe } from '../src/engine/types.ts';
import { dec } from '../src/money.ts';
import { priceBook } from '../src/prices/book.ts';
import { advise, sharesFor } from '../src/tax/be/advisor.ts';
import type { AdviceOptions } from '../src/tax/be/advisor.ts';
import { belgium } from '../src/tax/be/index.ts';
import { newCarryOver, taxYear, useExemptions } from '../src/tax/be/year.ts';
import { FUND, deposit, ledgerOf, row, trade } from './helpers.ts';

type Rows = Parameters<typeof ledgerOf>[0];
const two = (m: Maybe) => (m.ok ? m.value.toFixed(2) : m.reason);
const start = [deposit('2024-01-02', '900000')];

function year(rows: Rows, y: number, closes: Record<string, string>, day: string, answers: Answers = {}) {
  const ledger = ledgerOf([...start, ...rows], answers);
  const book = priceBook({ [FUND]: { exchange: 'TEST', closes }, FR0000000001: { exchange: 'TEST', closes } });
  const be = belgium(book);
  const s = snapshot(ledger, book, day, be);
  return { be, s, ledger, year: taxYear(be, s, ledger, y) };
}

describe('official examples: shares bought before 2026 (circular 2026/C/74)', () => {
  // The prices are per share, so the tests look at the gain of each sale.
  const sales = (rows: Rows) => {
    const { s, be } = year(rows, 2029, { '2025-12-31': '200' }, '2031-12-31');
    return s.sales.map((x) => two(be.taxableGain(x)));
  };
  it('example 3: average original price, only for a gain and only up to 2030', () => {
    expect(sales([
      trade('BUY', '2024-01-10', '10', '100'), trade('BUY', '2024-06-10', '20', '150'), trade('BUY', '2025-02-10', '70', '240'),
      trade('SELL', '2029-12-10', '50', '190'), trade('SELL', '2030-01-10', '25', '210'), trade('SELL', '2031-02-10', '25', '205'),
    ])).toEqual(['-500.00', '50.00', '125.00']);
  });
  it('example 4: FIFO across the start of the tax', () => {
    expect(sales([
      trade('BUY', '2024-01-10', '10', '100'), trade('BUY', '2025-01-10', '50', '150'), trade('BUY', '2026-02-10', '35', '180'), trade('BUY', '2027-01-10', '35', '210'),
      trade('SELL', '2029-12-10', '50', '190'), trade('SELL', '2030-01-10', '15', '210'), trade('SELL', '2031-02-10', '35', '205'),
    ])).toEqual(['-500.00', '250.00', '725.00']);
  });
  it.each([
    ['1000', '500', '600', '400.00', '500.00'], ['1000', '500', '1100', '0.00', '500.00'],
    ['1600', '2000', '1000', '-400.00', '-400.00'], ['1500', '2000', '1750', '-500.00', '-500.00'],
  ])('example 2: sold for %s, worth %s, bought for %s', (sold, worth, bought, in2030, in2033) => {
    const gain = (day: string) => {
      const { s, be } = year([trade('BUY', '2024-01-10', '1', bought), trade('SELL', day, '1', sold)], 2030, { '2025-12-31': worth }, '2033-12-31');
      return two(be.taxableGain(s.sales[0]!));
    };
    expect([gain('2030-06-30'), gain('2033-02-15')]).toEqual([in2030, in2033]);
  });
  it('recognises the 10% held back, which ignores a higher original price', () => {
    // Bought for 150, worth 90, sold for 120: no taxable gain, but the broker holds back 10% of 30.
    const y = year([trade('BUY', '2025-02-03', '1', '150'), trade('SELL', '2026-08-03', '1', '120', { tax: '-3.14' })], 2026, { '2025-12-31': '90' }, '2026-12-28').year;
    expect([two(y.net), y.withheld.toFixed(2), two(y.claimBack)]).toEqual(['0.00', '3.00', '3.00']);
  });
});

describe('official examples: exemptions (circular 2026/C/74, hypothetical amounts for later years)', () => {
  it.each([
    // gain, yearly exemption, carried over, extra of the next year -> used from yearly, new extra
    ['1000', '10200', '1000', '1020', '0.00', '1020.00'],
    ['1500', '10200', '1000', '1020', '500.00', '520.00'],
    ['2500', '10200', '1000', '1020', '1500.00', '0.00'],
    ['6000', '11200', '5500', '1120', '500.00', '620.00'],
  ])('a gain of %s', (gain, yearly, carried, extra, used, next) => {
    const u = useExemptions(dec(gain), dec(yearly), dec(carried));
    expect([u.usedYearly.toFixed(2), newCarryOver(dec(extra), u.usedYearly).toFixed(2), u.taxable.toFixed(2)]).toEqual([used, next, '0.00']);
  });
});

describe('tax year', () => {
  const buy = trade('BUY', '2026-01-05', '100', '100');
  it('passes 800 on after a gain of 200 (official example)', () => {
    const y = year([buy, trade('SELL', '2026-03-05', '10', '120')], 2026, { '2026-12-28': '120' }, '2026-12-28').year;
    expect([two(y.net), two(y.usedYearly), two(y.room), two(y.due), two(y.carriedOut)]).toEqual(['200.00', '200.00', '9800.00', '0.00', '800.00']);
  });
  it('taxes only what is above the exemption, and compares it with what was held back', () => {
    // Gain 15,000: held back 1,500, due 10% of 5,000. TOB on 25,000 is 30.00.
    const y = year([buy, trade('SELL', '2026-08-05', '100', '250', { tax: '-1530.00' })], 2026, {}, '2026-12-28').year;
    expect([two(y.taxable), two(y.due), y.withheld.toFixed(2), two(y.claimBack), two(y.toPay), two(y.room), two(y.carriedOut)])
      .toEqual(['5000.00', '500.00', '1500.00', '1000.00', '0.00', '0.00', '0.00']);
  });
  it('shows what is still to pay when nothing was held back', () => {
    const y = year([buy, trade('SELL', '2026-08-05', '100', '250')], 2026, {}, '2026-12-28').year;
    expect([two(y.claimBack), two(y.toPay)]).toEqual(['0.00', '500.00']);
  });
  it('deducts losses of the same year, and makes room for more gains', () => {
    const y = year([buy, trade('SELL', '2026-03-05', '10', '120'), trade('SELL', '2026-04-05', '10', '70')], 2026, {}, '2026-12-28').year;
    expect([two(y.gains), two(y.losses), two(y.net), two(y.room), two(y.carriedOut)]).toEqual(['200.00', '-300.00', '-100.00', '10100.00', '1000.00']);
  });
  it('uses the carried-over part first in 2027, but never invents the exemption of 2027', () => {
    const y = year([buy, trade('SELL', '2027-03-05', '10', '120')], 2027, {}, '2027-12-28').year;
    expect([two(y.net), two(y.carriedIn), two(y.usedCarried), two(y.exemption), two(y.due), two(y.room)])
      .toEqual(['200.00', '1000.00', '200.00', 'rules-missing', 'rules-missing', 'rules-missing']);
  });
  it('knows no tax before 2026, and gives no total when one sale is unknown', () => {
    const before = year([trade('BUY', '2025-01-05', '1', '100'), trade('SELL', '2025-03-05', '1', '120')], 2025, {}, '2026-12-28').year;
    expect([before.sales.length, two(before.net), two(before.due)]).toEqual([1, 'before-capital-gains-tax', 'before-capital-gains-tax']);
    const unknown = year([trade('BUY', '2025-01-05', '1', '100'), trade('SELL', '2026-03-05', '1', '120')], 2026, {}, '2026-12-28').year;
    expect([two(unknown.net), two(unknown.due), two(unknown.claimBack)]).toEqual(['reference-price-missing', 'reference-price-missing', 'reference-price-missing']);
  });
  it('adds a refund to the total gain on its own day, and the check still balances', () => {
    const rows = [buy, trade('SELL', '2026-08-05', '100', '110', { tax: '-113.20' })];
    const answers = { refunds: { 2026: { amount: '100', date: '2027-09-01' } } };
    const before = year(rows, 2026, {}, '2027-08-31', answers).s;
    const after = year(rows, 2026, {}, '2027-09-01', answers).s;
    expect([two(before.totals.totalGain), two(after.totals.totalGain), after.reconciliation.status]).toEqual(['886.80', '986.80', 'ok']);
  });
});

describe('exemption advisor', () => {
  const plain: AdviceOptions = { gain: null, fee: dec(1), spread: dec(0), tob: {}, optIn: true };
  const run = (rows: Rows, price: string, options: Partial<AdviceOptions> = {}, day = '2026-12-28') => {
    const { be, s, ledger, year: y } = year(rows, Number(day.slice(0, 4)), { '2025-12-31': price, [day]: price }, day);
    const advice = advise(be, s, ledger, y, { ...plain, ...options });
    return { ...advice, first: advice.rows[0]! };
  };
  const fund = trade('BUY', '2026-01-05', '100', '100', { tax: '-12.00' });

  it('gives the costs of the example in the brief, and counts the carry-over that would be lost', () => {
    const { first, target } = run([fund], '110');
    const p = first.plan!;
    expect([two(target), p.shares.toFixed(2), p.amount.toFixed(2), p.gain.toFixed(2)]).toEqual(['10000.00', '100.00', '11000.00', '1000.00']);
    // The brief: costs 28.40, tax avoided 100.00. The 1,000 used here would otherwise move to 2027: 100.00 lost.
    expect([p.costs.toFixed(2), p.avoided.toFixed(2), p.carryOverLost.toFixed(2), p.net.toFixed(2)]).toEqual(['28.40', '100.00', '100.00', '-28.40']);
    expect(first.verdict).toBe('not-worth');
    expect(p.heldBack.toFixed(2)).toBe('100.00');
  });
  it('sells the oldest shares first, only as many as the chosen gain needs', () => {
    const rows = [trade('BUY', '2026-01-05', '10', '100', { tax: '-1.20' }), trade('BUY', '2026-02-05', '10', '150', { tax: '-1.80' })];
    const p = run(rows, '200', { gain: dec(1250) }).first.plan!;
    // 10 shares gain 1,000; 5 of the next ones gain 250.
    expect([p.shares.toFixed(2), p.gain.toFixed(2), p.amount.toFixed(2)]).toEqual(['15.00', '1250.00', '3000.00']);
  });
  it('goes through older shares at a loss first, and stops at the highest gain', () => {
    const lot = (shares: number, gain: number) => ({ shares: dec(shares), gain: dec(gain) });
    const f = (lots: ReturnType<typeof lot>[], wanted: number) => { const r = sharesFor(lots, dec(wanted)); return [r.shares.toFixed(2), r.gain.toFixed(2)]; };
    expect(f([lot(10, -100), lot(10, 300)], 50)).toEqual(['15.00', '50.00']);
    expect(f([lot(10, 100), lot(10, -50)], 500)).toEqual(['10.00', '100.00']);
    expect(f([lot(10, 100), lot(10, -50), lot(10, 80)], 500)).toEqual(['30.00', '130.00']);
    expect(f([lot(10, -100)], 50)).toEqual(['0.00', '0.00']);
  });
  it('says when it is not useful yet, and when it is', () => {
    const big = trade('BUY', '2026-01-05', '100', '100', { tax: '-12.00' });
    const a = run([big], '190');
    expect([a.fits, a.first.verdict, a.first.plan!.net.gt(0)]).toEqual([true, 'not-yet', true]);
    const b = run([big], '260');
    expect([b.fits, b.first.verdict, b.first.plan!.gain.toFixed(2)]).toEqual([false, 'useful', '10000.00']);
  });
  it('shows the break-even points of the brief: 2.4%, 7% and 11%', () => {
    const needed = (rows: Rows) => run(rows, '260').first.plan!.needed.times(100).toFixed(1);
    expect(needed([fund])).toBe('2.4');
    expect(needed([trade('BUY', '2026-01-05', '100', '100', { asset_class: 'STOCK', tax: '-35.00' })])).toBe('7.0');
    expect(needed([trade('BUY', '2026-01-05', '100', '100', { asset_class: 'STOCK', symbol: 'FR0000000001', tax: '-75.00' })])).toBe('11.0');
  });
  it('adds the spread and the corrected tax rate, and ranks by net benefit', () => {
    const p = run([fund], '260', { spread: dec('0.002'), tob: { [FUND]: 'high' } }).first.plan!;
    // 10,000 gain needs 62.5 shares: 16,250. TOB 1.32% twice, spread 0.2%, two fees.
    expect([p.amount.toFixed(2), p.tobCost.toFixed(2), p.spread.toFixed(2), p.costs.toFixed(2)]).toEqual(['16250.00', '429.00', '32.50', '463.50']);
    const french = trade('BUY', '2026-01-05', '100', '100', { asset_class: 'STOCK', symbol: 'FR0000000001', tax: '-75.00' });
    expect(run([french, fund], '300').rows.map((r) => r.isin)).toEqual([FUND, 'FR0000000001']);
  });
  it('does not calculate without a known rate, room or rules', () => {
    expect(run([trade('BUY', '2026-01-05', '100', '100')], '260').first.reason).toBe('tob-unknown');
    expect(run([fund], '90').first.verdict).toBe('no-gain');
    expect(run([fund], '260', {}, '2027-02-01').first.reason).toBe('rules-missing');
  });
});

describe('money of a sale from before the period', () => {
  const pct = (rows: Rows, answers: Answers = {}, price = '110') => {
    const book = priceBook({ [FUND]: { exchange: 'TEST', closes: { '2026-12-30': '100', '2027-03-01': price } } });
    return overview(ledgerOf([...start, ...rows], answers), book, '2027-03-01', null, { kind: 'year' });
  };
  const sold = [trade('BUY', '2026-01-05', '10', '100'), trade('SELL', '2026-12-30', '10', '100')];
  it('counts as added, but not as own money: sold for 1,000 in December, bought again in January', () => {
    const o = pct([...sold, trade('BUY', '2027-01-02T10:00:00.000Z', '10', '100')]);
    // Gain 100 on 1,000.
    expect([two(o.share!.pct), o.share!.older.toFixed(2), two(o.paid), o.holdings[0]!.gainPct.ok && o.holdings[0]!.gainPct.value.toFixed(2)]).toEqual(['0.10', '1000.00', '0.00', '0.10']);
  });
  it('does the same for a confirmed rebuy over New Year', () => {
    const rows = [trade('BUY', '2026-01-05', '10', '100'), trade('SELL', '2026-12-31', '10', '100'), trade('BUY', '2027-01-02', '10', '100')];
    const key = ledgerOf([...start, ...rows]).attention.find((a) => a.code === 'rebuy')!.key;
    const o = pct(rows, { rebuys: { [key]: true } });
    expect([two(o.share!.pct), o.share!.older.toFixed(2), two(o.holdings[0]!.gainPct)]).toEqual(['0.10', '1000.00', '0.10']);
  });
  it('uses the money of sales inside the period first', () => {
    const o = pct([...sold, trade('BUY', '2026-02-05', '5', '100'), row('2027-01-04', 'CASH', 'TRANSFER_INBOUND', { amount: '1' }),
      trade('SELL', '2027-01-05', '5', '100'), trade('BUY', '2027-01-20', '8', '100')]);
    // 500 was already in the value at the start; only 300 comes from the sale of December.
    expect(o.share!.older.toFixed(2)).toBe('300.00');
  });
});
