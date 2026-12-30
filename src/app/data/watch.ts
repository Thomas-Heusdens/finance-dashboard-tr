import { HIGH_DAYS, addDays, checkPrice, daysBetween, EARLY, highest, lastClose } from '../../../alerts/src/rules.ts';
import type { Checked, Close } from '../../../alerts/src/rules.ts';
import type { Item, PriceRule, Rule, Watchlist } from '../../../alerts/src/watchlist.ts';
import type { Holding } from '../../engine/snapshot.ts';
import { Decimal, dec } from '../../money.ts';
import type { Latest, Now } from '../../prices/files.ts';
import type { Closes } from '../../prices/files.ts';
import type { NameRow } from '../../prices/names.ts';
import { searchNames } from '../../prices/names.ts';
import type { Choices, WatchRules, Watched } from './db.ts';
import type { ChartPoint } from './home.ts';
import { isIsin, priceNow } from './prices.ts';

/** Default size of a big drop for something owned, in percent. */
export const bigDrop = (assetClass: string) => (assetClass === 'FUND' ? '15' : '25');

export type State =
  | { type: 'price'; rule: PriceRule; checked: Checked }
  | { type: 'results-soon' | 'results-due'; date: string }
  | { type: 'reminder'; date: string; text: string };

export interface Followed {
  isin: string; name: string;
  watched: Watched | null; holding: Holding | null;
  rules: WatchRules;
  /** What goes in the file for the phone alerts. */
  item: Item;
  now: Close | null;
  /** Every price rule with its trigger price. */
  checks: { rule: PriceRule; checked: Checked }[];
  /** What needs a look today. */
  states: State[];
}

/** The rules for the phone. An amount or a number of shares never gets in: only trigger prices. */
function rulesOf(rules: WatchRules, watched: Watched | null, holding: Holding | null): Rule[] {
  const list: Rule[] = [];
  const percent = (text: string) => dec(text).toDecimalPlaces(2).toFixed();
  if (watched?.price && rules.drop) list.push({ kind: 'since-added', percent: percent(rules.drop), from: watched.price, since: watched.added });
  if (rules.target && dec(rules.target).gt(0)) list.push({ kind: 'target', price: rules.target, direction: rules.targetUp ? 'up' : 'down' });
  if (holding && !rules.highOff) list.push({ kind: 'high', percent: percent(rules.high ?? bigDrop(holding.assetClass)) });
  if (holding && rules.below && holding.averagePrice.ok) {
    const trigger = holding.averagePrice.value.times(dec(100).minus(rules.below)).div(100).toDecimalPlaces(4, Decimal.ROUND_DOWN);
    if (trigger.gt(0)) list.push({ kind: 'below', price: trigger.toFixed() });
  }
  if (rules.results) list.push({ kind: 'results', date: rules.results });
  if (rules.remind) list.push({ kind: 'reminder', date: rules.remind, text: rules.remindText?.trim() ?? '' });
  return list;
}

/** Everything that is watched or owned, with today's state of every rule. */
export function follow(choices: Choices, holdings: Holding[], closesOf: (isin: string) => Closes | null, today: string): Followed[] {
  const watch = choices.watch ?? [];
  const owned = holdings.filter((h) => !h.closed);
  const isins = [...new Set([...watch.map((w) => w.isin), ...owned.map((h) => h.isin)])];
  return isins.map((isin): Followed => {
    const watched = watch.find((w) => w.isin === isin) ?? null;
    const holding = owned.find((h) => h.isin === isin) ?? null;
    const rules = choices.rules?.[isin] ?? {};
    const name = watched?.name.trim() || holding?.name || isin;
    const note = rules.note?.trim();
    const item: Item = { isin, name: name.slice(0, 120), ...(note ? { note } : {}), rules: rulesOf(rules, watched, holding) };
    const closes = closesOf(isin);
    const now = lastClose(closes, today);
    const checks = item.rules.flatMap((rule) => (rule.kind !== 'results' && rule.kind !== 'reminder' && closes && now ? [{ rule, checked: checkPrice(rule, closes, now) }] : []));
    const states: State[] = checks.filter((c) => c.checked.met).map((c) => ({ type: 'price', ...c }));
    for (const rule of item.rules) {
      if (rule.kind !== 'results' && rule.kind !== 'reminder') continue;
      const left = daysBetween(today, rule.date);
      if (rule.kind === 'reminder') { if (left <= 0) states.push({ type: 'reminder', date: rule.date, text: rule.text }); }
      else if (left <= EARLY) states.push({ type: left <= 0 ? 'results-due' : 'results-soon', date: rule.date });
    }
    return { isin, name, watched, holding, rules, item, now, checks, states };
  });
}

