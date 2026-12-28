import { buildPosition } from './lots.ts';
import type { Lot, SaleRecord } from './lots.ts';
import type { RebuyBenefit, TaxKind, TaxModule } from './tax.ts';
import { cashEffect } from './types.ts';
import type { Attention, Ledger, Maybe, OrderSource, PriceLookup, Rebuy, Trade } from './types.ts';
import { Decimal, ZERO, dec, sum } from '../money.ts';

const yes = (value: Decimal): Maybe => ({ ok: true, value });
const no = (reason: string): Maybe => ({ ok: false, reason });
const map = (m: Maybe, f: (v: Decimal) => Decimal): Maybe => (m.ok ? yes(f(m.value)) : m);
const ratio = (top: Maybe, bottom: Decimal): Maybe =>
  !top.ok ? top : bottom.lte(0) ? no('nothing-paid') : yes(top.value.div(bottom));

export interface Holding {
  isin: string;
  name: string;
  assetClass: string;
  shares: Decimal;
  closed: boolean;
  firstPurchase: string;
  /** Average purchase price of the shares held now, from the real cost. */
  averagePrice: Maybe;
  realCost: Decimal;
  taxCost: Decimal;
  realLots: Lot[];
  price: Maybe;
  priceDate: string | null;
  exchange: string | null;
  value: Maybe;
  /** All purchases and sales, before costs. */
  purchases: Decimal;
  proceeds: Decimal;
  /** Purchases without the part that only bought back a sale. */
  purchaseBase: Decimal;
  bySource: Partial<Record<OrderSource, Decimal>>;
  orderFees: Decimal;
  purchaseTaxes: Decimal;
  taxes: Partial<Record<TaxKind, Decimal>>;
  /** Gross dividends and the tax held back on them. Not part of the gain below. */
  dividends: Decimal;
  dividendTax: Decimal;
  gainBeforeCosts: Maybe;
  gainAfterCosts: Maybe;
  gainBeforeCostsPct: Maybe;
  gainAfterCostsPct: Maybe;
  /** Rows of this security that wait for an answer: its numbers may be wrong. */
  uncertain: boolean;
}

export interface Totals {
  cash: Decimal;
  deposits: Decimal;
  withdrawals: Decimal;
  cardSpending: Decimal;
  portfolioValue: Maybe;
  purchases: Decimal;
  purchasesByClass: Record<string, Decimal>;
  proceeds: Decimal;
  ownMoney: Decimal;
  /** Sale money still available for purchases that then don't count as own money. */
  reusable: Decimal;
  roundUp: Decimal;
  orderFees: Decimal;
  purchaseTaxes: Decimal;
  totalPaid: Decimal;
  taxes: Partial<Record<TaxKind | 'dividend' | 'interest' | 'gift', Decimal>>;
  allTaxes: Decimal;
  otherAccountCosts: Decimal;
  marketGain: Maybe;
  saveback: Decimal;
  otherGifts: Decimal;
  gifts: Decimal;
  dividends: Decimal;
  interest: Decimal;
  totalGain: Maybe;
  gainBeforeCosts: Maybe;
  totalGainPct: Maybe;
  gainBeforeCostsPct: Maybe;
  /** Cash of rows that wait for an answer. */
  unclassified: Decimal;
}

export type Reconciliation =
  | { status: 'ok' | 'off'; left: Decimal; right: Decimal; difference: Decimal }
  | { status: 'not-possible'; reason: string };

export interface Snapshot {
  day: string;
  totals: Totals;
  holdings: Holding[];
  sales: SaleRecord[];
  rebuys: RebuyBenefit[];
  reconciliation: Reconciliation;
  attention: Attention[];
}

/**
 * Own money invested. A purchase first uses the money of earlier real sales; only the rest is new money.
 * The money of a rebought sale is reserved for its rebuy.
 */
function ownMoney(ledger: Ledger, txs: Ledger['txs'], rebuys: Rebuy[]) {
  let cash = ZERO;
  let reusable = ZERO;
  let own = ZERO;
  for (const tx of txs) {
    cash = cash.plus(cashEffect(tx));
    if (tx.kind === 'sell') {
      reusable = reusable.plus(tx.amount).minus(sum(rebuys.filter((r) => r.sellId === tx.id).map((r) => r.proceeds)));
    } else if (tx.kind === 'buy') {
      const source = ledger.sources.get(tx.id);
      if (source === 'saveback' || source === 'gift') continue;
      const reserved = sum(rebuys.filter((r) => r.buyId === tx.id).map((r) => r.proceeds));
      let toPay = tx.amount.neg().minus(reserved);
      // Rebought cheaper: what is left of the sale can pay for other purchases.
      if (toPay.lt(0)) { reusable = reusable.minus(toPay); toPay = ZERO; }
      const used = Decimal.min(reusable, toPay);
      reusable = reusable.minus(used);
      own = own.plus(toPay).minus(used);
    } else if ((tx.kind === 'transfer' || tx.kind === 'card') && tx.amount.lt(0)) {
      reusable = Decimal.min(reusable, Decimal.max(cash, ZERO));
    }
  }
  return { own, reusable };
}

