import type { PriceLookup } from '../../engine/types.ts';
import { dec } from '../../money.ts';
import { priceBook } from '../../prices/book.ts';
import { addLatest, closesIn, latestSchema, partOf, partSchema, toPriceFile } from '../../prices/files.ts';
import type { Latest, Part } from '../../prices/files.ts';
import type { StoredPrices, TypedPrice } from './db.ts';

/** Published prices, plus prices typed by hand. The newest one counts; on the same day the typed one does. */
export function lookupOf(stored: StoredPrices[], typed: TypedPrice[]): PriceLookup {
  const published = priceBook(toPriceFile(new Map(stored.map((s) => [s.isin, s.closes]))));
  const byHand: Record<string, { exchange: string; closes: Record<string, string> }> = {};
  for (const t of typed) (byHand[t.isin] ??= { exchange: 'typed', closes: {} }).closes[t.day] = t.price;
  const own = priceBook(byHand);
  return (isin, day) => {
    const a = published(isin, day);
    const b = own(isin, day);
    if (!b.ok) return a.ok || a.reason === 'price-too-old' ? a : b.reason === 'price-too-old' ? b : a;
    return a.ok && a.date > b.date ? a : b;
  };
}

/** Reads "12,50", "1.234,50" and "12.50". Null when it is not clearly a price: "1.234" can mean two things. */
export function readPrice(text: string): string | null {
  const number = readNumber(text);
  return number && dec(number).gt(0) ? number : null;
}
/** The same, but zero is allowed. */
export function readNumber(text: string): string | null {
  const t = text.replace(/[\s€\u00a0\u202f]/g, '');
  if (/^\d{1,3}\.\d{3}$/.test(t)) return null;
  const plain = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replaceAll('.', '').replace(',', '.') : t.replace(',', '.');
  return /^\d{1,9}(\.\d{1,8})?$/.test(plain) ? dec(plain).toFixed() : null;
}

export type FetchFile = (name: string) => Promise<unknown>;
/** From the app's own site only. */
export const fetchFile: FetchFile = async (name) => {
  const r = await fetch(`${import.meta.env.BASE_URL}prices/${name}`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

/** Brings the prices of these securities up to date, downloading as little as possible. */
export async function updatePrices(isins: string[], stored: StoredPrices[], get: FetchFile): Promise<{ rows: StoredPrices[]; latest: Latest }> {
  const latest = latestSchema.parse(await get('latest.json'));
  const newest = latest.days[0] ?? '';
  const have = new Map(stored.map((s) => [s.isin, s]));
  const parts = new Map<number, Promise<Part>>();
  const rows = await Promise.all(isins.map(async (isin): Promise<StoredPrices> => {
    const known = have.get(isin);
    const added = known && addLatest(known.closes, known.checkedUpTo, latest, isin);
    if (known && added) return { isin, closes: added, checkedUpTo: known.checkedUpTo > newest ? known.checkedUpTo : newest };
    const n = partOf(isin);
    if (!parts.has(n)) parts.set(n, get(`${n}.json`).then((p) => partSchema.parse(p)));
    const part = await parts.get(n)!;
    // Older closes stay, even if the source no longer has them.
    return { isin, closes: { ...known?.closes, ...closesIn(part, isin) }, checkedUpTo: part.days.at(-1) ?? newest };
  }));
  return { rows, latest };
}

/** Checks the last digit of an ISIN, so a typing mistake is noticed. */
export function isIsin(code: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(code)) return false;
  const digits = [...code].map((c) => parseInt(c, 36)).join('');
  const total = [...digits].reverse().reduce((n, d, i) => { const x = Number(d) * (i % 2 ? 2 : 1); return n + (x > 9 ? x - 9 : x); }, 0);
  return total % 10 === 0;
}
