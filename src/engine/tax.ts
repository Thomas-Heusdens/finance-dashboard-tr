import type { SaleRecord } from './lots.ts';
import type { Maybe, Rebuy, Trade } from './types.ts';
import type { Decimal } from '../money.ts';

/** Kinds of tax on a trade. Other countries can add their own. */
export type TaxKind = 'tob' | 'french-transaction-tax' | 'capital-gains-withheld' | 'unexplained'
  /** Used when the tax module is switched off. */
  | 'not-split';
export interface TaxPart { kind: TaxKind; amount: Decimal }

export interface RebuyBenefit {
  rebuy: Rebuy;
  /** Taxable gain realised by selling the shares that were bought back. */
  taxableGain: Maybe;
  exemptionUsed: Maybe;
  costs: Decimal;
  potentialTaxAvoided: Maybe;
  netBenefit: Maybe;
}

/** One country's rules. The calculations work without it when tax is switched off. */
export interface TaxModule {
  country: string;
  /** The day on which these rules look at the whole position, for shares bought before the tax existed. */
  referenceDay: string;
  splitTradeTax(trade: Trade, sale: SaleRecord | null): TaxPart[];
  taxableGain(sale: SaleRecord): Maybe;
  rebuyBenefits(sales: SaleRecord[], rebuys: Rebuy[], trades: Map<string, Trade>): RebuyBenefit[];
}
