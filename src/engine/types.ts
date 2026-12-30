import type { Decimal } from '../money.ts';

/** Fields every transaction has. Amounts keep the sign of the file: money out is negative. */
export interface TxBase {
  id: string;
  /** Exact moment, ISO 8601. */
  at: string;
  /** Day as Trade Republic writes it, YYYY-MM-DD. */
  date: string;
  amount: Decimal;
  fee: Decimal;
  tax: Decimal;
}

export type OrderHint = 'plan' | 'manual' | 'unknown';

export interface Trade extends TxBase {
  kind: 'buy' | 'sell';
  isin: string;
  name: string;
  assetClass: string;
  /** Always positive. */
  shares: Decimal;
  price: Decimal;
  hint: OrderHint;
}

/** No counterparty: only date, amount and direction (the sign) are kept. */
export interface Transfer extends TxBase { kind: 'transfer' }
export interface CardSpending extends TxBase { kind: 'card' }
export interface Interest extends TxBase { kind: 'interest' }
export interface Dividend extends TxBase { kind: 'dividend'; isin: string; name: string }
export interface Saveback extends TxBase { kind: 'saveback'; isin: string | null }
/** Money given by Trade Republic, for example the credit behind a gifted stock. */
export interface Bonus extends TxBase { kind: 'bonus' }
/** Costs of the account itself, such as ordering the card. */
export interface AccountCost extends TxBase { kind: 'account-cost' }
/** A row the app does not understand yet. Its cash still counts in the balance. */
export interface Unclassified extends TxBase {
  kind: 'unclassified';
  category: string;
  type: string;
  assetClass: string;
  isin: string | null;
  name: string;
  shares: Decimal | null;
}

export type Tx =
  | Trade | Transfer | CardSpending | Interest | Dividend | Saveback | Bonus | AccountCost | Unclassified;

/** Money that moved in the account because of this row. */
export const cashEffect = (tx: TxBase): Decimal => tx.amount.plus(tx.fee).plus(tx.tax);

/** Codes, not sentences: the interface translates them. */
export type AttentionCode =
  | 'unknown-row' | 'unreadable-row' | 'id-conflict' | 'unknown-column'
  | 'order-source' | 'gift-match' | 'saveback-match' | 'rebuy' | 'tax-unexplained'
  | 'price-mismatch' | 'sold-more-than-bought' | 'negative-cash';

export interface Attention {
  code: AttentionCode;
  /** Stable key, so an answer is remembered after the next import. */
  key: string;
  txIds: string[];
  /** Possible answers. Empty means it is a warning, not a question. */
  options: string[];
  detail: Record<string, string>;
}

export type RowMeaning =
  | 'deposit-or-withdrawal' | 'card-spending' | 'interest' | 'gift' | 'account-cost' | 'gifted-shares';

export type OrderSource = 'manual' | 'plan' | 'roundup' | 'saveback' | 'gift' | 'unknown';

/** What the user answered. Stored on the device and used again after every import. */
export interface Answers {
  rows?: Record<string, { as: RowMeaning; value?: string }>;
  orders?: Record<string, 'manual' | 'plan' | 'roundup'>;
  /** Saveback or bonus id -> the purchase it paid for, or null for none. */
  gifts?: Record<string, string | null>;
  /** Key of the pair -> is it a rebuy? */
  rebuys?: Record<string, boolean>;
  /** Tax year -> withheld tax that the tax office paid back, outside this account. */
  refunds?: Record<string, { amount: string; date: string }>;
}

/** The part of a sale that was bought back. */
export interface Rebuy {
  key: string;
  isin: string;
  sellId: string;
  buyId: string;
  shares: Decimal;
  /** Sale money and purchase money of exactly those shares, before costs. */
  proceeds: Decimal;
  cost: Decimal;
}

/** Withheld tax paid back by the tax office. It never passes through the account, so it is not a transaction. */
export interface Refund { year: number; date: string; amount: Decimal }

/** Everything the calculations need, in time order. */
export interface Ledger {
  txs: Tx[];
  refunds: Refund[];
  sources: Map<string, OrderSource>;
  rebuys: Rebuy[];
  attention: Attention[];
}

export type Price =
  | { ok: true; price: Decimal; date: string; exchange: string; time?: string }
  | { ok: false; reason: string };
/** Latest known price in euros on or before a day. With a time: that day was not over yet. */
export type PriceLookup = (isin: string, day: string) => Price;

/** A number, or the reason why there is none. Never a guess. */
export type Maybe = { ok: true; value: Decimal } | { ok: false; reason: string };
