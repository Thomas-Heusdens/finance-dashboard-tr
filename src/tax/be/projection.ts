import type { Snapshot } from '../../engine/snapshot.ts';
import type { Maybe } from '../../engine/types.ts';
import { Decimal, ZERO, cents, sum } from '../../money.ts';
import type { YearRules } from './config.ts';
import type { Belgium } from './index.ts';

/**
 * Taxable gain if everything were sold at today's prices. Without the choice for a higher original price,
 * because that choice ends in 2030.
 */
export function openGain(be: Belgium, s: Snapshot): Maybe {
  let total = ZERO;
  for (const h of s.holdings.filter((x) => !x.closed)) {
    const lots = h.price.ok ? be.lotGains(h.isin, h.taxLots, h.price.value, s.day, true) : h.price.reason;
    if (typeof lots === 'string') return { ok: false, reason: lots };
    total = total.plus(sum(lots.map((l) => l.gain)));
  }
  return { ok: true, value: total };
}

export interface FinalTax { gain: Decimal; exemption: Decimal; taxable: Decimal; tax: Decimal }
/**
 * Capital gains tax when everything is sold in one year, with the rules known today. The law raises the exemption
 * with prices, so it grows with the inflation the user chose. Carried-over exemption is left out: the tax can be lower.
 */
export function taxAtEnd(gain: Decimal, rules: YearRules, inflation: Decimal, years: number): FinalTax {
  const exemption = cents(rules.exemption.times(inflation.plus(1).pow(years)));
  const taxable = Decimal.max(gain.minus(exemption), ZERO);
  return { gain, exemption, taxable, tax: cents(taxable.times(rules.capitalGainsRate)) };
}
