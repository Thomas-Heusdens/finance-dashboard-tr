import type { Lot } from '../../engine/lots.ts';
import type { Holding, Snapshot } from '../../engine/snapshot.ts';
import type { Ledger, Maybe, Trade } from '../../engine/types.ts';
import { Decimal, ZERO, cents, dec, sum } from '../../money.ts';
import { orderTaxRatesNear, rulesFor } from './config.ts';
import type { TobKind, YearRules } from './config.ts';
import type { Belgium } from './index.ts';
import { newCarryOver, useExemptions, yearOf } from './year.ts';
import type { TaxYear } from './year.ts';

const KINDS: TobKind[] = ['low', 'stock', 'high'];

/** The order tax rate this security really paid, from its newest order that fits only one rate. */
export function tobKindOf(be: Belgium, s: Snapshot, trades: Trade[]): TobKind | null {
  if (trades.some((t) => t.assetClass === 'STOCK')) return 'stock';
  for (const trade of [...trades].reverse()) {
    const sale = s.sales.find((x) => x.sell.id === trade.id) ?? null;
    const charged = be.splitTradeTax(trade, sale).find((p) => p.kind === 'tob')?.amount;
    if (!charged) continue;
    const { tob } = orderTaxRatesNear(yearOf(trade.date));
    const fits = KINDS.filter((k) => charged.minus(Decimal.min(cents(trade.amount.abs().times(tob[k].rate)), tob[k].max)).abs().lte('0.01'));
    if (fits.length === 1) return fits[0] ?? null;
  }
  return null;
}

/**
 * Oldest shares first: how many shares to sell to realise `wanted`. If older lots stand at a loss, the gain only
 * starts after them. When `wanted` can't be reached, the amount with the highest possible gain.
 */
export function sharesFor(lots: { shares: Decimal; gain: Decimal }[], wanted: Decimal): { shares: Decimal; gain: Decimal } {
  let shares = ZERO;
  let gain = ZERO;
  let best = { shares: ZERO, gain: ZERO };
  for (const lot of lots) {
    if (gain.plus(lot.gain).gte(wanted) && lot.gain.gt(0)) {
      return { shares: shares.plus(lot.shares.times(wanted.minus(gain)).div(lot.gain)), gain: wanted };
    }
    shares = shares.plus(lot.shares); gain = gain.plus(lot.gain);
    if (gain.gt(best.gain)) best = { shares, gain };
  }
  return best;
}

export type Verdict = 'useful' | 'not-yet' | 'not-worth' | 'no-gain';
export interface Advice {
  isin: string;
  name: string;
  tob: TobKind | null;
  /** Gain if everything was sold today. */
  openGain: Maybe;
  /** Null when it can't be calculated: `reason` says why. */
  plan: null | {
    shares: Decimal; amount: Decimal; gain: Decimal;
    tobCost: Decimal; frenchTax: Decimal; fees: Decimal; spread: Decimal; costs: Decimal;
    avoided: Decimal; carryOverLost: Decimal; net: Decimal;
    /** What the broker holds back at the sale with opt-in, to claim back later. */
    heldBack: Decimal;
    /** Gain as a share of the amount sold, and the share needed to cover taxes and spread. */
    gainShare: Decimal; needed: Decimal;
  };
  verdict: Verdict | null;
  reason: string | null;
}
export interface AdviceOptions {
  /** Gain to realise. Null: as much as fits without tax. */
  gain: Decimal | null;
  /** Fee of one order. */
  fee: Decimal;
  /** Difference between buying and selling price, as a part of the price. */
  spread: Decimal;
  tob: Partial<Record<string, TobKind>>;
  optIn: boolean;
}

/**
 * What selling and buying back would bring, for each holding as if it were the only one.
 * The room, the exemption and the rates are those of `year`.
 */
export function advise(be: Belgium, s: Snapshot, ledger: Ledger, year: TaxYear, options: AdviceOptions) {
  const rules = rulesFor(year.year);
  const { room } = year;
  const target: Maybe = !room.ok ? room : { ok: true, value: options.gain ? Decimal.min(options.gain, room.value) : room.value };
  const open = s.holdings.filter((h) => !h.closed);
  const rows = open.map((h) => adviseOne(be, s, ledger, year, rules, h, target, options));
  const total: Maybe = rows.map((r) => r.openGain).find((g) => !g.ok) ?? { ok: true, value: sum(rows.flatMap((r) => (r.openGain.ok ? [r.openGain.value] : []))) };
  // Decided by the owner: not useful yet when all open gains together fit in one yearly exemption.
  const fits = rules && total.ok ? total.value.lte(rules.exemption) : null;
  for (const r of rows) if (r.verdict === 'useful' && fits) r.verdict = 'not-yet';
  const net = (r: Advice) => r.plan?.net ?? dec(-1e9);
  rows.sort((a, b) => net(b).cmp(net(a)));
  return { target, room, openGain: total, fits, rows };
}

