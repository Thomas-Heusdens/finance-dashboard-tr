import { snapshot } from './snapshot.ts';
import type { Holding, Snapshot } from './snapshot.ts';
import type { TaxModule } from './tax.ts';
import { cashEffect } from './types.ts';
import type { Ledger, Maybe, PriceLookup, Tx } from './types.ts';
import { Decimal, dec } from '../money.ts';

const DAY = 86_400_000;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;
export const dayBefore = (day: string) => new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);

export interface Flow { date: string; amount: Decimal }

/**
 * Yearly rate (XIRR): the rate at which all money in and out adds up to zero.
 * Only the search uses normal numbers; it is a rate, not an amount of money.
 */
export function yearlyRate(flows: Flow[]): Maybe {
  const first = flows.map((f) => f.date).sort()[0];
  if (!first) return { ok: false, reason: 'no-transactions' };
  const points = flows.map((f) => ({ t: days(first, f.date) / 365, v: f.amount.toNumber() }));
  if (!points.some((p) => p.v < 0) || !points.some((p) => p.v > 0)) return { ok: false, reason: 'no-rate' };
  const worth = (rate: number) => points.reduce((s, p) => s + p.v / (1 + rate) ** p.t, 0);
  let low = -0.9999;
  let high = 1;
  while (worth(low) * worth(high) > 0 && high < 1e6) high *= 2;
  if (worth(low) * worth(high) > 0) return { ok: false, reason: 'no-rate' };
  for (let i = 0; i < 200 && high - low > 1e-10; i += 1) {
    const middle = (low + high) / 2;
    if (worth(low) * worth(middle) <= 0) high = middle; else low = middle;
  }
  return { ok: true, value: dec(((low + high) / 2).toFixed(6)) };
}

/** Yearly rate of one holding, only once it is at least a year old. */
export function holdingYearlyRate(ledger: Ledger, holding: Holding, day: string): Maybe {
  if (days(holding.firstPurchase, day) < 365) return { ok: false, reason: 'younger-than-a-year' };
  if (!holding.value.ok) return holding.value;
  const mine = (t: Tx) => (t.kind === 'buy' || t.kind === 'sell' || t.kind === 'dividend') && t.isin === holding.isin;
  const flows = ledger.txs.filter((t) => t.date <= day && mine(t)).map((t) => ({ date: t.date, amount: cashEffect(t) }));
  return yearlyRate([...flows, { date: day, amount: holding.value.value }]);
}

export interface PeriodGain {
  from: string;
  to: string;
  total: Maybe;
  beforeCosts: Maybe;
  holdings: Map<string, Maybe>;
  start: Snapshot;
  end: Snapshot;
}

const minus = (a: Maybe, b: Maybe): Maybe => (!a.ok ? a : !b.ok ? b : { ok: true, value: a.value.minus(b.value) });

/**
 * Gain between two days, both included. Total gain at the end minus total gain the evening before the start:
 * the same as end value - start value - net money added.
 */
export function periodGain(ledger: Ledger, prices: PriceLookup, from: string, to: string, tax: TaxModule | null): PeriodGain {
  const start = snapshot(ledger, prices, dayBefore(from), tax);
  const end = snapshot(ledger, prices, to, tax);
  const zero: Maybe = { ok: true, value: dec(0) };
  return {
    from, to, start, end,
    total: minus(end.totals.totalGain, start.totals.totalGain),
    beforeCosts: minus(end.totals.gainBeforeCosts, start.totals.gainBeforeCosts),
    holdings: new Map(end.holdings.map((h) => [
      h.isin, minus(h.gainAfterCosts, start.holdings.find((s) => s.isin === h.isin)?.gainAfterCosts ?? zero),
    ])),
  };
}
