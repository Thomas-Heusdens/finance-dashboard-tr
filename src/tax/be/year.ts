import type { SaleRecord } from '../../engine/lots.ts';
import type { Snapshot } from '../../engine/snapshot.ts';
import type { Dividend, Interest, Ledger, Maybe } from '../../engine/types.ts';
import { Decimal, ZERO, cents, sum } from '../../money.ts';
import { FIRST_YEAR, rulesFor } from './config.ts';
import type { Belgium, TaxedLot } from './index.ts';

const no = (reason: string): Maybe => ({ ok: false, reason });
const yes = (value: Decimal): Maybe => ({ ok: true, value });
const map = (m: Maybe, f: (v: Decimal) => Decimal): Maybe => (m.ok ? yes(f(m.value)) : m);
export const yearOf = (date: string) => Number(date.slice(0, 4));

/** How a net gain uses the exemptions. The carried-over part always goes first (circular 2026/C/74, point 98). */
export function useExemptions(net: Decimal, yearly: Decimal, carried: Decimal) {
  const gain = Decimal.max(net, ZERO);
  const usedCarried = Decimal.min(gain, carried);
  const usedYearly = Decimal.min(gain.minus(usedCarried), yearly);
  return { usedCarried, usedYearly, taxable: gain.minus(usedCarried).minus(usedYearly) };
}
/** The extra exemption added to the next year. Only using the yearly exemption makes it smaller (points 96 and 97). */
export const newCarryOver = (extra: Decimal, usedYearly: Decimal) => Decimal.max(extra.minus(usedYearly), ZERO);

export interface YearSale {
  sale: SaleRecord;
  /** Oldest shares first. Null: the gain is not known, see `gain`. */
  lots: TaxedLot[] | null;
  cost: Maybe;
  gain: Maybe;
  /** The 10% the broker held back on this sale. */
  withheld: Decimal;
}
export interface TaxYear {
  year: number;
  sales: YearSale[];
  dividends: Dividend[];
  interest: Interest[];
  gains: Maybe;
  losses: Maybe;
  /** Gains minus losses. Below zero, the rest of the loss is gone at the end of the year. */
  net: Maybe;
  exemption: Maybe;
  /** Extra exemption that came from earlier years. */
  carriedIn: Maybe;
  usedCarried: Maybe;
  usedYearly: Maybe;
  /** Gain that can still be realised this year without tax. Losses of this year make room too. */
  room: Maybe;
  taxable: Maybe;
  due: Maybe;
  withheld: Decimal;
  /** Withheld too much: may be claimed back. Withheld too little: still to pay. One of the two is zero. */
  claimBack: Maybe;
  toPay: Maybe;
  /** Extra exemption for the next year if nothing more is sold. */
  carriedOut: Maybe;
}

/** One calendar year of the Belgian capital gains tax, for this account only. */
export function taxYear(be: Belgium, s: Snapshot, ledger: Ledger, year: number): TaxYear {
  const sales = s.sales.filter((x) => yearOf(x.sell.date) === year).sort((a, b) => a.sell.at.localeCompare(b.sell.at)).map((sale): YearSale => {
    const lots = be.saleLots(sale);
    const known = typeof lots !== 'string';
    return {
      sale, lots: known ? lots : null,
      cost: known ? yes(sum(lots.map((l) => l.cost))) : no(lots), gain: known ? yes(sum(lots.map((l) => l.gain))) : no(lots),
      withheld: sum(be.splitTradeTax(sale.sell, sale).filter((p) => p.kind === 'capital-gains-withheld').map((p) => p.amount)),
    };
  });
  const inYear = ledger.txs.filter((t) => t.date <= s.day && yearOf(t.date) === year);
  const unknown = sales.map((x) => x.gain).find((g) => !g.ok);
  const part = (pick: (g: Decimal) => boolean): Maybe => unknown ?? yes(sum(sales.flatMap((x) => (x.gain.ok && pick(x.gain.value) ? [x.gain.value] : []))));
  const gains = part((g) => g.gt(0));
  const losses = part((g) => g.lt(0));
  const net = part(() => true);
  const rules = rulesFor(year);
  const reason = year < FIRST_YEAR ? 'before-capital-gains-tax' : !net.ok ? net.reason : !rules ? 'rules-missing' : null;

  // Only 2026 can pass something on to 2027 so far. Later years need the amounts of 2027 first.
  const carriedIn = year === FIRST_YEAR ? yes(ZERO) : year === FIRST_YEAR + 1 ? taxYear(be, s, ledger, FIRST_YEAR).carriedOut : no(year < FIRST_YEAR ? 'before-capital-gains-tax' : 'rules-missing');
  const withheld = sum(sales.map((x) => x.withheld));
  const base = {
    year, sales, gains, losses, net, carriedIn, withheld,
    dividends: inYear.filter((t) => t.kind === 'dividend'), interest: inYear.filter((t) => t.kind === 'interest'),
  };
  if (reason !== null || !rules || !net.ok || !carriedIn.ok) {
    const none = no(reason ?? (carriedIn.ok ? 'rules-missing' : carriedIn.reason));
    return {
      ...base, exemption: rules ? yes(rules.exemption) : none,
      usedCarried: net.ok && carriedIn.ok ? yes(Decimal.min(Decimal.max(net.value, ZERO), carriedIn.value)) : none,
      usedYearly: none, room: none, taxable: none, due: none, claimBack: none, toPay: none, carriedOut: none,
    };
  }
  const used = useExemptions(net.value, rules.exemption, carriedIn.value);
  const due = cents(used.taxable.times(rules.capitalGainsRate));
  return {
    ...base, exemption: yes(rules.exemption), usedCarried: yes(used.usedCarried), usedYearly: yes(used.usedYearly),
    room: yes(Decimal.max(rules.exemption.plus(carriedIn.value).minus(net.value), ZERO)),
    taxable: yes(used.taxable), due: yes(due),
    claimBack: yes(Decimal.max(withheld.minus(due), ZERO)), toPay: yes(Decimal.max(due.minus(withheld), ZERO)),
    carriedOut: yes(carriedIn.value.minus(used.usedCarried).plus(newCarryOver(rules.nextCarryOver, used.usedYearly))),
  };
}

/** Gross, tax and net of a list of dividends or interest payments. */
export const incomeOf = (rows: (Dividend | Interest)[]) => {
  const gross = sum(rows.map((r) => r.amount));
  const tax = sum(rows.map((r) => r.tax.neg()));
  return { gross, tax, net: gross.minus(tax) };
};
export const minusMaybe = (m: Maybe, d: Decimal) => map(m, (v) => v.minus(d));
