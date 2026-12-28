import type { SaleRecord } from '../../engine/lots.ts';
import type { RebuyBenefit, TaxModule, TaxPart } from '../../engine/tax.ts';
import type { Maybe, PriceLookup, Rebuy, Trade } from '../../engine/types.ts';
import { Decimal, ZERO, cents, sum } from '../../money.ts';
import { CAPITAL_GAINS_START, REFERENCE_DAY, orderTaxRatesNear, rulesFor } from './config.ts';

const CENT = '0.01';
const year = (date: string) => Number(date.slice(0, 4));
const no = (reason: string): Maybe => ({ ok: false, reason });
const yes = (value: Decimal): Maybe => ({ ok: true, value });

/** Belgian rules for a private investor. `prices` is only used for shares bought before 2026. */
export function belgium(prices: PriceLookup): TaxModule {
  const isTaxed = (sale: SaleRecord) => sale.sell.date >= CAPITAL_GAINS_START;

  /** Taxable gain for each share lot of a sale. Costs and taxes never count. */
  function lotGains(sale: SaleRecord): { shares: Decimal; gain: Decimal }[] | string {
    if (!isTaxed(sale)) return 'before-capital-gains-tax';
    if (sale.missing.gt(0)) return 'purchase-missing';
    const result = [];
    for (const lot of sale.taxLots) {
      const proceeds = sale.sell.amount.times(lot.shares).div(sale.sell.shares);
      let gain = proceeds.minus(lot.cost);
      if (lot.date < CAPITAL_GAINS_START) {
        const reference = prices(sale.sell.isin, REFERENCE_DAY);
        if (!reference.ok) return 'reference-price-missing';
        const value = reference.price.times(lot.shares);
        if (value.gte(lot.cost)) gain = proceeds.minus(value);
        // Higher original price: it may be used, but never creates a deductible loss.
        else if (gain.lt(0)) {
          // Sold below the reference value too: the official page doesn't say which loss counts.
          if (proceeds.lt(value)) return 'reference-rule-unclear';
          gain = ZERO;
        }
      }
      result.push({ shares: lot.shares, gain });
    }
    return result;
  }

  function taxableGain(sale: SaleRecord): Maybe {
    const lots = lotGains(sale);
    return typeof lots === 'string' ? no(lots) : yes(sum(lots.map((l) => l.gain)));
  }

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
        const gain = taxableGain(sale);
        if (gain.ok && gain.value.gt(0) && near(rest, gain.value.times(rates.capitalGainsRate), '0.02')) {
          return [{ kind: 'tob', amount: tob }, { kind: 'capital-gains-withheld', amount: rest }];
        }
      }
    }
    return [{ kind: 'unexplained', amount: charged }];
  }

  /** The newest shares of a sale are the ones bought back, as in the real cost record. */
  function split(sale: SaleRecord): { sold: Decimal; rebought: Decimal } | string {
    const lots = lotGains(sale);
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

  return { country: 'BE', splitTradeTax, taxableGain, rebuyBenefits };
}
