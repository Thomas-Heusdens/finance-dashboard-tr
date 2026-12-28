import { holdingYearlyRate } from '../../engine/returns.ts';
import { snapshot } from '../../engine/snapshot.ts';
import type { TaxModule } from '../../engine/tax.ts';
import type { Ledger, PriceLookup, Trade } from '../../engine/types.ts';
import { ZERO, sum } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { line, present } from './overview.ts';
import type { Line } from './overview.ts';

const DAY = 86_400_000;

/** Everything the page of one security shows. Null: it is not in the file. */
export function holdingDetail(ledger: Ledger, prices: PriceLookup, today: string, tax: TaxModule | null, isin: string) {
  const s = snapshot(ledger, prices, today, tax);
  const h = s.holdings.find((x) => x.isin === isin);
  if (!h) return null;
  const mine = ledger.txs.filter((t) => 'isin' in t && t.isin === isin && t.date <= today);
  const trades = mine.filter((t): t is Trade => t.kind === 'buy' || t.kind === 'sell');
  const gain: Line[] = [
    { key: 'explain.valueNow', value: h.value },
    ...present([line('explain.sales', h.proceeds)]),
    line('explain.purchases', h.purchases.neg()),
  ];
  const costs: Line[] = [
    line('minusFees', h.orderFees.neg()),
    ...present(Object.entries(h.taxes).map(([kind, amount]) => line(`tax.${kind}`, (amount ?? ZERO).neg()))),
  ];
  const sources = (['manual', 'plan', 'roundup', 'saveback', 'gift', 'unknown'] as const)
    .flatMap((source) => { const amount = h.bySource[source]; return amount ? [{ source, amount }] : []; });

  const points: { day: string; price: Decimal | null }[] = [];
  const last = h.closed ? trades.at(-1)?.date ?? today : h.priceDate ?? today;
  for (let time = Date.parse(h.firstPurchase); time <= Date.parse(last); time += DAY) {
    const date = new Date(time);
    if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
    const day = date.toISOString().slice(0, 10);
    const p = prices(isin, day);
    points.push({ day, price: p.ok ? p.price : null });
  }
  const byId = new Map(trades.map((t) => [t.id, t]));
  return {
    holding: h, gain, costs, sources, points, trades,
    transactions: [...mine].reverse(),
    dividends: sum([h.dividends, h.dividendTax.neg()]),
    yearly: holdingYearlyRate(ledger, h, today),
    rebuys: s.rebuys.filter((r) => r.rebuy.isin === isin)
      .flatMap((r) => { const sell = byId.get(r.rebuy.sellId); const buy = byId.get(r.rebuy.buyId); return sell && buy ? [{ ...r, sell, buy }] : []; }),
    attention: s.attention.filter((a) => a.txIds.some((id) => mine.some((t) => t.id === id))),
  };
}
export type HoldingDetail = NonNullable<ReturnType<typeof holdingDetail>>;
