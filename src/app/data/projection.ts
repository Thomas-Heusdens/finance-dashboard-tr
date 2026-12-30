import { averageMonthly, inTodaysMoney, project } from '../../engine/projection.ts';
import type { ProjectionPoint } from '../../engine/projection.ts';
import { snapshot } from '../../engine/snapshot.ts';
import type { Ledger, Maybe, PriceLookup } from '../../engine/types.ts';
import { ZERO, dec } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { latestRules } from '../../tax/be/config.ts';
import type { Belgium } from '../../tax/be/index.ts';
import { openGain, taxAtEnd } from '../../tax/be/projection.ts';
import type { FinalTax } from '../../tax/be/projection.ts';
import type { Choices } from './db.ts';
import { planOf } from './plan.ts';

/** Assumptions, all shown on the page. The user can change them, except the withdrawals. */
export const RATES = ['4', '6', '8'] as const;
/** What the European Central Bank aims for. */
export const INFLATION = '2';
export const INFLATION_SOURCE = 'https://www.ecb.europa.eu/mopo/strategy/pricestab/html/index.en.html';
export const WITHDRAWALS = ['3', '4'] as const;
export const YEARS = [10, 20, 30];
export const DEFAULT_YEARS = 20;
export const MAX_YEARS = 60;

const part = (percent: string) => dec(percent).div(100);

export interface Scenario {
  /** Yearly return, in percent. */
  percent: string;
  points: ProjectionPoint[];
  value: Decimal;
  growth: Decimal;
  /** The value at the end, in the prices of today. */
  today: Decimal;
  /** Null when the tax pages are switched off. */
  tax: { ok: true; value: FinalTax } | { ok: false; reason: string } | null;
  /** Euros per month, in the prices of today and before tax, for each withdrawal. */
  income: Decimal[];
}

export function projection(ledger: Ledger, prices: PriceLookup, today: string, asOf: string, tax: Belgium | null, choices: Choices) {
  const s = snapshot(ledger, prices, today, tax);
  const mine = choices.projection ?? {};
  const start: Maybe = s.totals.portfolioValue;
  const average = averageMonthly(ledger, asOf);
  const years = mine.years ?? DEFAULT_YEARS;
  // The savings plans say what comes in every month. Orders placed by hand do not.
  const plan = planOf(ledger, asOf, choices).monthly;
  const usual = plan.gt(0) ? plan : average?.amount ?? ZERO;
  const monthly = mine.monthly !== undefined ? dec(mine.monthly) : usual;
  const source = mine.monthly !== undefined ? 'typed' : plan.gt(0) ? 'plan' : 'average';
  const change = mine.changeAfter !== undefined && mine.changeTo !== undefined && Number(mine.changeAfter) < years
    ? { after: Number(mine.changeAfter), monthly: dec(mine.changeTo) } : undefined;
  const inflation = part(mine.inflation ?? INFLATION);
  const known = latestRules(Number(today.slice(0, 4)));
  const open = tax ? openGain(tax, s) : null;
  // From low to high, whatever order they were typed in.
  const rates = RATES.map((r, i) => mine.rates?.[i] ?? r).sort((a, b) => dec(a).cmp(b));
  const scenarios = start.ok ? rates.map((percent): Scenario => {
    const points = project({ start: start.value, monthly, change, years }, part(percent));
    const end = points[points.length - 1] ?? { year: 0, added: ZERO, value: start.value };
    const growth = end.value.minus(start.value).minus(end.added);
    const real = inTodaysMoney(end.value, inflation, years);
    return {
      percent, points, value: end.value, growth, today: real,
      tax: !open ? null : !open.ok ? open : { ok: true, value: taxAtEnd(open.value.plus(growth), known.rules, inflation, years) },
      income: WITHDRAWALS.map((w) => real.times(part(w)).div(12)),
    };
  }) : [];
  return {
    start, average, monthly, usual, source, change, years, scenarios, endYear: Number(today.slice(0, 4)) + years, rulesYear: known.year,
    added: scenarios[0]?.points.at(-1)?.added ?? ZERO,
    plan,
  };
}
export type Projection = ReturnType<typeof projection>;
