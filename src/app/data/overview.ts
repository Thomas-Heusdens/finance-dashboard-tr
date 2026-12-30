import { history } from '../../engine/history.ts';
import { dayBefore } from '../../engine/returns.ts';
import { snapshot } from '../../engine/snapshot.ts';
import type { Snapshot } from '../../engine/snapshot.ts';
import type { TaxModule } from '../../engine/tax.ts';
import type { Ledger, Maybe, PriceLookup } from '../../engine/types.ts';
import { Decimal, ZERO, sum } from '../../money.ts';

export const yes = (value: Decimal): Maybe => ({ ok: true, value });
export const less = (a: Maybe, b: Maybe): Maybe => (!a.ok ? a : !b.ok ? b : yes(a.value.minus(b.value)));

/** One line of a sum. `parts` explain how it was calculated, `note` is a translation key. */
export interface Line {
  key: string; value: Maybe; parts?: Line[]; note?: string;
  /** Already counted in the line above it. */
  within?: boolean;
}

export const line = (key: string, value: Decimal): Line => ({ key, value: yes(value) });
export const present = (lines: Line[]) => lines.filter((l) => !l.value.ok || !l.value.value.isZero());

export type Period = { kind: 'all' | 'year' | 'months12' | 'month' } | { kind: 'custom'; from: string; to: string };

/** First and last day of a period. Null: since the first purchase. */
export function daysOf(period: Period, today: string): { from: string; to: string } | null {
  switch (period.kind) {
    case 'all': return null;
    case 'year': return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'month': return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'months12': {
      const year = Number(today.slice(0, 4)) - 1;
      const from = `${year}${today.slice(4)}`;
      // 29 February does not exist in most years: use 28 February.
      return { from: Number.isNaN(Date.parse(from)) || new Date(from).toISOString().slice(0, 10) !== from ? `${year}-02-28` : from, to: today };
    }
    case 'custom': return { from: period.from, to: period.to < today ? period.to : today };
  }
}

/** The two sums. For a period, every line is its total at the end minus its total the evening before the start. */
function sums(end: Snapshot, start: Snapshot | null, older: Decimal) {
  const t = end.totals;
  const s = start?.totals;
  const cut = (pick: (x: typeof t) => Decimal) => pick(t).minus(s ? pick(s) : ZERO);
  const maybe = (pick: (x: typeof t) => Maybe) => (s ? less(pick(t), pick(s)) : pick(t));
  const giftsOf = (x: Snapshot | null) => sum((x?.holdings ?? []).map((h) => (h.bySource.saveback ?? ZERO).plus(h.bySource.gift ?? ZERO)));
  const purchases = cut((x) => x.purchases);
  const giftPurchases = giftsOf(end).minus(giftsOf(start));
  const own = cut((x) => x.ownMoney);
  const startValue: Line[] = s ? present([{ key: 'explain.valueStart', value: less(yes(ZERO), s.portfolioValue) }]) : [];
  const kinds = [...new Set([...Object.keys(t.taxes), ...Object.keys(s?.taxes ?? {})])] as (keyof typeof t.taxes)[];

  const went: Line[] = [
    {
      key: 'own', value: yes(own), note: 'explain.ownNote',
      parts: [line('explain.purchases', purchases), ...present([
        line('explain.giftPurchases', giftPurchases.neg()),
        line('explain.reused', cut((x) => x.rebought).neg()),
      ])],
    },
    ...present([line('roundUp', cut((x) => x.roundUp))]).map((l) => ({ ...l, within: true })),
    line('fees', cut((x) => x.orderFees)),
    line('purchaseTaxes', cut((x) => x.purchaseTaxes)),
  ];
  const earned: Line[] = [
    {
      key: 'market', value: maybe((x) => x.marketGain), note: 'explain.marketNote',
      parts: [
        { key: s ? 'explain.valueEnd' : 'explain.valueNow', value: t.portfolioValue }, ...startValue,
        ...present([line('explain.sales', cut((x) => x.proceeds))]), line('explain.purchases', purchases.neg()),
      ],
    },
    { key: 'gifts', value: yes(cut((x) => x.gifts)), parts: present([line('explain.saveback', cut((x) => x.saveback)), line('explain.otherGifts', cut((x) => x.otherGifts))]) },
    line('dividends', cut((x) => x.dividends)),
    line('interest', cut((x) => x.interest)),
    line('minusFees', cut((x) => x.orderFees).neg()),
    {
      key: 'minusTaxes', value: yes(cut((x) => x.allTaxes).neg()), note: 'explain.taxNote',
      parts: present(kinds.map((kind) => line(`tax.${kind}`, cut((x) => x.taxes[kind] ?? ZERO).neg()))),
    },
    ...present([line('taxRefund', cut((x) => x.taxRefunds))]),
  ].map((l: Line) => (l.parts?.length === 0 ? { key: l.key, value: l.value } : l));
  const added = cut((x) => x.totalPaid);
  const gain = maybe((x) => x.totalGain);
  // How the percentage of a period was calculated. Null: since the first purchase, which has its own sentence.
  const share = s ? {
    start: s.portfolioValue, added: added.plus(older), older, pct: periodPct(gain, s.portfolioValue, added.plus(older)),
  } : null;
  // What came back from sales, without the money that bought the same thing back.
  const back = cut((x) => x.proceeds.minus(x.rebought));
  return { went, earned, paid: yes(added), gain, share, back, otherCosts: cut((x) => x.otherAccountCosts) };
}

