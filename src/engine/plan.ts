import type { Holding } from './snapshot.ts';
import type { Ledger, Trade } from './types.ts';
import { Decimal, ZERO, cents, sum } from '../money.ts';

export interface Target { isin: string; name: string; /** Euros per month. */ amount: Decimal }

/**
 * Splits new money so the values get as close to the target as possible without selling: the funds that are
 * furthest behind are filled first, up to the same level. The parts always add up to `amount`, to the cent.
 */
export function splitNewMoney(values: Decimal[], targets: Decimal[], amount: Decimal): Decimal[] {
  const total = sum(targets);
  if (total.lte(0) || amount.lte(0)) return targets.map(() => ZERO);
  // Level = value / target. Raise the lowest levels together until the money is used.
  const order = targets.map((t, i) => ({ i, t, v: values[i] ?? ZERO })).filter((x) => x.t.gt(0)).sort((a, b) => a.v.div(a.t).cmp(b.v.div(b.t)));
  let level = ZERO;
  let v = ZERO;
  let t = ZERO;
  for (const [n, x] of order.entries()) {
    v = v.plus(x.v); t = t.plus(x.t);
    level = amount.plus(v).div(t);
    const next = order[n + 1];
    if (!next || level.lte(next.v.div(next.t))) break;
  }
  const exact = targets.map((target, i) => Decimal.max(target.times(level).minus(values[i] ?? ZERO), ZERO));
  // Round down, then give the missing cents to the largest remainders.
  const parts = exact.map((e) => e.toDecimalPlaces(2, Decimal.ROUND_DOWN));
  let missing = cents(amount).minus(sum(parts)).times(100).round().toNumber();
  const byRest = exact.map((e, i) => ({ i, rest: e.minus(parts[i] ?? ZERO) })).filter((x) => exact[x.i]?.gt(0)).sort((a, b) => b.rest.cmp(a.rest));
  for (let n = 0; missing > 0 && byRest.length > 0; n += 1, missing -= 1) {
    const { i } = byRest[n % byRest.length] ?? { i: 0 };
    parts[i] = (parts[i] ?? ZERO).plus('0.01');
  }
  return parts;
}

/** How the value is split now, and where new money should go. Null values: a price is missing. */
export function allocation(holdings: Holding[], targets: Target[], amount: Decimal) {
  const held = new Map(holdings.map((h) => [h.isin, h]));
  const wanted = sum(targets.map((t) => t.amount));
  const values = targets.map((t) => { const h = held.get(t.isin); return !h ? ZERO : h.value.ok ? h.value.value : null; });
  const missing = targets.filter((_, i) => values[i] === null).map((t) => held.get(t.isin)?.name ?? t.name);
  const known = missing.length === 0;
  const total = known ? sum(values.map((v) => v ?? ZERO)) : null;
  const next = known ? splitNewMoney(values.map((v) => v ?? ZERO), targets.map((t) => t.amount), amount) : null;
  const share = (part: Decimal, whole: Decimal) => (whole.gt(0) ? part.div(whole) : null);
  return {
    missing, total,
    rows: targets.map((t, i) => {
      const value = values[i] ?? null;
      const add = next?.[i] ?? null;
      return {
        ...t, name: held.get(t.isin)?.name ?? t.name, value, add,
        actual: value && total ? share(value, total) : null, target: share(t.amount, wanted),
        after: value && add && total ? share(value.plus(add), total.plus(amount)) : null,
      };
    }),
  };
}

const monthOf = (day: string) => day.slice(0, 7);
export function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  let [y = 0, m = 1] = first.split('-').map(Number);
  for (let month = first; month <= last; month = `${y}-${String(m).padStart(2, '0')}`) {
    months.push(month);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return months;
}

/** Days after its usual day before a plan counts as missing: weekends, holidays and the time the file needs. */
const LATE = 5;

export type Rhythm = 'weekly' | 'twice' | 'monthly' | 'quarterly';
/** Longest normal time between two runs, in days. */
const PERIOD: Record<Rhythm, number> = { weekly: 7, twice: 17, monthly: 31, quarterly: 92 };
const rhythmOf = (gap: number): Rhythm => (gap <= 10 ? 'weekly' : gap <= 20 ? 'twice' : gap <= 62 ? 'monthly' : 'quarterly');
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