function adviseOne(
  be: Belgium, s: Snapshot, ledger: Ledger, year: TaxYear, rules: YearRules | null, h: Holding, target: Maybe, o: AdviceOptions,
): Advice {
  const trades = ledger.txs.filter((t): t is Trade => (t.kind === 'buy' || t.kind === 'sell') && t.isin === h.isin && t.date <= s.day);
  const tob = o.tob[h.isin] ?? tobKindOf(be, s, trades);
  const lotsNow = h.price.ok ? be.lotGains(h.isin, h.taxLots, h.price.value, s.day) : h.price.reason;
  const base = { isin: h.isin, name: h.name, tob };
  if (typeof lotsNow === 'string' || !h.price.ok) {
    const reason = typeof lotsNow === 'string' ? lotsNow : 'price-missing';
    return { ...base, openGain: { ok: false, reason }, plan: null, verdict: null, reason };
  }
  const openGain: Maybe = { ok: true, value: sum(lotsNow.map((l) => l.gain)) };
  if (sharesFor(lotsNow, dec(Infinity)).gain.lte(0)) return { ...base, openGain, plan: null, verdict: 'no-gain', reason: null };
  if (!target.ok || !rules || !year.net.ok || !year.usedYearly.ok || !year.carriedIn.ok) {
    return { ...base, openGain, plan: null, verdict: null, reason: target.ok ? 'rules-missing' : target.reason };
  }
  if (!tob) return { ...base, openGain, plan: null, verdict: null, reason: 'tob-unknown' };
  if (target.value.lte(0)) return { ...base, openGain, plan: null, verdict: null, reason: 'no-room' };

  const { shares, gain } = sharesFor(lotsNow, target.value);
  const amount = cents(shares.times(h.price.value));
  if (amount.lte(0)) return { ...base, openGain, plan: null, verdict: 'no-gain', reason: null };
  const { rate, max } = rules.tob[tob];
  const tobCost = Decimal.min(cents(amount.times(rate)), max).times(2);
  // Only for securities that paid this tax before: the file shows which French companies are on the list.
  const french = h.taxes['french-transaction-tax']?.gt(0) ? rules.frenchTransactionTax : ZERO;
  const frenchTax = cents(amount.times(french));
  const fees = o.fee.times(2);
  const spread = cents(amount.times(o.spread));
  const costs = tobCost.plus(frenchTax).plus(fees).plus(spread);
  const avoided = cents(gain.times(rules.capitalGainsRate));
  const after = useExemptions(year.net.value.plus(gain), rules.exemption, year.carriedIn.value);
  const carryOverLost = cents(newCarryOver(rules.nextCarryOver, year.usedYearly.value)
    .minus(newCarryOver(rules.nextCarryOver, after.usedYearly)).times(rules.capitalGainsRate));
  const net = avoided.minus(costs).minus(carryOverLost);
  return {
    ...base, openGain, verdict: net.gt(0) ? 'useful' : 'not-worth', reason: null,
    plan: {
      shares, amount, gain, tobCost, frenchTax, fees, spread, costs, avoided, carryOverLost, net,
      heldBack: o.optIn ? heldBack(be, h, shares, s.day, rules) : ZERO,
      gainShare: gain.div(amount), needed: rate.times(2).plus(french).plus(o.spread).div(rules.capitalGainsRate),
    },
  };
}

/** The broker ignores the exemption, losses and a higher original price. */
function heldBack(be: Belgium, h: Holding, shares: Decimal, day: string, rules: YearRules): Decimal {
  if (!h.price.ok) return ZERO;
  const lots: Lot[] = [];
  let left = shares;
  for (const lot of h.taxLots) {
    const take = Decimal.min(left, lot.shares);
    if (take.lte(0)) break;
    lots.push({ ...lot, shares: take, cost: lot.cost.times(take).div(lot.shares) });
    left = left.minus(take);
  }
  const gains = be.lotGains(h.isin, lots, h.price.value, day, true);
  return typeof gains === 'string' ? ZERO : cents(Decimal.max(sum(gains.map((l) => l.gain)), ZERO).times(rules.capitalGainsRate));
}
