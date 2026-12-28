import { dec } from '../../money.ts';

// Every Belgian rate and limit, by year, with its source. Checked on 28 December 2026.
export const SOURCES = {
  capitalGains: 'https://fin.belgium.be/fr/particuliers/declaration-impot/revenus/taxe-plus-values',
  tob: 'https://finances.belgium.be/fr/experts_partenaires/investisseurs/taxe-sur-les-operations-de-bourse',
  frenchTransactionTax: 'https://bofip.impots.gouv.fr/doctrine/pgp/14605-PGP',
} as const;

const TOB = {
  low: { rate: dec('0.0012'), max: dec(1300) },
  stock: { rate: dec('0.0035'), max: dec(1600) },
  high: { rate: dec('0.0132'), max: dec(4000) },
};

export const CAPITAL_GAINS_START = '2026-01-01';
/** Shares bought before the start use their value on this day. */
export const REFERENCE_DAY = '2025-12-31';

const YEARS = {
  2026: {
    capitalGainsRate: dec('0.10'),
    exemption: dec(10000),
    carryOverPerYear: dec(1000),
    exemptionMaximum: dec(15000),
    tob: TOB,
    frenchTransactionTax: dec('0.004'),
  },
};
export type YearRules = (typeof YEARS)[2026];

/** Rules of exactly this year, or null when they are not in the file yet. */
export const rulesFor = (year: number): YearRules | null => (YEARS as Record<number, YearRules>)[year] ?? null;

/**
 * Order tax rates, only to recognise a tax the broker already charged. The result is checked against the
 * real amount, so using the nearest known year is safe here. Never use this for estimates.
 */
export function orderTaxRatesNear(year: number): Pick<YearRules, 'tob' | 'frenchTransactionTax' | 'capitalGainsRate'> {
  const known = Object.keys(YEARS).map(Number).sort((a, b) => Math.abs(a - year) - Math.abs(b - year));
  return YEARS[known[0] as 2026];
}
