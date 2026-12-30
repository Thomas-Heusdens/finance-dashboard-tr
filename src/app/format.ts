import type { Decimal } from '../money.ts';

export const LANGUAGES = ['en', 'fr', 'nl'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Belgian number and date formats in every language. */
export function formats(language: Language) {
  const words = `${language}-BE`;
  // "en-BE" mixes styles (1,234.50 but 3,4%), so English borrows the Dutch numbers: 1.234,50.
  const numbers = language === 'en' ? 'nl-BE' : words;
  const euro = new Intl.NumberFormat(numbers, { style: 'currency', currency: 'EUR' });
  const signedEuro = new Intl.NumberFormat(numbers, { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero' });
  const wholeEuro = new Intl.NumberFormat(numbers, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const signedWholeEuro = new Intl.NumberFormat(numbers, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, signDisplay: 'exceptZero' });
  const percent = new Intl.NumberFormat(numbers, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const share = new Intl.NumberFormat(numbers, { style: 'percent', maximumFractionDigits: 1 });
  const rate = new Intl.NumberFormat(numbers, { style: 'percent', minimumFractionDigits: 2 });
  const whole = new Intl.NumberFormat(numbers, { maximumFractionDigits: 0 });
  const euroPrice = new Intl.NumberFormat(numbers, { style: 'currency', currency: 'EUR', maximumFractionDigits: 8 });
  const small = new Intl.NumberFormat(numbers, { maximumFractionDigits: 2 });
  const dayMonth = new Intl.DateTimeFormat(words, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const quantity = new Intl.NumberFormat(numbers, { maximumFractionDigits: 6 });
  const date = new Intl.DateTimeFormat(words, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shortDate = new Intl.DateTimeFormat(words, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const monthYear = new Intl.DateTimeFormat(words, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const month = new Intl.DateTimeFormat(words, { month: 'short', timeZone: 'UTC' });
  // Strings keep every digit; Intl accepts them without going through a floating-point number.
  const text = (d: Decimal, digits: number) => d.toFixed(digits) as `${number}`;
  const at = (day: string) => new Date(`${day}T00:00:00Z`);
  return {
    euro: (d: Decimal) => euro.format(text(d, 2)),
    signedEuro: (d: Decimal) => signedEuro.format(text(d, 2)),
    /** Without cents, for a look far ahead. */
    wholeEuro: (d: Decimal, sign = false) => (sign ? signedWholeEuro : wholeEuro).format(text(d, 0)),
    /** From low to high with one euro sign: "€ 70.100 – 102.000". */
    range: (low: Decimal, high: Decimal) => (low.toFixed(0) === high.toFixed(0) ? wholeEuro.format(text(low, 0))
      : language === 'fr' ? `${whole.format(text(low, 0))} – ${wholeEuro.format(text(high, 0))}` : `${wholeEuro.format(text(low, 0))} – ${whole.format(text(high, 0))}`),
    percent: (d: Decimal) => percent.format(text(d, 6)),
    /** A part of a whole, without a sign. */
    share: (d: Decimal) => share.format(text(d, 6)),
    rate: (d: Decimal) => rate.format(text(d, 6)),
    /** A number to edit in a field, with a decimal comma. */
    field: (value: string) => value.replace('.', ','),
    typedPrice: (price: string) => euroPrice.format(price as `${number}`),
    /** A number of shares, with as many decimals as needed. */
    quantity: (d: Decimal) => quantity.format(text(d, 6)),
    /** Numbers along an axis: whole, or with decimals when the prices are small. */
    axis: (n: number) => (Number.isInteger(n) ? whole : small).format(n),
    date: (day: string) => date.format(at(day)),
    shortDate: (day: string) => shortDate.format(at(day)),
    dayMonth: (day: string) => dayMonth.format(at(day)),
    /** "2026-12" as December 2026. */
    monthYear: (month: string) => monthYear.format(at(`${month}-01`)),
    month: (day: string) => month.format(at(day)),
  };
}
export type Formats = ReturnType<typeof formats>;
