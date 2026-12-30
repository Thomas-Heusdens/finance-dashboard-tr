import type { Ledger, Maybe, OrderSource, Trade } from '../../engine/types.ts';
import { Decimal, ZERO, sum } from '../../money.ts';
import { yes } from './overview.ts';
import type { HoldingRow, Line, Overview } from './overview.ts';

/** One security in a sum, such as the fees of one fund. */
export interface Part { isin: string; name: string; amount: Decimal; count: number }
export type PaidWith = Exclude<OrderSource, 'saveback' | 'gift'>;
const PAID_WITH: PaidWith[] = ['manual', 'plan', 'roundup', 'unknown'];

/** What the views of Insights show behind the totals of the overview: the same totals, split per security or payment. */
export function insights(ledger: Ledger, data: Overview) {
  const { from, to } = data.days ?? { from: '', to: data.today };
  const inside = (day: string) => day >= from && day <= to;
  const names = new Map(data.now.holdings.map((h) => [h.isin, h.name]));
  const txs = ledger.txs.filter((t) => inside(t.date));
  const trades = txs.filter((t): t is Trade => t.kind === 'buy' || t.kind === 'sell');
  const byId = new Map(ledger.txs.map((t) => [t.id, t]));

  const split = (rows: { isin: string; amount: Decimal }[]): Part[] => {
    const parts = new Map<string, Part>();
    for (const { isin, amount } of rows) {
      const old = parts.get(isin) ?? { isin, name: names.get(isin) ?? isin, amount: ZERO, count: 0 };
      parts.set(isin, { ...old, amount: old.amount.plus(amount), count: old.count + 1 });
    }
    return [...parts.values()].filter((p) => !p.amount.isZero()).sort((a, b) => b.amount.abs().cmp(a.amount.abs()));
  };

  // Buying the same thing back is not new money. It counts from the day on which both orders are there, as in the engine.
  const again = ledger.rebuys.flatMap((r) => {
    const [sold, bought] = [byId.get(r.sellId), byId.get(r.buyId)];
    const day = sold && bought ? (sold.date > bought.date ? sold.date : bought.date) : null;
    return day && inside(day) ? [{ isin: r.isin, buyId: r.buyId, amount: Decimal.min(r.cost, r.proceeds).neg() }] : [];
  });
  const sourceOf = (id: string): OrderSource => ledger.sources.get(id) ?? 'unknown';
  const mine = trades.filter((t) => t.kind === 'buy' && sourceOf(t.id) !== 'saveback' && sourceOf(t.id) !== 'gift');
  const own = PAID_WITH.map((source) => {
    const bought = split(mine.filter((t) => sourceOf(t.id) === source).map((t) => ({ isin: t.isin, amount: t.amount.neg() })));
    const back = sum(again.filter((r) => { const s = sourceOf(r.buyId); return s === source || (source === 'manual' && (s === 'saveback' || s === 'gift')); }).map((r) => r.amount));
    return { source, bought, back, total: sum(bought.map((p) => p.amount)).plus(back) };
  }).filter((x) => x.bought.length > 0 || !x.back.isZero());

  return {
    own,
    fees: split(trades.map((t) => ({ isin: t.isin, amount: t.fee.neg() }))),
    purchaseTaxes: split(trades.filter((t) => t.kind === 'buy').map((t) => ({ isin: t.isin, amount: t.tax.neg() }))),
    dividends: txs.filter((t) => t.kind === 'dividend'),
    interest: txs.filter((t) => t.kind === 'interest'),
    refunds: ledger.refunds.filter((r) => inside(r.date)),
    /** What prices did to each investment, before costs. Together this is the market gain. */
    market: [...data.holdings, ...data.closed].map((h) => ({ isin: h.isin, name: h.name, gain: h.beforeCosts.gain }))
      .sort((a, b) => amountOf(b.gain).cmp(amountOf(a.gain))),
  };
}
export type Insights = ReturnType<typeof insights>;
const amountOf = (m: Maybe) => (m.ok ? m.value : ZERO);

/** The lines of the gain in two groups. A loss on the market stands with the costs, because it lowered the gain. */
export function sides(lines: Line[]) {
  const below = (l: Line) => (l.value.ok && !l.value.value.isZero() ? l.value.value.lt(0) : l.key.startsWith('minus'));
  const total = (group: Line[]): Maybe => {
    const missing = group.find((l) => !l.value.ok);
    return missing ? missing.value : yes(sum(group.map((l) => amountOf(l.value))));
  };
  const [added, cost] = [lines.filter((l) => !below(l)), lines.filter(below)];
  return { added, cost, addedTotal: total(added), costTotal: total(cost) };
}

export interface Share { isin: string; share: Decimal | null }
/** Six parts at most: with more holdings, the five largest and "other". Null when a price is missing. */
export const PARTS = 6;
export function shares(holdings: HoldingRow[]) {
  const known = holdings.every((h) => h.value.ok);
  const total = known ? sum(holdings.map((h) => amountOf(h.value))) : ZERO;
  const rows = holdings.map((h): Share => ({ isin: h.isin, share: total.gt(0) ? amountOf(h.value).div(total) : null }));
  if (total.lte(0)) return { rows, parts: [] };
  const own = rows.length > PARTS ? PARTS - 1 : rows.length;
  const parts = rows.slice(0, own).map((r) => ({ key: r.isin, of: [r.isin], share: r.share ?? ZERO }));
  const rest = rows.slice(own);
  if (rest.length > 0) parts.push({ key: 'other', of: rest.map((r) => r.isin), share: sum(rest.map((r) => r.share ?? ZERO)) });
  return { rows, parts: parts.filter((p) => p.share.gt(0)) };
}
