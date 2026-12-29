import { Decimal } from 'decimal.js';
import type { Item, PriceRule } from './watchlist.ts';

// The rules, without network, files or clock. The app uses the same code, so both always agree.

/** Closing prices by day, as "2026-12-28" -> "101.5". */
export type Closes = Record<string, string>;
export const HIGH_DAYS = 90;
/** An older price says nothing about today. */
const MAX_AGE = 7;
/** An alert can come again once the price is this much above the trigger: small moves around it stay quiet. */
const RECOVERED = new Decimal('1.02');
/** Results: this many days before. */
export const EARLY = 3;

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

export interface Close { day: string; price: Decimal }
/** The newest close up to `today`, or null when there is none that is recent enough. */
export function lastClose(closes: Closes | null, today: string): Close | null {
  const day = Object.keys(closes ?? {}).filter((d) => d <= today).sort().at(-1);
  return closes && day && daysBetween(day, today) <= MAX_AGE ? { day, price: new Decimal(closes[day] as string) } : null;
}
/** The highest close of the 90 days up to `day`. */
export function highest(closes: Closes, day: string): Close {
  const from = addDays(day, -HIGH_DAYS);
  let best: Close = { day, price: new Decimal(closes[day] ?? 0) };
  for (const [d, p] of Object.entries(closes)) if (d > from && d <= day && new Decimal(p).gt(best.price)) best = { day: d, price: new Decimal(p) };
  return best;
}

const less = (price: Decimal, percent: string) => price.times(new Decimal(100).minus(percent)).div(100);

export interface Checked {
  /** The price at which this rule asks for attention. */
  trigger: Decimal;
  met: boolean;
  /** Far enough past the trigger to be able to alert again. */
  recovered: boolean;
  /** What the fall is measured from. */
  reference: Close | null;
}
export function checkPrice(rule: PriceRule, closes: Closes, now: Close): Checked {
  if (rule.kind === 'target' && rule.direction === 'up') {
    const trigger = new Decimal(rule.price);
    return { trigger, met: now.price.gte(trigger), recovered: now.price.lte(trigger.div(RECOVERED)), reference: null };
  }
  const reference = rule.kind === 'high' ? highest(closes, now.day) : rule.kind === 'since-added' ? { day: rule.since, price: new Decimal(rule.from) } : null;
  const trigger = rule.kind === 'high' || rule.kind === 'since-added' ? less((reference as Close).price, rule.percent) : new Decimal(rule.price);
  return { trigger, met: now.price.lte(trigger), recovered: now.price.gte(trigger.times(RECOVERED)), reference };
}

/** What was already sent. Kept in state.json between runs. */
export interface State {
  version: 1;
  /** Price rules that were reported and have not recovered yet, and dates that were reported -> the day of the message. */
  sent: Record<string, string>;
  /** Days on which the check failed, since the last time it worked. */
  failed: string[];
  failureSent: boolean;
}
export const emptyState = (): State => ({ version: 1, sent: {}, failed: [], failureSent: false });

export type Finding =
  | { type: 'price'; rule: PriceRule; checked: Checked }
  | { type: 'no-price' }
  | { type: 'results-soon' | 'results-due'; date: string }
  | { type: 'reminder'; date: string; text: string };
/** Everything to tell about one security, in one message. */
export interface Alert { item: Item; now: Close | null; suddenly: boolean; findings: Finding[]; /** To remember once the message was sent. */ keys: string[] }

/** A changed rule is a new rule, and can alert at once. "Below" follows the average price, which moves with every purchase. */
const keyOf = (isin: string, rule: PriceRule) => `${isin}:${rule.kind}${rule.kind === 'below' ? '' : rule.kind === 'target' ? `:${rule.direction}:${rule.price}` : `:${rule.percent}`}`;

/**
 * What to report today. `prices` is null when no prices could be read: the dates are still checked.
 * `keep` is what stays in the memory without a message.
 */
export function check(items: Item[], prices: ((isin: string) => Closes | null) | null, today: string, sent: State['sent']): { alerts: Alert[]; keep: State['sent'] } {
  const keep: State['sent'] = {};
  const alerts: Alert[] = [];
  for (const item of items) {
    const findings: Finding[] = [];
    const keys: string[] = [];
    const closes = prices?.(item.isin) ?? null;
    const now = lastClose(closes, today);
    const report = (key: string, finding: Finding) => {
      const before = sent[key];
      if (before) keep[key] = before; else { findings.push(finding); keys.push(key); }
    };
    for (const rule of item.rules) {
      if (rule.kind === 'reminder' || rule.kind === 'results') {
        const key = `${item.isin}:${rule.kind}:${rule.date}`;
        const left = daysBetween(today, rule.date);
        // Reported dates are remembered as long as they are in the file.
        for (const k of [`${key}:soon`, `${key}:due`]) if (sent[k]) keep[k] = sent[k];
        if (left <= 0) report(`${key}:due`, rule.kind === 'results' ? { type: 'results-due', date: rule.date } : { type: 'reminder', date: rule.date, text: rule.text });
        else if (rule.kind === 'results' && left <= EARLY) report(`${key}:soon`, { type: 'results-soon', date: rule.date });
        continue;
      }
      const key = keyOf(item.isin, rule);
      if (!prices || !closes || !now) { if (sent[key]) keep[key] = sent[key]; continue; }
      const checked = checkPrice(rule, closes, now);
      if (checked.met) report(key, { type: 'price', rule, checked });
      else if (sent[key] && !checked.recovered) keep[key] = sent[key];
    }
    // Never skip a price rule silently.
    if (prices && !now && item.rules.some((r) => r.kind !== 'results' && r.kind !== 'reminder')) report(`${item.isin}:no-price`, { type: 'no-price' });
    if (findings.length > 0) alerts.push({ item, now, findings, keys, suddenly: now !== null && closes !== null && halved(closes, now) });
  }
  return { alerts, keep };
}

/** Prices are not adjusted for stock splits, and a split looks like a sudden fall. */
function halved(closes: Closes, now: Close): boolean {
  const days = Object.keys(closes).filter((d) => d <= now.day && daysBetween(d, now.day) <= HIGH_DAYS).sort();
  return days.some((d, i) => { const before = days[i - 1]; return before !== undefined && new Decimal(closes[d] as string).lt(new Decimal(closes[before] as string).times('0.6')); });
}
