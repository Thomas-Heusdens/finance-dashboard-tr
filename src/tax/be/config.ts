import { dec } from '../../money.ts';

// Every Belgian rate and limit, by year, with its source. Checked on 29 December 2026.
export const SOURCES = {
  capitalGains: 'https://fin.belgium.be/fr/particuliers/declaration-impot/revenus/taxe-plus-values',
  /** Circular 2026/C/74: exemption order, carry-over, FIFO, losses, shares bought before 2026, free choice of the moment. */
  circular: 'https://www.minfin.fgov.be/myminfin-web/pages/public/fisconet/document/d52fa056-d8bf-4115-a68e-8d20c8b83e9d',
  /** Circular 2026/C/94: the 10% held back by the broker, opt-in and opt-out. */
  withholding: 'https://www.minfin.fgov.be/myminfin-web/pages/public/fisconet/document/1db004b0-c129-49aa-b6d8-f5d9e975a211',
  tob: 'https://finances.belgium.be/fr/experts_partenaires/investisseurs/taxe-sur-les-operations-de-bourse',
  frenchTransactionTax: 'https://bofip.impots.gouv.fr/doctrine/pgp/14605-PGP',
} as const;

const TOB = {
  low: { rate: dec('0.0012'), max: dec(1300) },
  stock: { rate: dec('0.0035'), max: dec(1600) },
  high: { rate: dec('0.0132'), max: dec(4000) },
};
export type TobKind = keyof typeof TOB;

export const CAPITAL_GAINS_START = '2026-01-01';
export const FIRST_YEAR = 2026;
/** Shares bought before the start use their value on this day. */
export const REFERENCE_DAY = '2025-12-31';
/** Up to this day, a higher original price may be used for shares bought before the start. */
export const ORIGINAL_PRICE_UNTIL = '2030-12-31';

const YEARS = {
  2026: {
    capitalGainsRate: dec('0.10'),
    exemption: dec(10000),
    /** Extra exemption that can be added to the next year (2027). Circular 2026/C/74, point 94. */
    nextCarryOver: dec(1000),
    tob: TOB,
    frenchTransactionTax: dec('0.004'),
  },
  // 2027: the indexed exemption was not published yet on 29 December 2026. Add it with its source once it is.
};
export type YearRules = (typeof YEARS)[2026];

/** Rules of exactly this year, or null when they are not in the file yet. */
export const rulesFor = (year: number): YearRules | null => (YEARS as Record<number, YearRules>)[year] ?? null;

/** The newest rules up to this year, only for a look far ahead. The page says from which year they are. */
export function latestRules(year: number): { year: number; rules: YearRules } {
  const known = Object.keys(YEARS).map(Number).filter((y) => y <= Math.max(year, FIRST_YEAR)).sort((a, b) => b - a)[0] ?? FIRST_YEAR;
  return { year: known, rules: YEARS[known as 2026] };
}

/**
 * Order tax rates, only to recognise a tax the broker already charged. The result is checked against the
 * real amount, so using the nearest known year is safe here. Never use this for estimates.
 */
export function orderTaxRatesNear(year: number): Pick<YearRules, 'tob' | 'frenchTransactionTax' | 'capitalGainsRate'> {
  const known = Object.keys(YEARS).map(Number).sort((a, b) => Math.abs(a - year) - Math.abs(b - year));
  return YEARS[known[0] as 2026];
}
