import { history } from '../../engine/history.ts';
import { dayBefore } from '../../engine/returns.ts';
import { snapshot } from '../../engine/snapshot.ts';
import type { Snapshot } from '../../engine/snapshot.ts';
import type { Ledger, Maybe, PriceLookup } from '../../engine/types.ts';
import { ZERO, sum } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { belgium } from '../../tax/be/index.ts';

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
function sums(end: Snapshot, start: Snapshot | null) {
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
        line('explain.reused', purchases.minus(giftPurchases).minus(own).neg()),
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
  ].map((l: Line) => (l.parts?.length === 0 ? { key: l.key, value: l.value } : l));
  const added = cut((x) => x.totalPaid);
  const gain = maybe((x) => x.totalGain);
  // How the percentage of a period was calculated. Null: since the first purchase, which has its own sentence.
  const share = s ? {
    start: s.portfolioValue, added,
    pct: periodPct(gain, s.portfolioValue, added, purchases.minus(giftPurchases).minus(own), cut((x) => x.proceeds)),
  } : null;
  return { went, earned, paid: yes(added), gain, share, otherCosts: cut((x) => x.otherAccountCosts) };
}

/**
 * Percentage for a period: gain / (value at the start + money added). Money added includes order fees and purchase taxes.
 * `reused` was paid with sale money. If the sales of this period don't cover it, money of an older sale came back in. That
 * money is in neither the value at the start nor the money added, so a percentage would be far too high: none is given.
 */
export function periodPct(gain: Maybe, startValue: Maybe, added: Decimal, reused: Decimal, sold: Decimal): Maybe {
  if (!gain.ok) return gain;
  if (!startValue.ok) return startValue;
  if (reused.gt(sold)) return { ok: false, reason: 'older-sale-money' };
  const base = startValue.value.plus(added);
  return base.gt(0) ? yes(gain.value.div(base)) : { ok: false, reason: 'nothing-paid' };
}

/** Everything the Overview shows. */
export function overview(ledger: Ledger, prices: PriceLookup, today: string, period: Period = { kind: 'all' }) {
  const tax = belgium(prices);
  const now = snapshot(ledger, prices, today, tax);
  const since = now.holdings.map((h) => h.firstPurchase).filter(Boolean).sort()[0] ?? null;
  const days = daysOf(period, today);
  const end = days && days.to !== today ? snapshot(ledger, prices, days.to, tax) : now;
  const start = days ? snapshot(ledger, prices, dayBefore(days.from), tax) : null;
  const rows = end.holdings.map((h) => {
    const before = start?.holdings.find((x) => x.isin === h.isin);
    const cut = (pick: (x: typeof h) => Decimal) => pick(h).minus(before ? pick(before) : ZERO);
    const gain = before ? less(h.gainAfterCosts, before.gainAfterCosts) : h.gainAfterCosts;
    return {
      ...h, gain,
      gainPct: days ? periodPct(
        gain, before?.value ?? yes(ZERO), cut((x) => x.purchaseBase.plus(x.orderFees).plus(x.purchaseTaxes)),
        cut((x) => x.purchases.minus(x.purchaseBase)), cut((x) => x.proceeds),
      ) : h.gainAfterCostsPct,
      soldBefore: h.closed && before?.closed === true,
    };
  });
  const open = rows.filter((h) => !h.closed)
    .sort((a, b) => (b.value.ok ? b.value.value : ZERO).cmp(a.value.ok ? a.value.value : ZERO));
  const priceDates = now.holdings.map((h) => h.priceDate).filter((d) => d !== null).sort();
  const priceDate = priceDates.at(-1) ?? null;
  const chartEnd = end === now ? priceDate ?? today : end.day;
  const chartStart = since && days && days.from > since ? days.from : since;
  return {
    today, since, priceDate, days, now, ...sums(end, start),
    exchanges: [...new Set(now.holdings.map((h) => h.exchange).filter((e) => e !== null))],
    withoutPrice: now.holdings.filter((h) => !h.value.ok),
    holdings: open, closed: rows.filter((h) => h.closed && !h.soldBefore),
    history: chartStart && chartStart <= chartEnd ? history(ledger, prices, chartStart, chartEnd) : [],
  };
}
export type Overview = ReturnType<typeof overview>;
export type HoldingRow = Overview['holdings'][number];
