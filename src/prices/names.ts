import { z } from 'zod';

// Names of the securities with a price, to search in on the device itself.

/** ISIN, name, stock or fund, and other words it is known by. The most traded ones come first. */
export const namesSchema = z.object({ version: z.literal(1), updated: z.string(), rows: z.array(z.tuple([z.string(), z.string(), z.enum(['S', 'F']), z.string()])) });
export type Names = z.infer<typeof namesSchema>;
export type NameRow = Names['rows'][number];

/** Lower case without accents: "Moët" is found with "moet". */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const wordsOf = (text: string) => plain(text).split(/[^\p{L}\p{N}&]+/u).filter(Boolean);

/** Every typed word must start a word of the name. An exact start of the name comes first. */
export function searchNames(rows: NameRow[], query: string, limit = 8): NameRow[] {
  const typed = wordsOf(query);
  if (typed.length === 0 || plain(query).trim().length < 2) return [];
  const code = query.trim().toUpperCase();
  const start = plain(query).trim();
  const found: { row: NameRow; rank: number }[] = [];
  for (const row of rows) {
    if (row[0] === code) return [row];
    const name = wordsOf(row[1]);
    const all = [...name, ...row[3].split(' ')];
    if (!typed.every((w) => all.some((x) => x.startsWith(w)))) continue;
    found.push({ row, rank: name[name[0] === 'the' ? 1 : 0] === typed[0] ? 0 : plain(row[1]).startsWith(start) ? 1 : typed.every((w) => name.some((x) => x.startsWith(w))) ? 2 : 3 });
  }
  return found.sort((a, b) => a.rank - b.rank).slice(0, limit).map((x) => x.row);
}