/** How far the price moved, and from where: what a met rule measures from, else since it was added, else the 90-day high. */
export function moveOf({ now, watched, states }: Followed, closes: Closes | null): { from: 'added' | 'high'; share: Decimal } | null {
  if (!now) return null;
  const move = (from: 'added' | 'high', before: Decimal) => (before.gt(0) ? { from, share: now.price.div(before).minus(1) } : null);
  for (const s of states) if (s.type === 'price' && s.checked.reference) return move(s.rule.kind === 'high' ? 'high' : 'added', s.checked.reference.price);
  if (watched?.price) return move('added', dec(watched.price));
  return closes && move('high', highest(closes, now.day).price);
}

/** The price rule that is met, or else the one whose trigger is closest to the price. */
export function nextAlert({ now, checks }: Followed): Followed['checks'][number] | null {
  if (!now) return null;
  const far = (c: Followed['checks'][number]) => c.checked.trigger.div(now.price).minus(1).abs().toNumber();
  return [...checks].sort((a, b) => Number(b.checked.met) - Number(a.checked.met) || far(a) - far(b))[0] ?? null;
}

/** How far each price is from its next message, as a part of the price. 0 when it needs a look already. Without a price rule or a price there is nothing to tell. */
export const gaps = (all: Followed[]): { x: Followed; gap: number }[] => all.flatMap((x) => {
  if (x.states.length > 0) return [{ x, gap: 0 }];
  const next = nextAlert(x);
  return next && x.now ? [{ x, gap: next.checked.trigger.div(x.now.price).minus(1).abs().toNumber() }] : [];
});

/**
 * The closes of the last 90 days, the same days a big drop is measured over. The trigger price is a line next to them,
 * unless it is so far away that the closes would look flat.
 */
export function recentChart(closes: Closes | null, now: Close | null, trigger: Decimal | null): ChartPoint[] {
  if (!closes || !now) return [];
  const from = addDays(now.day, -HIGH_DAYS);
  const points = Object.entries(closes).filter(([d]) => d > from && d <= now.day).sort(([a], [b]) => a.localeCompare(b)).map(([day, price]) => ({ day, value: dec(price) }));
  const values = points.map((p) => p.value);
  const [low, high] = [Decimal.min(...values), Decimal.max(...values)];
  const all = trigger && Decimal.max(high, trigger).minus(Decimal.min(low, trigger));
  const near = trigger !== null && all !== null && Decimal.max(high.minus(low), high.times('0.02')).gte(all.times('0.25'));
  return points.map((p) => ({ ...p, even: near ? trigger : null }));
}

/** Without a rule there is nothing to check, so those stay out of the file. */
export const watchlistFile = (all: Followed[], today: string, language: Watchlist['language']): Watchlist =>
  ({ version: 1, made: today, language, items: all.map((x) => x.item).filter((i) => i.rules.length > 0) });

export interface Match { isin: string; name: string; price: Close | null }
export interface SearchData { rows: NameRow[]; latest: Latest; now?: Now | null }
/** What fits the typed text. A valid ISIN is always found when there is a price for it, also without a name. */
export function matches({ rows, latest, now = null }: SearchData, query: string): Match[] {
  const priceOf = (isin: string): Close | null => {
    const today = priceNow(now, latest.days[0] ?? '', isin);
    if (today) return { price: dec(today.price), day: today.day };
    const found = latest.prices[isin];
    const day = found && latest.days[found[1]];
    return found && day ? { price: dec(String(found[0])), day } : null;
  };
  const found = searchNames(rows, query).map(([isin, name]) => ({ isin, name, price: priceOf(isin) }));
  const code = query.trim().toUpperCase();
  return found.length === 0 && isIsin(code) && latest.prices[code] ? [{ isin: code, name: code, price: priceOf(code) }] : found;
}

/** A name for the ntfy channel that nobody can guess: 32 letters and digits, about 160 bits. */
export function randomTopic(): string {
  const letters = 'abcdefghijkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint8Array(32))].map((n) => letters[n % letters.length]).join('');
}
