import { z } from 'zod';

// The file the app exports. It holds rules, notes and trigger prices: never quantities, amounts or purchases.
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d));
const price = z.string().regex(/^\d{1,9}(\.\d{1,8})?$/).refine((p) => Number(p) > 0);
const percent = z.string().regex(/^\d{1,2}(\.\d{1,2})?$/).refine((p) => Number(p) > 0);

const rule = z.discriminatedUnion('kind', [
  /** A fall of `percent` since the day it was added, when it cost `from`. */
  z.strictObject({ kind: z.literal('since-added'), percent, from: price, since: day }),
  /** A price to reach. `down`: it has to fall to it. `up`: it has to rise to it. */
  z.strictObject({ kind: z.literal('target'), price, direction: z.enum(['down', 'up']) }),
  /** For something owned: a price below the own average. Only the price is in the file, not how it was found. */
  z.strictObject({ kind: z.literal('below'), price }),
  /** A fall of `percent` from the highest close of the last 90 days. */
  z.strictObject({ kind: z.literal('high'), percent }),
  z.strictObject({ kind: z.literal('results'), date: day }),
  z.strictObject({ kind: z.literal('reminder'), date: day, text: z.string().max(300) }),
]);
export type Rule = z.infer<typeof rule>;
export type PriceRule = Exclude<Rule, { kind: 'results' | 'reminder' }>;

const item = z.strictObject({
  isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/), name: z.string().min(1).max(120), note: z.string().max(1000).optional(), rules: z.array(rule).max(10),
});
export type Item = z.infer<typeof item>;

export const watchlistSchema = z.strictObject({
  version: z.literal(1), made: day, language: z.enum(['en', 'fr', 'nl']), items: z.array(item).max(300),
}).refine((w) => new Set(w.items.map((i) => i.isin)).size === w.items.length, 'the same security is in the file twice');
export type Watchlist = z.infer<typeof watchlistSchema>;
