import type { Lot, SaleRecord } from '../../engine/lots.ts';
import type { RebuyBenefit, TaxModule, TaxPart } from '../../engine/tax.ts';
import type { Maybe, PriceLookup, Rebuy, Trade } from '../../engine/types.ts';
import { Decimal, ZERO, cents, sum } from '../../money.ts';
import { CAPITAL_GAINS_START, ORIGINAL_PRICE_UNTIL, REFERENCE_DAY, orderTaxRatesNear, rulesFor } from './config.ts';

const CENT = '0.01';
const year = (date: string) => Number(date.slice(0, 4));
const no = (reason: string): Maybe => ({ ok: false, reason });
const yes = (value: Decimal): Maybe => ({ ok: true, value });

/** Where the starting value of a lot comes from. */
export type Basis = 'purchase' | 'value-2025' | 'original-price';
export interface TaxedLot { date: string; shares: Decimal; proceeds: Decimal; cost: Decimal; gain: Decimal; basis: Basis }
export interface Belgium extends TaxModule {
  /** Gain on each lot at one price per share, or the reason why it is not known. */
  lotGains(isin: string, lots: Lot[], price: Decimal, day: string, withheld?: boolean): TaxedLot[] | string;
  saleLots(sale: SaleRecord): TaxedLot[] | string;
}

