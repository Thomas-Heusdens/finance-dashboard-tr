import { describe, expect, it } from 'vitest';
import type { Maybe } from '../src/engine/types.ts';
import { sum } from '../src/money.ts';
import { FUND, deposit, ledgerOf, run, trade } from './helpers.ts';

const two = (m: Maybe) => (m.ok ? m.value.toFixed(2) : m.reason);
const start = [deposit('2026-01-02', '20000')];

/** Buys, then sells and rebuys. Every rebuy question is answered with yes. */
function confirmed(rows: Parameters<typeof run>[0], price: string) {
  const questions = ledgerOf(rows).attention.filter((a) => a.code === 'rebuy');
  return { asked: questions.length, s: run(rows, { [FUND]: price }, { rebuys: Object.fromEntries(questions.map((q) => [q.key, true])) }) };
}

describe('sell and rebuy', () => {
  const buy = trade('BUY', '2026-01-05', '100', '100');
  const sell = trade('SELL', '2026-09-01', '100', '110', { fee: '-1.00', tax: '-13.20' });
  const rebuy = trade('BUY', '2026-09-02', '100', '110', { fee: '-1.00', tax: '-13.20' });

  it('gives exactly the values of the brief', () => {
    const { s } = confirmed([...start, buy, sell, rebuy], '110');
    const h = s.holdings[0]!;
    const r = s.rebuys[0]!;
    expect({
      realCost: h.realCost.toFixed(2), taxCost: h.taxCost.toFixed(2), gain: two(h.gainBeforeCosts), costs: r.costs.toFixed(2),
      exemption: two(r.exemptionUsed), avoided: two(r.potentialTaxAvoided), net: two(r.netBenefit),
    }).toEqual({
      realCost: '10000.00', taxCost: '11000.00', gain: '1000.00', costs: '28.40', exemption: '1000.00', avoided: '100.00', net: '71.60',
    });
    expect(h.firstPurchase).toBe('2026-01-05');
    expect(h.realLots.map((l) => l.date)).toEqual(['2026-01-05']);
    expect(s.totals.ownMoney.toFixed(2)).toBe('10000.00');
    expect(two(h.gainBeforeCostsPct)).toBe('0.10');
  });

  it('leaves the 10% withheld by the broker out of the cost of the operation', () => {
    const { s } = confirmed([...start, buy, { ...sell, tax: '-113.20' }, rebuy], '110');
    expect(s.rebuys[0]?.costs.toFixed(2)).toBe('28.40');
    expect(s.totals.taxes['capital-gains-withheld']?.toFixed(2)).toBe('100.00');
  });

  it('treats a higher rebuy price as new money, never as a loss: 100, 110, 111', () => {
    const { s } = confirmed([...start, trade('BUY', '2026-01-05', '1', '100'), trade('SELL', '2026-09-01', '1', '110'), trade('BUY', '2026-09-01T11:00:00.000Z', '1', '111')], '111');
    const h = s.holdings[0]!;
    expect([h.realCost.toFixed(2), two(h.value), two(h.gainBeforeCosts), s.totals.ownMoney.toFixed(2)]).toEqual(['101.00', '111.00', '10.00', '101.00']);
  });

  it('gives money back when rebought cheaper: 100, 110, 109', () => {
    const { s } = confirmed([...start, trade('BUY', '2026-01-05', '1', '100'), trade('SELL', '2026-09-01', '1', '110'), trade('BUY', '2026-09-02', '1', '109')], '109');
    const h = s.holdings[0]!;
    expect([h.realCost.toFixed(2), two(h.gainBeforeCosts), s.totals.ownMoney.toFixed(2)]).toEqual(['100.00', '10.00', '100.00']);
  });

  it('counts the rest of the sale as own money when it buys something else', () => {
    const { s } = confirmed([...start, buy, sell, trade('BUY', '2026-09-02', '60', '110'), trade('BUY', '2026-09-03', '44', '100', { symbol: 'IE0000000002' })], '110');
    expect(s.totals.ownMoney.toFixed(2)).toBe('14400.00');
  });

  it('leaves the tax the same, whatever counts as own money', () => {
    const { s } = confirmed([...start, buy, sell, rebuy], '110');
    const asked = ledgerOf([...start, buy, sell, rebuy]).attention.find((a) => a.code === 'rebuy')!.key;
    const refused = run([...start, buy, sell, rebuy], { [FUND]: '110' }, { rebuys: { [asked]: false } });
    expect([s, refused].map((x) => [x.totals.ownMoney.toFixed(2), x.holdings[0]!.taxCost.toFixed(2), x.sales[0]!.sell.amount.minus(sum(x.sales[0]!.taxLots.map((l) => l.cost))).toFixed(2)]))
      .toEqual([['10000.00', '11000.00', '1000.00'], ['21000.00', '11000.00', '1000.00']]);
  });

  it('works when the purchase comes just before the sale', () => {
    const { asked, s } = confirmed([...start, buy, trade('BUY', '2026-09-01', '50', '110'), trade('SELL', '2026-09-02', '50', '110')], '110');
    const h = s.holdings[0]!;
    expect(asked).toBe(1);
    expect([h.shares.toFixed(), h.realCost.toFixed(2), h.taxCost.toFixed(2), s.totals.ownMoney.toFixed(2)]).toEqual(['100', '10000.00', '10500.00', '10000.00']);
  });

  it('does not call buying and selling again a rebuy', () => {
    expect(ledgerOf([...start, trade('BUY', '2026-09-01', '2', '5'), trade('SELL', '2026-09-02', '1', '10')]).attention).toEqual([]);
    expect(ledgerOf([...start, buy, trade('BUY', '2026-09-01', '10', '5'), trade('SELL', '2026-09-02', '110', '10')]).attention).toEqual([]);
  });

  it('counts only the overlap: sell 100, rebuy 60', () => {
    const { s } = confirmed([...start, buy, sell, trade('BUY', '2026-09-02', '60', '110')], '110');
    const h = s.holdings[0]!;
    expect([h.shares.toFixed(), h.realCost.toFixed(2), h.taxCost.toFixed(2)]).toEqual(['60', '6000.00', '6600.00']);
    expect(two(s.rebuys[0]!.taxableGain)).toBe('600.00');
    expect([s.totals.ownMoney.toFixed(2), s.totals.rebought.toFixed(2)]).toEqual(['10000.00', '6600.00']);
  });

  it('counts only the overlap: sell 100, rebuy 120', () => {
    const { s } = confirmed([...start, buy, sell, trade('BUY', '2026-09-02', '120', '110')], '110');
    const h = s.holdings[0]!;
    expect([h.realCost.toFixed(2), h.taxCost.toFixed(2), s.totals.ownMoney.toFixed(2)]).toEqual(['12200.00', '13200.00', '12200.00']);
  });

  it('shares the exemption between two rebuys of one sale', () => {
    const big = [deposit('2026-01-02', '200000'), trade('BUY', '2026-01-05', '100', '100'), trade('SELL', '2026-09-01', '100', '220'),
      trade('BUY', '2026-09-02', '50', '220'), trade('BUY', '2026-09-03', '50', '220')];
    const { asked, s } = confirmed(big, '220');
    expect(asked).toBe(2);
    // Gain 12,000, exemption 10,000: 6,000 and then the 4,000 that is left.
    expect(s.rebuys.map((r) => two(r.exemptionUsed))).toEqual(['6000.00', '4000.00']);
  });

  it('asks within 2 days, not after 3, and changes nothing without a yes', () => {
    const later = trade('BUY', '2026-09-04', '100', '110');
    expect(ledgerOf([...start, buy, sell, later]).attention).toEqual([]);
    const s = run([...start, buy, sell, rebuy], { [FUND]: '110' });
    expect(s.attention.map((a) => a.code)).toEqual(['rebuy']);
    expect(s.holdings[0]?.realCost.toFixed(2)).toBe('11000.00');
  });

  it('says not available in a year without tax rules', () => {
    const { s } = (() => {
      const rows = [...start, buy, trade('SELL', '2027-02-01', '100', '110'), trade('BUY', '2027-02-01', '100', '110')];
      const key = ledgerOf(rows).attention[0]!.key;
      return { s: run(rows, { [FUND]: '110' }, { rebuys: { [key]: true } }, '2027-02-02') };
    })();
    expect(two(s.rebuys[0]!.potentialTaxAvoided)).toBe('rules-missing');
  });
});
