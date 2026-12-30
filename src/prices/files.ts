import { z } from 'zod';
import type { PriceFile } from './book.ts';

// The files the daily job publishes. Each history file holds many securities, so asking for one
// does not reveal which of them somebody owns.
export const PARTS = 64;
export const EXCHANGE = 'Tradegate';

/** Which history file holds a security. Never change this without publishing all files again. */
export function partOf(isin: string): number {
  let hash = 0;
  for (const c of isin) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return hash % PARTS;
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const price = z.number().positive();

/** Newest price of every security, with the position of its day in `days` (newest first). */
export const latestSchema = z.object({
  version: z.literal(1), updated: z.string(), days: z.array(day).min(1), prices: z.record(z.string(), z.tuple([price, z.number().int().min(0)])),
});
export type Latest = z.infer<typeof latestSchema>;

/** Closes from `from` on, one per trading day in `days`. Null: no trade that day. */
export const partSchema = z.object({
  version: z.literal(1), days: z.array(day), closes: z.record(z.string(), z.object({ from: z.number().int().min(0), c: z.array(price.nullable()) })),
});
export type Part = z.infer<typeof partSchema>;

/**
 * Today's newest prices while the exchange is open, with their time in minutes after midnight in Germany.
 * Apart from the closes, because they still change. Empty when the exchange is closed.
 */
export const nowSchema = z.object({
  version: z.literal(1), updated: z.string(), day, prices: z.record(z.string(), z.tuple([price, z.number().int().min(0).max(1439)])),
});
export type Now = z.infer<typeof nowSchema>;

export type Closes = Record<string, string>;

/** JSON numbers keep every digit we need: the shortest text of the number is the price as published. */
export function closesIn(part: Part, isin: string): Closes | null {
  const entry = part.closes[isin];
  if (!entry) return null;
  const closes: Closes = {};
  entry.c.forEach((c, i) => {
    const date = part.days[entry.from + i];
    if (c !== null && date) closes[date] = String(c);
  });
  return closes;
}

/**
 * Adds the newest price to what the device already has. Returns null if days in between are missing,
 * so the full history has to be downloaded again.
 */
export function addLatest(closes: Closes, checkedUpTo: string, latest: Latest, isin: string): Closes | null {
  const [newest, before] = latest.days;
  if (!newest || checkedUpTo >= newest) return closes;
  if (!before || checkedUpTo < before) return null;
  const found = latest.prices[isin];
  return found && found[1] === 0 ? { ...closes, [newest]: String(found[0]) } : closes;
}

export const toPriceFile = (all: Map<string, Closes>): PriceFile =>
  Object.fromEntries([...all].map(([isin, closes]) => [isin, { exchange: EXCHANGE, closes }]));
