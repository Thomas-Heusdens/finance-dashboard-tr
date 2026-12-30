import { history } from '../../engine/history.ts';
import { dayBefore } from '../../engine/returns.ts';
import type { Ledger, PriceLookup, Tx } from '../../engine/types.ts';
import { ZERO } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { daysOf } from './overview.ts';
import type { Period } from './overview.ts';
import type { HoldingDetail } from './holding.ts';

/** The four buttons, and what is behind the calendar. */
export type Span = 'week' | 'month1' | 'months12' | 'all' | 'month' | 'year' | 'custom';
export const SPANS = ['week', 'month1', 'months12', 'all'] as const;

const DAY = 86_400_000;
const shift = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

/** The same day one month earlier, or the last day of that month when it is shorter. */
function monthBefore(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1, 0));
  return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(date, last.getUTCDate()))).toISOString().slice(0, 10);
}

/** A period starts on the evening before its first day: a week ago today is the starting value of 1W. */
export function periodOf(span: Exclude<Span, 'custom'>, today: string): Period {
  if (span === 'week') return { kind: 'custom', from: shift(today, -6), to: today };
  if (span === 'month1') return { kind: 'custom', from: shift(monthBefore(today), 1), to: today };
  return { kind: span };
}

export interface ChartPoint {
  day: string;
  /** Null when a price is missing: the chart leaves a gap. */
  value: Decimal | null;
  /** The value at which the gain of the period would be exactly zero. */
  even: Decimal | null;
}

/** The last weekday before a day. Closes only exist on weekdays: the value on a Sunday evening is that of Friday. */
function closeBefore(day: string): string {
  let before = dayBefore(day);
  while ([0, 6].includes(new Date(before).getUTCDay())) before = dayBefore(before);
  return before;
}

/** What a transaction put into the investments, costs included. What they paid out is negative. The rest of the account is not part of it. */
function putIn(tx: Tx): Decimal {
  switch (tx.kind) {
    case 'buy': case 'sell': return tx.amount.plus(tx.fee).plus(tx.tax).neg();
    // A fee here is a cost of the account, as in the total gain.
    case 'dividend': case 'interest': case 'saveback': case 'bonus': return tx.amount.plus(tx.tax).neg();
    default: return ZERO;
  }
}

/**
 * The value at every close, with the break-even line. The space between them is the total gain of the period so far, after
 * all costs. So the break-even line steps up when money is added, and a purchase never looks like a gain.
 */
export function valueChart(ledger: Ledger, prices: PriceLookup, period: Period, since: string, priceDate: string | null, today: string): ChartPoint[] {
  const days = daysOf(period, today);
  const end = days?.to ?? today;
  const known = priceDate && priceDate < end ? priceDate : end;
  const before = days ? closeBefore(days.from) : null;
  const inside = before !== null && before >= since;
  const points = history(ledger, prices, inside && before ? before : since, known);
  // Something that happened after the last close, such as interest: show it on its own day.
  if (known < end && ledger.txs.some((t) => t.date > known && t.date <= end && !putIn(t).isZero())) points.push(...history(ledger, prices, end, end));
  const money = [...ledger.txs.map((t) => ({ date: t.date, amount: putIn(t) })), ...ledger.refunds.map((r) => ({ date: r.date, amount: r.amount.neg() }))]
    .sort((a, b) => a.date.localeCompare(b.date));
  let at = 0;
  let sum = ZERO;
  const until = (day: string) => { for (; at < money.length && (money[at]?.date ?? '') <= day; at += 1) sum = sum.plus(money[at]?.amount ?? ZERO); return sum; };
  let earlier: Decimal | null = inside ? null : ZERO;
  return points.map((p, i) => {
    const paid = until(p.day);
    if (i === 0 && inside && p.value) earlier = p.value.minus(paid);
    return { day: p.day, value: p.value, even: earlier && paid.plus(earlier) };
  });
}

/** The price of one holding with the average price paid, for the same period as on Home. */
export function priceChart(detail: Pick<HoldingDetail, 'points' | 'holding'>, period: Period, today: string): ChartPoint[] {
  const days = daysOf(period, today);
  const { averagePrice } = detail.holding;
  const even = averagePrice.ok ? averagePrice.value : null;
  const before = days ? closeBefore(days.from) : '';
  return detail.points.filter((p) => p.day >= before && p.day <= (days?.to ?? today)).map((p) => ({ day: p.day, value: p.price, even }));
}

/**
 * At most `most` points, by keeping the last close of each week or month. Every point that is left is a real close. The days
 * in `keep` always stay, such as the day of a purchase.
 */
export function fewer(points: ChartPoint[], most: number, keep: ReadonlySet<string> = new Set()): ChartPoint[] {
  const week = (day: string) => String(Math.floor((Date.parse(day) / DAY + 3) / 7));
  let kept = points;
  for (const group of [week, (day: string) => day.slice(0, 7), (day: string) => day.slice(0, 4)]) {
    if (kept.filter((p) => !keep.has(p.day)).length <= most) break;
    kept = points.filter((p, i) => i === 0 || i === points.length - 1 || keep.has(p.day) || group(p.day) !== group(points[i + 1]?.day ?? ''));
  }
  return kept;
}

/** Two letters for a holding. A real logo would have to come from another server. */
export function initials(name: string): string {
  const words = name.replace(/\(.*?\)/g, ' ').split(/[^\p{L}\p{N}&]+/u).filter(Boolean);
  const [first = '', second = ''] = words;
  const short = first.length > 2 && first === first.toUpperCase();
  return (short || !second ? first.slice(0, 2) : `${first[0] ?? ''}${second[0] ?? ''}`).toUpperCase() || '?';
}