/** Everything the app shows, as it was at the end of one day. */
export function snapshot(ledger: Ledger, prices: PriceLookup, day: string, tax: TaxModule | null): Snapshot {
  const txs = ledger.txs.filter((t) => t.date <= day);
  const trades = txs.filter((t): t is Trade => t.kind === 'buy' || t.kind === 'sell');
  const tradeById = new Map(trades.map((t) => [t.id, t]));
  const rebuys = ledger.rebuys.filter((r) => tradeById.has(r.sellId) && tradeById.has(r.buyId));
  const attention = ledger.attention.filter((a) => a.txIds.length === 0 || a.txIds.some((id) => txs.some((t) => t.id === id)));
  const sales: SaleRecord[] = [];
  const taxTotals: Totals['taxes'] = {};
  const addTax = (into: Partial<Record<string, Decimal>>, kind: string, amount: Decimal) => {
    if (!amount.isZero()) into[kind] = (into[kind] ?? ZERO).plus(amount);
  };

  const holdings = [...new Set(trades.map((t) => t.isin))].map((isin): Holding => {
    const mine = trades.filter((t) => t.isin === isin);
    const buys = mine.filter((t) => t.kind === 'buy');
    const position = buildPosition(mine, rebuys.filter((r) => r.isin === isin));
    sales.push(...position.sales);
    const taxes: Holding['taxes'] = {};
    for (const t of mine) {
      const sale = position.sales.find((s) => s.sell.id === t.id) ?? null;
      const parts = tax ? tax.splitTradeTax(t, sale) : [{ kind: 'not-split' as const, amount: t.tax.neg() }];
      for (const p of parts) {
        addTax(taxes, p.kind, p.amount);
        addTax(taxTotals, p.kind, p.amount);
        if (p.kind === 'unexplained') {
          attention.push({ code: 'tax-unexplained', key: `tax:${t.id}`, txIds: [t.id], options: [], detail: { amount: p.amount.toFixed(2) } });
        }
      }
      if (sale?.missing.gt(0)) {
        attention.push({
          code: 'sold-more-than-bought', key: `oversold:${t.id}`, txIds: [t.id], options: [], detail: { shares: sale.missing.toFixed() },
        });
      }
    }
    const shares = sum(position.realLots.map((l) => l.shares));
    const realCost = sum(position.realLots.map((l) => l.cost));
    const found = shares.isZero() ? null : prices(isin, day);
    const price = found ? (found.ok ? yes(found.price) : no(found.reason)) : no('nothing-held');
    const value = shares.isZero() ? yes(ZERO) : map(price, (p) => p.times(shares));
    const purchases = sum(buys.map((b) => b.amount.neg()));
    const proceeds = sum(mine.filter((t) => t.kind === 'sell').map((t) => t.amount));
    const own = rebuys.filter((r) => r.isin === isin);
    const purchaseBase = purchases.minus(sum(own.map((r) => Decimal.min(r.cost, r.proceeds))));
    const orderFees = sum(mine.map((t) => t.fee.neg()));
    const purchaseTaxes = sum(buys.map((b) => b.tax.neg()));
    const tradeTaxes = sum(mine.map((t) => t.tax.neg()));
    const oversold = position.sales.some((s) => s.missing.gt(0));
    const gainBeforeCosts = oversold ? no('purchase-missing') : map(value, (v) => v.plus(proceeds).minus(purchases));
    const gainAfterCosts = map(gainBeforeCosts, (g) => g.minus(orderFees).minus(tradeTaxes));
    const bySource: Holding['bySource'] = {};
    for (const b of buys) {
      const s = ledger.sources.get(b.id) ?? 'unknown';
      bySource[s] = (bySource[s] ?? ZERO).plus(b.amount.neg());
    }
    const dividends = txs.filter((t) => t.kind === 'dividend' && t.isin === isin);
    const last = mine.at(-1);
    return {
      isin, name: last?.name ?? isin, assetClass: last?.assetClass ?? '', shares, closed: shares.isZero(),
      firstPurchase: (buys[0] ?? mine[0])?.date ?? '',
      averagePrice: shares.isZero() ? no('nothing-held') : yes(realCost.div(shares)),
      realCost, taxCost: sum(position.taxLots.map((l) => l.cost)), realLots: position.realLots,
      price, priceDate: found?.ok ? found.date : null, exchange: found?.ok ? found.exchange : null, value,
      purchases, proceeds, purchaseBase, bySource, orderFees, purchaseTaxes, taxes,
      dividends: sum(dividends.map((d) => d.amount)), dividendTax: sum(dividends.map((d) => d.tax.neg())),
      gainBeforeCosts, gainAfterCosts,
      gainBeforeCostsPct: ratio(gainBeforeCosts, purchaseBase),
      gainAfterCostsPct: ratio(gainAfterCosts, purchaseBase.plus(orderFees).plus(purchaseTaxes)),
      uncertain: oversold || txs.some((t) => t.kind === 'unclassified' && t.isin === isin),
    };
  });

  const total = (pick: (t: (typeof txs)[number]) => Decimal | null) => sum(txs.map((t) => pick(t) ?? ZERO));
  const cash = total(cashEffect);
  const transfersIn = total((t) => (t.kind === 'transfer' && t.amount.gt(0) ? t.amount : null));
  const transfersOut = total((t) => (t.kind === 'transfer' && t.amount.lt(0) ? t.amount.neg() : null));
  // Refunds lower card spending.
  const cardSpending = total((t) => (t.kind === 'card' ? t.amount.neg() : null));
  const missing = holdings.find((h) => !h.value.ok);
  const portfolioValue = missing && !missing.value.ok
    ? no(missing.value.reason) : yes(sum(holdings.map((h) => (h.value.ok ? h.value.value : ZERO))));
  const purchases = sum(holdings.map((h) => h.purchases));
  const proceeds = sum(holdings.map((h) => h.proceeds));
  const purchasesByClass: Totals['purchasesByClass'] = {};
  for (const h of holdings) purchasesByClass[h.assetClass] = (purchasesByClass[h.assetClass] ?? ZERO).plus(h.purchases);
  const { own, reusable } = ownMoney(ledger, txs, rebuys);
  const orderFees = sum(holdings.map((h) => h.orderFees));
  const purchaseTaxes = sum(holdings.map((h) => h.purchaseTaxes));
  addTax(taxTotals, 'dividend', total((t) => (t.kind === 'dividend' ? t.tax.neg() : null)));
  addTax(taxTotals, 'interest', total((t) => (t.kind === 'interest' ? t.tax.neg() : null)));
  addTax(taxTotals, 'gift', total((t) => (t.kind === 'saveback' || t.kind === 'bonus' ? t.tax.neg() : null)));
  const allTaxes = sum(Object.values(taxTotals));
  // Fees outside orders (card, top-up) and any tax on them belong to the account, not to investing.
  const otherAccountCosts = total((t) => {
    if (t.kind === 'account-cost') return cashEffect(t).neg();
    if (t.kind === 'transfer' || t.kind === 'card') return t.fee.plus(t.tax).neg();
    if (t.kind === 'interest' || t.kind === 'dividend' || t.kind === 'saveback' || t.kind === 'bonus') return t.fee.neg();
    return null;
  });
  const saveback = total((t) => (t.kind === 'saveback' ? t.amount : null));
  const otherGifts = total((t) => (t.kind === 'bonus' ? t.amount : null));
  const gifts = saveback.plus(otherGifts);
  const dividends = total((t) => (t.kind === 'dividend' ? t.amount : null));
  const interest = total((t) => (t.kind === 'interest' ? t.amount : null));
  const oversold = sales.some((s) => s.missing.gt(0));
  const marketGain = oversold ? no('purchase-missing') : map(portfolioValue, (v) => v.plus(proceeds).minus(purchases));
  const gainBeforeCosts = map(marketGain, (m) => m.plus(gifts).plus(dividends).plus(interest));
  const totalGain = map(gainBeforeCosts, (g) => g.minus(orderFees).minus(allTaxes));
  const totalPaid = own.plus(orderFees).plus(purchaseTaxes);
  const unclassified = total((t) => (t.kind === 'unclassified' ? cashEffect(t) : null));

  let reconciliation: Reconciliation;
  if (!totalGain.ok || !portfolioValue.ok) {
    reconciliation = { status: 'not-possible', reason: !totalGain.ok ? totalGain.reason : 'price-missing' };
  } else if (txs.some((t) => t.kind === 'unclassified')) {
    reconciliation = { status: 'not-possible', reason: 'rows-need-an-answer' };
  } else {
    const left = portfolioValue.value.plus(cash).minus(transfersIn.minus(transfersOut).minus(cardSpending));
    const right = totalGain.value.minus(otherAccountCosts);
    const difference = left.minus(right);
    reconciliation = { status: difference.abs().gt(dec('0.05')) ? 'off' : 'ok', left, right, difference };
  }

  let running = ZERO;
  for (const t of txs) {
    running = running.plus(cashEffect(t));
    if (running.lt('-0.01')) {
      attention.push({ code: 'negative-cash', key: 'negative-cash', txIds: [t.id], options: [], detail: { date: t.date, amount: running.toFixed(2) } });
      break;
    }
  }

  return {
    day, holdings, sales, attention, reconciliation,
    rebuys: tax ? tax.rebuyBenefits(sales, rebuys, tradeById) : [],
    totals: {
      cash, deposits: transfersIn, withdrawals: transfersOut, cardSpending, portfolioValue, purchases, purchasesByClass, proceeds,
      ownMoney: own, reusable, roundUp: sum(holdings.map((h) => h.bySource.roundup ?? ZERO)), orderFees, purchaseTaxes, totalPaid,
      taxes: taxTotals, allTaxes, otherAccountCosts, marketGain, saveback, otherGifts, gifts, dividends, interest,
      totalGain, gainBeforeCosts, totalGainPct: ratio(totalGain, totalPaid), gainBeforeCostsPct: ratio(gainBeforeCosts, own), unclassified,
    },
  };
}
