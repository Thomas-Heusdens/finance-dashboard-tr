import { Decimal } from 'decimal.js';

// Exact decimals everywhere. 40 digits is far more than any amount or share quantity needs.
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export const ZERO = new Decimal(0);
export const dec = (value: string | number | Decimal): Decimal => new Decimal(value);
export const sum = (values: Iterable<Decimal>): Decimal => {
  let total = ZERO;
  for (const v of values) total = total.plus(v);
  return total;
};
export const cents = (value: Decimal): Decimal => value.toDecimalPlaces(2);
