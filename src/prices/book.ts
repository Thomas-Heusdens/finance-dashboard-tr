import { z } from 'zod';
import type { PriceLookup } from '../engine/types.ts';
import { dec } from '../money.ts';

/** Daily closes in euros: { "ISIN": { exchange, closes: { "2026-12-23": "171.2" } } } */
export const priceFileSchema = z.record(z.string(), z.object({
  exchange: z.string(),
  closes: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.string().regex(/^\d+(\.\d+)?$/)),
}));
export type PriceFile = z.infer<typeof priceFileSchema>;

/** A close older than this is not used: showing an old price as today's value would mislead. */
const MAX_AGE_DAYS = 10;

export function priceBook(file: PriceFile): PriceLookup {
  const days = new Map(Object.entries(file).map(([isin, p]) => [isin, Object.keys(p.closes).sort()]));
  return (isin, day) => {
    const entry = file[isin];
    if (!entry) return { ok: false, reason: 'price-missing' };
    const date = days.get(isin)?.findLast((d) => d <= day);
    const close = date && entry.closes[date];
    if (!date || !close) return { ok: false, reason: 'no-price-that-early' };
    if ((Date.parse(day) - Date.parse(date)) / 86_400_000 > MAX_AGE_DAYS) return { ok: false, reason: 'price-too-old' };
    return { ok: true, price: dec(close), date, exchange: entry.exchange };
  };
}

export const noPrices: PriceLookup = () => ({ ok: false, reason: 'price-missing' });
