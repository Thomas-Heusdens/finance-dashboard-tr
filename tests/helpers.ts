import { buildLedger } from '../src/import/ledger.ts';
import { mergeExports, parseExport } from '../src/import/parse.ts';
import type { Answers } from '../src/engine/types.ts';
import { snapshot } from '../src/engine/snapshot.ts';
import { priceBook } from '../src/prices/book.ts';
import { belgium } from '../src/tax/be/index.ts';

const HEADER = ['datetime', 'date', 'account_type', 'category', 'type', 'asset_class', 'name', 'symbol', 'shares', 'price',
  'amount', 'fee', 'tax', 'currency', 'original_amount', 'original_currency', 'fx_rate', 'description', 'transaction_id',
  'counterparty_name', 'counterparty_iban', 'payment_reference', 'mcc_code'];
type Row = Partial<Record<string, string>>;
let next = 0;

/** A row in the export format. `at` is "2026-03-01" or "2026-03-01T10:00:00.000Z". */
export function row(at: string, category: string, type: string, extra: Row = {}): Row {
  next += 1;
  const datetime = at.includes('T') ? at : `${at}T10:00:00.000Z`;
  return { datetime, date: at.slice(0, 10), account_type: 'DEFAULT', category, type, currency: 'EUR', transaction_id: `t${next}`, ...extra };
}
export const deposit = (at: string, amount: string) => row(at, 'CASH', 'TRANSFER_INBOUND', { amount });
export function trade(type: 'BUY' | 'SELL', at: string, shares: string, price: string, extra: Row = {}): Row {
  const size = (Number(shares) * Number(price)).toFixed(2);
  return row(at, 'TRADING', type, {
    asset_class: 'FUND', name: 'Test fund', symbol: 'IE0000000001', shares, price, amount: type === 'BUY' ? `-${size}` : size,
    description: type === 'BUY' ? 'Buy trade x' : 'Sell trade x', ...extra,
  });
}
export const csv = (rows: Row[], header = HEADER) =>
  [header, ...rows.map((r) => header.map((h) => r[h] ?? ''))].map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(',')).join('\n');

export const ledgerOf = (rows: Row[], answers: Answers = {}) => buildLedger(mergeExports(parseExport(csv(rows))), answers);

/** Snapshot with one price per security that holds for the whole test. */
export function run(rows: Row[], price: Record<string, string>, answers: Answers = {}, day = '2026-12-28') {
  const book = priceBook(Object.fromEntries(Object.entries(price).map(([isin, p]) => [isin, { exchange: 'TEST', closes: { [day]: p } }])));
  return snapshot(ledgerOf(rows, answers), book, day, belgium(book));
}
export const FUND = 'IE0000000001';
