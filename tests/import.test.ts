import { describe, expect, it } from 'vitest';
import { NotATradeRepublicExport, mergeExports, parseExport } from '../src/import/parse.ts';
import { FUND, csv, deposit, ledgerOf, row, run, trade } from './helpers.ts';

describe('personal data', () => {
  it('never survives the import', () => {
    const result = parseExport(csv([
      row('2026-01-02', 'CASH', 'TRANSFER_INSTANT_INBOUND', {
        amount: '10', name: 'Secret Person', description: 'Transfer from Secret Person (XX00111122223333)',
        counterparty_name: 'Secret Person', counterparty_iban: 'XX00111122223333', payment_reference: 'Secret reference',
      }),
      row('2026-01-03', 'CASH', 'CARD_TRANSACTION', { amount: '-5', name: 'Secret Shop', description: 'Secret Shop', mcc_code: '9876' }),
      row('2026-01-04', 'CASH', 'SOMETHING_NEW', { amount: '-5', name: 'Secret Shop', description: 'Secret Shop' }),
      row('2026-01-05', 'CASH', 'TRANSFER_INBOUND', { amount: 'broken', counterparty_name: 'Secret Person' }),
    ]));
    expect(JSON.stringify(result)).not.toMatch(/secret|1111|9876/i);
    expect(result.txs).toHaveLength(3);
  });

  it('keeps nothing of a row whose cells have shifted, but reports it', () => {
    const broken = `${csv([deposit('2026-01-02', '10')])}\n"2026-01-03","Secret Person"`;
    const result = parseExport(broken);
    expect(JSON.stringify(result)).not.toMatch(/secret/i);
    expect(result.attention.map((a) => a.code)).toEqual(['unreadable-row']);
  });
});

describe('import', () => {
  it('refuses a file that is not a Trade Republic export', () => {
    expect(() => parseExport('a,b\n1,2')).toThrow(NotATradeRepublicExport);
    expect(() => parseExport('')).toThrow(NotATradeRepublicExport);
  });

  it('counts overlapping exports once', () => {
    const [a, b, c] = [deposit('2026-01-02', '10'), deposit('2026-01-03', '20'), deposit('2026-01-04', '30')];
    const merged = mergeExports(parseExport(csv([a, b])), parseExport(csv([b, c])));
    expect(merged.txs).toHaveLength(3);
    expect(merged.duplicates).toBe(1);
    expect(merged.attention).toEqual([]);
  });

  it('asks when the same id has different content', () => {
    const a = deposit('2026-01-02', '10');
    const merged = mergeExports(parseExport(csv([a])), parseExport(csv([{ ...a, amount: '11' }])));
    expect(merged.txs).toHaveLength(1);
    expect(merged.attention.map((x) => x.code)).toEqual(['id-conflict']);
  });

  it('shows an unknown row, counts its cash, and remembers the answer', () => {
    const strange = row('2026-01-03', 'CASH', 'SOMETHING_NEW', { amount: '-7.50' });
    const rows = [deposit('2026-01-02', '100'), strange];
    const before = run(rows, {});
    expect(before.attention.map((a) => a.code)).toEqual(['unknown-row']);
    expect(before.totals.cash.toFixed(2)).toBe('92.50');
    expect(before.reconciliation).toEqual({ status: 'not-possible', reason: 'rows-need-an-answer' });

    const after = run(rows, {}, { rows: { [strange.transaction_id!]: { as: 'account-cost' } } });
    expect(after.attention).toEqual([]);
    expect(after.totals.otherAccountCosts.toFixed(2)).toBe('7.50');
    expect(after.reconciliation.status).toBe('ok');
  });

  it('does not guess what an order without a known description is', () => {
    const buy = trade('BUY', '2026-01-03', '1', '10', { description: 'Something else' });
    const rows = [deposit('2026-01-02', '100'), buy];
    expect(run(rows, { [FUND]: '10' }).attention.map((a) => a.code)).toEqual(['order-source']);
    const answered = run(rows, { [FUND]: '10' }, { orders: { [buy.transaction_id!]: 'roundup' } });
    expect(answered.attention).toEqual([]);
    expect(answered.totals.roundUp.toFixed(2)).toBe('10.00');
    expect(answered.totals.ownMoney.toFixed(2)).toBe('10.00');
  });

  it('does not guess stock splits', () => {
    const split = row('2026-02-01', 'CORPORATE_ACTION', 'SPLIT', { asset_class: 'FUND', symbol: FUND, name: 'Test fund', shares: '9' });
    const s = run([deposit('2026-01-02', '100'), trade('BUY', '2026-01-03', '1', '10'), split], { [FUND]: '10' });
    expect(s.attention.map((a) => a.code)).toEqual(['unknown-row']);
    expect(s.holdings[0]?.uncertain).toBe(true);
    expect(s.holdings[0]?.shares.toFixed()).toBe('1');
  });
});

