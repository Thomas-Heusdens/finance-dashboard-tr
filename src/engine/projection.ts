import { cashEffect } from './types.ts';
import type { Ledger } from './types.ts';
import { Decimal, ZERO, cents, dec } from '../money.ts';

export interface Saving {
  /** Value of the investments today. */
  start: Decimal;
  /** Euros added at the end of every month. */
  monthly: Decimal;
  /** From this many years on, another monthly amount. */
  change?: { after: number; monthly: Decimal } | undefined;
  years: number;
}
/** After `year` full years. `added` is the new money only, without the value at the start. */
export interface ProjectionPoint { year: number; added: Decimal; value: Decimal }

/** What the same yearly return, every year, would do. A calculation, not a prediction. */
export function project({ start, monthly, change, years }: Saving, rate: Decimal): ProjectionPoint[] {
  const growth = rate.plus(1).pow(dec(1).div(12));
  const points: ProjectionPoint[] = [{ year: 0, added: ZERO, value: start }];
  let value = start;
  let added = ZERO;
  for (let year = 1; year <= years; year += 1) {
    const amount = change && year > change.after ? change.monthly : monthly;
    for (let m = 0; m < 12; m += 1) { value = value.times(growth).plus(amount); added = added.plus(amount); }
    points.push({ year, added, value });
  }
  return points;
}

/** What an amount in `years` years buys, in the prices of today. */
export const inTodaysMoney = (amount: Decimal, inflation: Decimal, years: number) => amount.div(inflation.plus(1).pow(years));

const dayBefore = (day: string) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const monthsLater = (month: string, n: number) => {
  const [y = 0, m = 1] = month.split('-').map(Number);
  const at = y * 12 + m - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
};

/**
 * New money that went into purchases until a day. Other than own money invested, this leaves out sale money that was
 * invested again: a look ahead must not expect that money every month. After a withdrawal or a card payment, no more
 * sale money can be left than there is cash.
 */
function newMoney(ledger: Ledger, day: string): Decimal {
  let [cash, fromSales, fresh] = [ZERO, ZERO, ZERO];
  for (const tx of ledger.txs) {
    if (tx.date > day) continue;
    cash = cash.plus(cashEffect(tx));
    if (tx.kind === 'sell') fromSales = fromSales.plus(tx.amount);
    else if (tx.kind === 'buy') {
      const source = ledger.sources.get(tx.id);
      if (source === 'saveback' || source === 'gift') continue;
      const used = Decimal.min(fromSales, tx.amount.neg());
      fromSales = fromSales.minus(used);
      fresh = fresh.plus(tx.amount.neg()).minus(used);
    } else if ((tx.kind === 'transfer' || tx.kind === 'card') && tx.amount.lt(0)) fromSales = Decimal.min(fromSales, Decimal.max(cash, ZERO));
  }
  return fresh;
}

/**
 * New money invested per month: the average of the last 12 full months, or of fewer when the history is shorter.
 * `asOf` is the day of the file. `full` is false when there is no full month yet: then it is the money so far.
 */
export function averageMonthly(ledger: Ledger, asOf: string): { amount: Decimal; months: number; full: boolean } | null {
  const first = ledger.txs.filter((t) => t.kind === 'buy' && t.date <= asOf).map((t) => t.date.slice(0, 7)).sort()[0];
  if (!first) return null;
  const now = asOf.slice(0, 7);
  if (first === now) return { amount: cents(newMoney(ledger, asOf)), months: 1, full: false };
  const yearAgo = monthsLater(now, -12);
  const from = yearAgo > first ? yearAgo : first;
  let months = 0;
  for (let m = from; m < now; m = monthsLater(m, 1)) months += 1;
  const own = newMoney(ledger, dayBefore(`${now}-01`)).minus(newMoney(ledger, dayBefore(`${from}-01`)));
  return { amount: cents(Decimal.max(own, ZERO).div(months)), months, full: true };
}