/**
 * Percentage for a period: gain / (value at the start + money added). Money added includes order fees and purchase taxes.
 * Something sold before the period and bought back in it counts as added too, only here (decided by the owner). It is not
 * in the value at the start, so without it the percentage would be far too high.
 */
export function periodPct(gain: Maybe, startValue: Maybe, added: Decimal): Maybe {
  if (!gain.ok) return gain;
  if (!startValue.ok) return startValue;
  const base = startValue.value.plus(added);
  return base.gt(0) ? yes(gain.value.div(base)) : { ok: false, reason: 'nothing-paid' };
}

/** Everything the Overview shows. */
export function overview(ledger: Ledger, prices: PriceLookup, today: string, tax: TaxModule | null, period: Period = { kind: 'all' }) {
  const now = snapshot(ledger, prices, today, tax);
  const since = now.holdings.map((h) => h.firstPurchase).filter(Boolean).sort()[0] ?? null;
  const days = daysOf(period, today);
  const end = days && days.to !== today ? snapshot(ledger, prices, days.to, tax) : now;
  const start = days ? snapshot(ledger, prices, dayBefore(days.from), tax) : null;
  const dates = new Map(ledger.txs.map((t) => [t.id, t.date]));
  /** Bought back in this period with the money of a sale before it. */
  const olderRebuys = (isin?: string) => sum(ledger.rebuys.filter((r) => days && (!isin || r.isin === isin)
    && (dates.get(r.sellId) ?? '') < days.from && (dates.get(r.buyId) ?? '') >= days.from && (dates.get(r.buyId) ?? '') <= days.to)
    .map((r) => Decimal.min(r.cost, r.proceeds)));
  const rows = end.holdings.map((h) => {
    const before = start?.holdings.find((x) => x.isin === h.isin);
    const cut = (pick: (x: typeof h) => Decimal) => pick(h).minus(before ? pick(before) : ZERO);
    const gain = before ? less(h.gainAfterCosts, before.gainAfterCosts) : h.gainAfterCosts;
    const gross = before ? less(h.gainBeforeCosts, before.gainBeforeCosts) : h.gainBeforeCosts;
    const bought = cut((x) => x.purchaseBase).plus(olderRebuys(h.isin));
    const costs = cut((x) => x.orderFees.plus(x.purchaseTaxes));
    const startValue = before?.value ?? yes(ZERO);
    return {
      ...h, gain,
      gainPct: days ? periodPct(gain, startValue, bought.plus(costs)) : h.gainAfterCostsPct,
      /** The same without fees and taxes, as brokers usually show it. */
      beforeCosts: { gain: gross, gainPct: days ? periodPct(gross, startValue, bought) : h.gainBeforeCostsPct },
      soldBefore: h.closed && before?.closed === true,
    };
  });
  const open = rows.filter((h) => !h.closed)
    .sort((a, b) => (b.value.ok ? b.value.value : ZERO).cmp(a.value.ok ? a.value.value : ZERO));
  const priceDates = now.holdings.map((h) => h.priceDate).filter((d) => d !== null).sort();
  const priceDate = priceDates.at(-1) ?? null;
  const priceTime = now.holdings.flatMap((h) => (h.priceDate === priceDate && h.priceTime ? [h.priceTime] : [])).sort().at(-1) ?? null;
  const chartEnd = end === now ? priceDate ?? today : end.day;
  const chartStart = since && days && days.from > since ? days.from : since;
  return {
    today, since, priceDate, priceTime, days, now, ...sums(end, start, olderRebuys()),
    exchanges: [...new Set(now.holdings.map((h) => h.exchange).filter((e) => e !== null))],
    withoutPrice: now.holdings.filter((h) => !h.value.ok),
    holdings: open, closed: rows.filter((h) => h.closed && !h.soldBefore),
    history: chartStart && chartStart <= chartEnd ? history(ledger, prices, chartStart, chartEnd) : [],
  };
}
export type Overview = ReturnType<typeof overview>;
export type HoldingRow = Overview['holdings'][number];
