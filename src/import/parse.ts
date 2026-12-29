import Papa from 'papaparse';
import { parseTransactionsCsv } from 'libtraderepublic';
import type { Movement } from 'libtraderepublic';
import type { Attention, OrderHint, Tx, TxBase } from '../engine/types.ts';
import { cents, dec } from '../money.ts';

export class NotATradeRepublicExport extends Error {}

const REQUIRED = ['datetime', 'date', 'category', 'type', 'asset_class', 'name', 'symbol', 'shares', 'price',
  'amount', 'fee', 'tax', 'currency', 'description', 'transaction_id'];
const KEPT = new Set([...REQUIRED, 'account_type', 'original_amount', 'original_currency', 'fx_rate']);
const PERSONAL = new Set(['counterparty_name', 'counterparty_iban', 'payment_reference', 'mcc_code']);

const PLAN = 'Savings plan execution';
const MANUAL = 'Buy trade';

/**
 * Removes personal fields before anything else sees the file.
 * Free text can hold names and IBANs, so only the two fixed openings we need survive.
 */
export function removePersonalFields(csv: string): { csv: string; unreadable: number; unknownColumns: string[] } {
  const { data } = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  const [header, ...rows] = data;
  if (!header || REQUIRED.some((c) => !header.includes(c))) throw new NotATradeRepublicExport();
  const col = (name: string) => header.indexOf(name);
  const clean: string[][] = [];
  let unreadable = 0;
  for (const row of rows) {
    // Cells may have shifted, so we can't tell which are personal: keep nothing of it.
    if (row.length !== header.length) { unreadable += 1; continue; }
    const hasIsin = (row[col('symbol')] ?? '').trim() !== '';
    clean.push(row.map((cell, i) => {
      const name = header[i] ?? '';
      if (!KEPT.has(name)) return '';
      if (name === 'name') return hasIsin ? cell : '';
      if (name === 'description') return [PLAN, MANUAL].find((p) => cell.startsWith(p)) ?? '';
      return cell;
    }));
  }
  return {
    csv: Papa.unparse([header, ...clean], { quotes: true }),
    unreadable,
    unknownColumns: header.filter((c) => c !== '' && !KEPT.has(c) && !PERSONAL.has(c)),
  };
}

const hint = (description: string): OrderHint =>
  description === PLAN ? 'plan' : description === MANUAL ? 'manual' : 'unknown';

function toTx(m: Movement): Tx {
  const base: TxBase = {
    id: m.id, at: m.datetime.toISOString(), date: m.raw.date,
    amount: dec(m.amount?.value ?? 0), fee: dec(m.fee?.value ?? 0), tax: dec(m.tax?.value ?? 0),
  };
  const isin = m.raw.symbol || null;
  const unclassified = (): Tx => ({
    ...base, kind: 'unclassified', category: m.raw.category, type: m.raw.type, assetClass: m.raw.asset_class,
    isin, name: m.raw.name, shares: m.raw.shares === '' ? null : dec(m.raw.shares),
  });
  if (m.raw.currency !== 'EUR' && m.raw.currency !== '') return unclassified();
  switch (m.kind) {
    case 'buy':
    case 'sell':
      // A bond's amount hides accrued interest in the price: not supported yet, so ask.
      if (m.assetClass === 'BOND' || m.isin === '' || dec(m.shares).isZero()) return unclassified();
      return {
        ...base, kind: m.kind, isin: m.isin, name: m.name, assetClass: m.assetClass,
        shares: dec(m.shares).abs(), price: dec(m.price.value), hint: hint(m.description),
      };
    case 'transfer':
    case 'direct-debit':
    case 'top-up':
      return { ...base, kind: 'transfer' };
    case 'card':
      return { ...base, kind: 'card' };
    case 'interest':
      return { ...base, kind: 'interest' };
    case 'dividend':
      return { ...base, kind: 'dividend', isin: m.isin, name: m.name };
    case 'saveback':
      return { ...base, kind: 'saveback', isin: m.isin };
    default:
      if (m.raw.category === 'CASH' && isin === null) {
        if (m.raw.type === 'REFERRAL') return { ...base, kind: 'bonus' };
        if (m.raw.type === 'CARD_ORDERING_FEE') return { ...base, kind: 'account-cost' };
        if (m.raw.type.startsWith('TRANSFER_')) return { ...base, kind: 'transfer' };
      }
      return unclassified();
  }
}

export interface ParsedExport { txs: Tx[]; attention: Attention[] }

const warning = (code: Attention['code'], key: string, txIds: string[], detail: Record<string, string> = {}): Attention =>
  ({ code, key, txIds, options: [], detail });

/** One CSV file to clean transactions. Nothing personal is in the result. */
export function parseExport(csv: string): ParsedExport {
  const cleaned = removePersonalFields(csv);
  const { movements, issues } = parseTransactionsCsv(cleaned.csv);
  const attention: Attention[] = cleaned.unknownColumns.map((c) => warning('unknown-column', `column:${c}`, [], { column: c }));
  if (cleaned.unreadable > 0) {
    attention.push(warning('unreadable-row', 'unreadable:shape', [], { rows: String(cleaned.unreadable) }));
  }
  for (const issue of issues) {
    const rows = (Array.isArray(issue.raw) ? issue.raw : [issue.raw]) as { transaction_id?: string }[];
    const id = rows[0]?.transaction_id ?? '';
    if (issue.code === 'duplicate-id') attention.push(warning('id-conflict', `conflict:${id}`, [id]));
    if (issue.code === 'invalid-row' || issue.code === 'malformed-csv') {
      attention.push(warning('unreadable-row', `unreadable:${id || issue.line}`, id ? [id] : [], { line: String(issue.line) }));
    }
  }
  const txs: Tx[] = [];
  for (const m of movements) {
    if (m.id === '' || !/^\d{4}-\d{2}-\d{2}$/.test(m.raw.date)) {
      attention.push(warning('unreadable-row', `unreadable:${m.id || m.datetime.toISOString()}`, m.id ? [m.id] : []));
      continue;
    }
    const tx = toTx(m);
    if ((tx.kind === 'buy' || tx.kind === 'sell')
      && cents(tx.shares.times(tx.price)).minus(tx.amount.abs()).abs().gt('0.02')) {
      attention.push(warning('price-mismatch', `price:${tx.id}`, [tx.id]));
    }
    txs.push(tx);
  }
  return { txs, attention };
}

/** The order of the fields does not matter: a restored backup can have another one. */
const fingerprint = (tx: Tx) => JSON.stringify(Object.entries(tx).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Adds a new export to what is already there. Overlapping exports are safe. */
export function mergeExports(...parts: ParsedExport[]): ParsedExport & { duplicates: number } {
  const byId = new Map<string, Tx>();
  const attention = new Map<string, Attention>();
  let duplicates = 0;
  for (const part of parts) {
    for (const a of part.attention) attention.set(a.key, a);
    for (const tx of part.txs) {
      const known = byId.get(tx.id);
      if (!known) byId.set(tx.id, tx);
      else if (fingerprint(known) === fingerprint(tx)) duplicates += 1;
      // Keep the first version and tell the user.
      else attention.set(`conflict:${tx.id}`, warning('id-conflict', `conflict:${tx.id}`, [tx.id]));
    }
  }
  return { txs: [...byId.values()], attention: [...attention.values()], duplicates };
}
