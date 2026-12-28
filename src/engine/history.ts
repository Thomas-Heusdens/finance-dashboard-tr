import { buildPosition } from './lots.ts';
import type { Ledger, PriceLookup, Trade } from './types.ts';
import { Decimal, ZERO, sum } from '../money.ts';

export interface HistoryPoint {
  day: string;
  /** Null when a price is missing that day: the chart leaves a gap instead of guessing. */
  value: Decimal | null;
  /** Real cost of the shares held that day. The space between the two lines is the gain on them. */
  cost: Decimal;
}

const DAY = 86_400_000;

/** Portfolio value and its cost at the end of every weekday. */
export function history(ledger: Ledger, prices: PriceLookup, from: string, to: string): HistoryPoint[] {
  const trades = ledger.txs.filter((t): t is Trade => t.kind === 'buy' || t.kind === 'sell');
  const tradeDay = new Map(trades.map((t) => [t.id, t.date]));
  const held = new Map<string, { shares: Decimal; cost: Decimal }>();
  const points: HistoryPoint[] = [];
  let previous = '';
  for (let time = Date.parse(from); time <= Date.parse(to); time += DAY) {
    const date = new Date(time);
    if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
    const day = date.toISOString().slice(0, 10);
    // Work out a security again only on days when it was traded.
    for (const isin of new Set(trades.filter((t) => t.date > previous && t.date <= day).map((t) => t.isin))) {
      const lots = buildPosition(
        trades.filter((t) => t.isin === isin && t.date <= day),
        ledger.rebuys.filter((r) => r.isin === isin && [r.sellId, r.buyId].every((id) => (tradeDay.get(id) ?? '9') <= day)),
      ).realLots;
      held.set(isin, { shares: sum(lots.map((l) => l.shares)), cost: sum(lots.map((l) => l.cost)) });
    }
    let value: Decimal | null = ZERO;
    for (const [isin, { shares }] of held) {
      if (shares.isZero()) continue;
      const price = prices(isin, day);
      value = price.ok && value ? value.plus(price.price.times(shares)) : null;
    }
    points.push({ day, value, cost: sum([...held.values()].map((h) => h.cost)) });
    previous = day;
  }
  return points;
}