describe('gifts', () => {
  const gift = (bonusAt: string) => [
    deposit('2026-01-02', '100'),
    trade('BUY', '2026-01-03T10:00:00.200Z', '1', '10'),
    row(bonusAt, 'CASH', 'REFERRAL', { amount: '10' }),
  ];
  it('links a gifted stock to its bonus within one second', () => {
    const t = run(gift('2026-01-03T10:00:00.900Z'), { [FUND]: '12' }).totals;
    expect([t.ownMoney, t.gifts, t.purchases].map((d) => d.toFixed(2))).toEqual(['0.00', '10.00', '10.00']);
    expect(t.totalGain.ok && t.totalGain.value.toFixed(2)).toBe('12.00');
  });
  it('does not link a bonus that comes later', () => {
    expect(run(gift('2026-01-03T10:00:05.000Z'), { [FUND]: '12' }).totals.ownMoney.toFixed(2)).toBe('10.00');
  });

  it('links Saveback after 7 days, not 8', () => {
    const rows = (day: string) => [
      deposit('2026-01-02', '100'),
      row('2026-02-01', 'CASH', 'BENEFITS_SAVEBACK', { amount: '5', symbol: FUND, asset_class: 'FUND', name: 'Test fund' }),
      trade('BUY', day, '0.5', '10'),
    ];
    expect(run(rows('2026-02-08'), { [FUND]: '10' }).totals.ownMoney.toFixed(2)).toBe('0.00');
    expect(run(rows('2026-02-09'), { [FUND]: '10' }).totals.ownMoney.toFixed(2)).toBe('5.00');
  });

  it('asks when two purchases could be the Saveback one, and follows the answer', () => {
    const saveback = row('2026-02-01', 'CASH', 'BENEFITS_SAVEBACK', { amount: '5', symbol: FUND, asset_class: 'FUND', name: 'Test fund' });
    const buys = [trade('BUY', '2026-02-02', '0.5', '10'), trade('BUY', '2026-02-03', '0.5', '10')];
    const rows = [deposit('2026-01-02', '100'), saveback, ...buys];
    expect(ledgerOf(rows).attention.map((a) => a.code)).toEqual(['saveback-match']);
    const answered = ledgerOf(rows, { gifts: { [saveback.transaction_id!]: buys[1]!.transaction_id! } });
    expect(answered.attention).toEqual([]);
    expect(answered.sources.get(buys[1]!.transaction_id!)).toBe('saveback');
    expect(answered.sources.get(buys[0]!.transaction_id!)).toBe('manual');
  });

  it('counts shares received for free as a gift once the user gives their value', () => {
    const free = row('2026-02-01', 'DELIVERY', 'FREE_RECEIPT', { asset_class: 'STOCK', symbol: FUND, name: 'Test', shares: '2' });
    const s = run([free], { [FUND]: '30' }, { rows: { [free.transaction_id!]: { as: 'gifted-shares', value: '50' } } });
    expect(s.totals.cash.toFixed(2)).toBe('0.00');
    expect([s.totals.ownMoney, s.totals.gifts].map((d) => d.toFixed(2))).toEqual(['0.00', '50.00']);
    expect(s.totals.totalGain.ok && s.totals.totalGain.value.toFixed(2)).toBe('60.00');
    expect(s.reconciliation.status).toBe('ok');
  });
});