export interface ActivePlan extends Target { rhythm: Rhythm }

/**
 * The savings plans that still run, in euros per month. The file does not say how often a plan runs, so that comes
 * from the days it ran. It counts as monthly until two of the last three gaps say otherwise: one short gap can
 * also be a plan that moved to another day of the month.
 */
export function activePlans(ledger: Ledger, asOf: string): ActivePlan[] {
  const byIsin = new Map<string, { name: string; days: Map<string, Decimal> }>();
  for (const t of ledger.txs) {
    if (t.kind !== 'buy' || t.date > asOf || ledger.sources.get(t.id) !== 'plan') continue;
    const one = byIsin.get(t.isin) ?? { name: t.name, days: new Map<string, Decimal>() };
    one.name = t.name;
    one.days.set(t.date, (one.days.get(t.date) ?? ZERO).minus(t.amount));
    byIsin.set(t.isin, one);
  }
  return [...byIsin].flatMap(([isin, { name, days }]) => {
    const runs = [...days].sort(([a], [b]) => a.localeCompare(b));
    const [last, before] = [runs.at(-1), runs.at(-2)];
    if (!last) return [];
    const gaps = runs.slice(1).map(([day], i) => rhythmOf(daysBetween(runs[i]?.[0] ?? day, day))).slice(-3);
    const rhythm = gaps.find((g, i) => gaps.indexOf(g) !== i) ?? 'monthly';
    if (daysBetween(last[0], asOf) > PERIOD[rhythm] + LATE) return [];
    const amount = {
      weekly: () => last[1].times(52).div(12),
      twice: () => last[1].plus(before?.[1] ?? ZERO),
      monthly: () => last[1],
      quarterly: () => last[1].div(3),
    }[rhythm]();
    return [{ isin, name, amount: cents(amount), rhythm }];
  });
}

export interface PlanMonth {
  month: string;
  /** Savings plans that ran, by security. Without Saveback. */
  plans: { isin: string; name: string; amount: Decimal }[];
  total: Decimal;
  /** Saveback received in this month. It was earned in the month before. */
  saveback: Decimal;
  /** Plans that ran the month before, but not this month. */
  missing: { isin: string; name: string }[];
}

/** Savings plans and Saveback for every month. `asOf` is the day of the file: later days say nothing yet. */
export function planMonths(ledger: Ledger, asOf: string): PlanMonth[] {
  const txs = ledger.txs.filter((t) => t.date <= asOf);
  const plans = txs.filter((t): t is Trade => t.kind === 'buy' && ledger.sources.get(t.id) === 'plan');
  const savebacks = txs.filter((t) => t.kind === 'saveback');
  const first = [...plans, ...savebacks].map((t) => monthOf(t.date)).sort()[0];
  if (!first) return [];
  const result: PlanMonth[] = [];
  let before: Trade[] = [];
  for (const month of monthsBetween(first, monthOf(asOf))) {
    const mine = plans.filter((p) => monthOf(p.date) === month);
    const byIsin = new Map<string, { isin: string; name: string; amount: Decimal }>();
    for (const p of mine) byIsin.set(p.isin, { isin: p.isin, name: p.name, amount: (byIsin.get(p.isin)?.amount ?? ZERO).minus(p.amount) });
    const missing = [...new Set(before.map((p) => p.isin))].flatMap((isin) => {
      if (byIsin.has(isin)) return [];
      const usual = Math.min(...before.filter((p) => p.isin === isin).map((p) => Number(p.date.slice(8))));
      if (month === monthOf(asOf) && Number(asOf.slice(8)) <= usual + LATE) return [];
      return [{ isin, name: before.find((p) => p.isin === isin)?.name ?? isin }];
    });
    result.push({
      month, plans: [...byIsin.values()], total: sum([...byIsin.values()].map((p) => p.amount)), missing,
      saveback: sum(savebacks.filter((x) => monthOf(x.date) === month).map((x) => x.amount)),
    });
    before = mine;
  }
  return result;
}