/** Belgian rules for a private investor. `prices` is only used for shares bought before 2026. */
export function belgium(prices: PriceLookup): Belgium {
  const isTaxed = (sale: SaleRecord) => sale.sell.date >= CAPITAL_GAINS_START;

  /** `withheld`: as the broker calculates it, without the choice for a higher original price. */
  function lotGains(isin: string, lots: Lot[], price: Decimal, day: string, withheld = false): TaxedLot[] | string {
    const result: TaxedLot[] = [];
    for (const lot of lots) {
      const proceeds = price.times(lot.shares);
      let { cost } = lot;
      let basis: Basis = 'purchase';
      if (lot.date < CAPITAL_GAINS_START) {
        const reference = prices(isin, REFERENCE_DAY);
        if (!reference.ok) return 'reference-price-missing';
        cost = reference.price.times(lot.shares);
        basis = 'value-2025';
        // A higher original price (the average of all shares held then) may lower a gain to zero. It never creates a loss.
        const original = (lot.average ?? lot.cost.div(lot.shares)).times(lot.shares);
        if (!withheld && day <= ORIGINAL_PRICE_UNTIL && original.gt(cost) && proceeds.gt(cost)) {
          cost = Decimal.min(original, proceeds);
          basis = 'original-price';
        }
      }
      result.push({ date: lot.date, shares: lot.shares, proceeds, cost, gain: proceeds.minus(cost), basis });
    }
    return result;
  }

  /** Every lot of a sale. Costs and taxes never count. */
  function saleLots(sale: SaleRecord, withheld = false): TaxedLot[] | string {
    if (!isTaxed(sale)) return 'before-capital-gains-tax';
    if (sale.missing.gt(0)) return 'purchase-missing';
    return lotGains(sale.sell.isin, sale.taxLots, sale.sell.amount.div(sale.sell.shares), sale.sell.date, withheld);
  }

  function gainOf(sale: SaleRecord, withheld: boolean): Maybe {
    const lots = saleLots(sale, withheld);
    return typeof lots === 'string' ? no(lots) : yes(sum(lots.map((l) => l.gain)));
  }
  const taxableGain = (sale: SaleRecord) => gainOf(sale, false);

  function splitTradeTax(trade: Trade, sale: SaleRecord | null): TaxPart[] {
    const charged = trade.tax.neg();
    if (charged.isZero()) return [];
    const rates = orderTaxRatesNear(year(trade.date));
    const size = trade.amount.abs();
    const tobFor = (t: { rate: Decimal; max: Decimal }) => Decimal.min(cents(size.times(t.rate)), t.max);
    const near = (a: Decimal, b: Decimal, margin = CENT) => a.minus(b).abs().lte(margin);

    const candidates = trade.assetClass === 'STOCK' ? [rates.tob.stock]
      : trade.assetClass === 'FUND' ? [rates.tob.low, rates.tob.high, rates.tob.stock] : [];
    for (const rate of candidates) if (near(charged, tobFor(rate))) return [{ kind: 'tob', amount: charged }];

    for (const rate of candidates) {
      const tob = tobFor(rate);
      const rest = charged.minus(tob);
      if (rest.lte(0)) continue;
      if (trade.kind === 'buy' && trade.assetClass === 'STOCK' && trade.isin.startsWith('FR')
        && near(rest, cents(size.times(rates.frenchTransactionTax)))) {
        return [{ kind: 'tob', amount: tob }, { kind: 'french-transaction-tax', amount: rest }];
      }
      if (sale) {
        const gain = gainOf(sale, true);
        if (gain.ok && gain.value.gt(0) && near(rest, gain.value.times(rates.capitalGainsRate), '0.02')) {
          return [{ kind: 'tob', amount: tob }, { kind: 'capital-gains-withheld', amount: rest }];
        }
      }
    }
    return [{ kind: 'unexplained', amount: charged }];
  }

  /** The newest shares of a sale are the ones bought back, as in the real cost record. */
  function split(sale: SaleRecord): { sold: Decimal; rebought: Decimal } | string {
    const lots = saleLots(sale);
    if (typeof lots === 'string') return lots;
    let toSell = sale.sell.shares.minus(sale.rebought);
    let sold = ZERO;
    let rebought = ZERO;
    for (const lot of lots) {
      const part = Decimal.min(toSell, lot.shares);
      const gain = lot.gain.times(part).div(lot.shares);
      sold = sold.plus(gain); rebought = rebought.plus(lot.gain.minus(gain)); toSell = toSell.minus(part);
    }
    return { sold, rebought };
  }

  function rebuyBenefits(sales: SaleRecord[], rebuys: Rebuy[], trades: Map<string, Trade>): RebuyBenefit[] {
    const saleById = new Map(sales.map((s) => [s.sell.id, s]));
    // Net gain already realised in the year, in time order. An unknown gain makes later answers unknown too.
    const realised = new Map<number, Maybe>();
    const result: RebuyBenefit[] = [];
    const orderCosts = (id: string, shares: Decimal): Decimal => {
      const trade = trades.get(id);
      if (!trade) return ZERO;
      const taxes = splitTradeTax(trade, saleById.get(id) ?? null).filter((p) => p.kind !== 'capital-gains-withheld');
      return trade.fee.neg().plus(sum(taxes.map((p) => p.amount))).times(shares).div(trade.shares);
    };
    for (const sale of [...sales].sort((a, b) => a.sell.at.localeCompare(b.sell.at))) {
      if (!isTaxed(sale)) continue;
      const y = year(sale.sell.date);
      const rules = rulesFor(y);
      const parts = split(sale);
      const before = realised.get(y) ?? yes(ZERO);
      let usedBySale = ZERO;
      for (const rebuy of rebuys.filter((r) => r.sellId === sale.sell.id)) {
        const costs = orderCosts(rebuy.sellId, rebuy.shares).plus(orderCosts(rebuy.buyId, rebuy.shares));
        const reason = typeof parts === 'string' ? parts : !before.ok ? before.reason : !rules ? 'rules-missing' : null;
        if (reason !== null || typeof parts === 'string' || !before.ok || !rules) {
          const none = no(reason ?? 'unknown');
          result.push({
            rebuy, costs, taxableGain: typeof parts === 'string' ? none : yes(parts.rebought.times(rebuy.shares).div(sale.rebought)),
            exemptionUsed: none, potentialTaxAvoided: none, netBenefit: none,
          });
          continue;
        }
        const gain = parts.rebought.times(rebuy.shares).div(sale.rebought);
        const left = Decimal.max(rules.exemption.minus(Decimal.max(before.value.plus(parts.sold), ZERO)).minus(usedBySale), ZERO);
        const used = Decimal.max(Decimal.min(gain, left), ZERO);
        usedBySale = usedBySale.plus(used);
        const avoided = used.times(rules.capitalGainsRate);
        result.push({
          rebuy, costs, taxableGain: yes(gain), exemptionUsed: yes(used),
          potentialTaxAvoided: yes(avoided), netBenefit: yes(avoided.minus(costs)),
        });
      }
      realised.set(y, typeof parts === 'string' ? no(parts) : before.ok ? yes(before.value.plus(parts.sold).plus(parts.rebought)) : before);
    }
    return result;
  }

  return { country: 'BE', referenceDay: REFERENCE_DAY, splitTradeTax, taxableGain, rebuyBenefits, lotGains, saleLots };
}
