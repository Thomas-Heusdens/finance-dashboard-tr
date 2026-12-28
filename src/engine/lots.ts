import type { Rebuy, Trade } from './types.ts';
import { Decimal, ZERO, sum } from '../money.ts';

/** Shares bought together, with what is left of their purchase amount. */
export interface Lot {
  buyId: string; date: string; shares: Decimal; cost: Decimal;
  /** Average purchase price per share of everything held at the end of the tax module's reference day. Tax lots only. */
  average?: Decimal;
}

export interface SaleRecord {
  sell: Trade;
  /** Oldest shares first, with their tax cost. */
  taxLots: Lot[];
  /** Shares sold that were never bought in this file. */
  missing: Decimal;
  /** Shares of this sale that were bought back. */
  rebought: Decimal;
  /** Real cost of the shares that really left. */
  realCostSold: Decimal;
}

export interface Position { realLots: Lot[]; taxLots: Lot[]; sales: SaleRecord[] }

/** Removes the oldest shares and returns them. */
function takeOldest(lots: Lot[], wanted: Decimal): { taken: Lot[]; missing: Decimal } {
  const taken: Lot[] = [];
  let left = wanted;
  while (left.gt(0)) {
    const lot = lots[0];
    if (!lot) break;
    if (lot.shares.lte(left)) {
      taken.push(lot); lots.shift(); left = left.minus(lot.shares);
    } else {
      const cost = lot.cost.times(left).div(lot.shares);
      taken.push({ ...lot, shares: left, cost });
      lots[0] = { ...lot, shares: lot.shares.minus(left), cost: lot.cost.minus(cost) };
      left = ZERO;
    }
  }
  return { taken, missing: left };
}

const byDate = (a: Lot, b: Lot) => a.date.localeCompare(b.date);

/**
 * Two cost records for one security:
 * - real lots: a rebuy continues the old shares, with their dates and cost;
 * - tax lots: every sale is a sale and every purchase starts at its new price.
 * `referenceDay` is a day on which the tax rules look at the whole position, if a country has one.
 */
export function buildPosition(trades: Trade[], rebuys: Rebuy[], referenceDay?: string): Position {
  const realLots: Lot[] = [];
  const taxLots: Lot[] = [];
  const sales: SaleRecord[] = [];
  const seen = new Set<string>();
  const waiting = new Map<string, Lot[]>();

  // Rebought at a higher price: the extra euros are new money, added to the original cost.
  // Rebought cheaper: the original cost stays, and the euros left over are money that came back.
  const restore = (rebuy: Rebuy, lots: Lot[]) => {
    const extra = Decimal.max(rebuy.cost.minus(rebuy.proceeds), ZERO);
    const shares = sum(lots.map((l) => l.shares));
    for (const l of lots) realLots.push({ ...l, cost: l.cost.plus(extra.times(l.shares).div(shares)) });
    realLots.sort(byDate);
  };

  let marked = referenceDay === undefined;
  const mark = () => {
    marked = true;
    const shares = sum(taxLots.map((l) => l.shares));
    if (shares.isZero()) return;
    const average = sum(taxLots.map((l) => l.cost)).div(shares);
    taxLots.forEach((l, i) => { taxLots[i] = { ...l, average }; });
  };

  for (const trade of trades) {
    if (!marked && referenceDay !== undefined && trade.date > referenceDay) mark();
    seen.add(trade.id);
    const mine = rebuys.filter((r) => (trade.kind === 'buy' ? r.buyId : r.sellId) === trade.id);
    const rebought = sum(mine.map((r) => r.shares));
    if (trade.kind === 'buy') {
      const cost = trade.amount.neg();
      taxLots.push({ buyId: trade.id, date: trade.date, shares: trade.shares, cost });
      const extra = trade.shares.minus(rebought);
      if (extra.gt(0)) {
        realLots.push({ buyId: trade.id, date: trade.date, shares: extra, cost: cost.times(extra).div(trade.shares) });
      }
      for (const r of mine) {
        const lots = waiting.get(r.key);
        if (lots) { restore(r, lots); waiting.delete(r.key); }
      }
    } else {
      const tax = takeOldest(taxLots, trade.shares);
      // The oldest shares are the ones really sold; the rest of the sale is bought back.
      const real = takeOldest(realLots, trade.shares.minus(rebought));
      for (const r of mine) {
        const { taken } = takeOldest(realLots, r.shares);
        if (taken.length === 0) continue;
        if (seen.has(r.buyId)) restore(r, taken);
        else waiting.set(r.key, taken);
      }
      sales.push({
        sell: trade, taxLots: tax.taken, missing: tax.missing, rebought,
        realCostSold: sum(real.taken.map((l) => l.cost)),
      });
    }
  }
  if (!marked) mark();
  return { realLots, taxLots, sales };
}
