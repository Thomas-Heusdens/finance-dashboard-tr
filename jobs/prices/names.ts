// Names for the search of the watchlist, from ESMA's public register of securities (FIRDS).
import { createInflateRaw } from 'node:zlib';
import { z } from 'zod';
import { wordsOf } from '../../src/prices/names.ts';
import type { NameRow } from '../../src/prices/names.ts';

const REGISTER = 'https://registers.esma.europa.eu/solr/esma_registers_firds_files/select';
const HOST = 'https://firds.esma.europa.eu/firds/';

export interface Found { names: Map<string, number>; cfi: string }

/** The text of the first file in a zip, piece by piece: it is far larger than the zip. */
export async function* unzip(zip: Buffer): AsyncGenerator<string> {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error('names: not a zip file');
  const entry = zip.readUInt32LE(end + 16);
  const size = zip.readUInt32LE(entry + 20);
  const local = zip.readUInt32LE(entry + 42);
  const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const stream = createInflateRaw();
  stream.end(zip.subarray(from, from + size));
  for await (const piece of stream.setEncoding('utf8')) yield piece as string;
}

const XML: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const field = (record: string, tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(record)?.[1]?.replace(/&(\w+);/g, (all, k: string) => XML[k] ?? all).trim();

/** Collects every name that exchanges use for the wanted securities. */
export async function readRegister(pieces: AsyncIterable<string>, wanted: Set<string>, found: Map<string, Found>) {
  let rest = '';
  for await (const piece of pieces) {
    rest += piece;
    for (let i = rest.indexOf('</RefData>'); i >= 0; i = rest.indexOf('</RefData>')) {
      const record = rest.slice(rest.indexOf('<RefData>') + 1, i);
      rest = rest.slice(i + 10);
      const isin = /<Id>([A-Z0-9]{12})<\/Id>/.exec(record)?.[1];
      const name = field(record, 'FullNm');
      if (!isin || !name || !wanted.has(isin)) continue;
      const one = found.get(isin) ?? { names: new Map<string, number>(), cfi: field(record, 'ClssfctnTp') ?? '' };
      one.names.set(name, (one.names.get(name) ?? 0) + 1);
      found.set(isin, one);
    }
  }
}

/** What German and other exchanges add behind a name: "Registered Shares o.N.", "Aandelen op naam EO -,09". */
const TAIL = /[\s,]+(?:Registered|Reg\.|Shares|Shs|SHRS|Inhaber|Aandelen|Actions|Aktien|Namens|Vink\.|Acciones|Azioni|Navne|Nam\.|Bearer|Sponsored|DL|EO|SF|LS|o\.\s?N\.).*$/;
const NOISE = new Set(['the', 'registered', 'shares', 'shs', 'shrs', 'reg', 'inhaber', 'aktien', 'actions', 'aandelen', 'port', 'porteur', 'au', 'op', 'naam', 'dl', 'eo', 'sh', 'sf', 'ls', 'n', 'o', 'a', 's', 'v']);

/** The clearest of all the names, and every other word it is known by. */
export function pickName({ names, cfi }: Found): { name: string; words: string } {
  const options = [...names].map(([full, count]) => {
    const name = full.replace(TAIL, '').replace(/\/The$/, '').replace(/\s+/g, ' ').replace(/ETFS$/, 'ETF').trim() || full;
    const lower = (name.match(/\p{Ll}/gu) ?? []).length / Math.max(name.length, 1);
    // Ordinary writing beats capitals, a name without a tail beats one that was cut, and shortened words lose.
    const score = (lower > 0.3 ? 40 : 0) + (name === full.trim() ? 20 : 0) - 12 * (name.match(/\p{Ll}\.(?=\s|\p{Lu})/gu) ?? []).length - (name.length > 70 ? 20 : 0) + Math.min(count, 10) + Math.min(name.length, 40) / 10;
    return { name, score };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let name = options[0]?.name ?? '';
  // Share classes of a fund often have the same name. The official code says what happens with dividends.
  const pays = cfi.startsWith('C') ? { G: '(Acc)', I: '(Dist)' }[cfi[3] ?? ''] : undefined;
  if (pays && !/\b(acc|dist|dis|inc)\b/i.test(name)) name = `${name} ${pays}`;
  const own = new Set(wordsOf(name));
  const words = [...new Set([...names.keys()].flatMap(wordsOf))].filter((w) => !own.has(w) && !NOISE.has(w) && !/^\d+$/.test(w) && w.length > 1);
  return { name: name.slice(0, 100), words: words.slice(0, 12).join(' ') };
}

export function buildNames(found: Map<string, Found>): NameRow[] {
  const venues = (f: Found) => [...f.names.values()].reduce((a, b) => a + b, 0);
  return [...found].sort(([a, x], [b, y]) => venues(y) - venues(x) || a.localeCompare(b)).map(([isin, f]) => {
    const { name, words } = pickName(f);
    return [isin, name, f.cfi.startsWith('C') ? 'F' : 'S', words];
  });
}

const listSchema = z.object({ response: z.object({ docs: z.array(z.object({ file_name: z.string(), publication_date: z.string().optional(), download_link: z.string().optional() })) }) });

/** Downloads the newest full files of shares (E) and funds (C): about 15 MB. */
export async function downloadNames(wanted: Set<string>, today: string): Promise<NameRow[]> {
  const from = new Date(Date.parse(today) - 15 * 86_400_000).toISOString().slice(0, 10);
  const query = new URLSearchParams({ q: '*', fq: `publication_date:[${from}T00:00:00Z TO ${today}T23:59:59Z]`, wt: 'json', rows: '500' });
  const get = async (url: string) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`names: HTTP ${r.status}`);
    return r;
  };
  const docs = listSchema.parse(await (await get(`${REGISTER}?${query}`)).json()).response.docs.flatMap((d) => (d.publication_date && d.download_link ? [{ file_name: d.file_name, publication_date: d.publication_date, download_link: d.download_link }] : []));
  const found = new Map<string, Found>();
  for (const kind of ['E', 'C']) {
    const mine = docs.filter((d) => d.file_name.startsWith(`FULINS_${kind}_`) && d.download_link.startsWith(HOST));
    const newest = mine.map((d) => d.publication_date).sort().at(-1);
    if (!newest) throw new Error(`names: no file for ${kind}`);
    for (const d of mine.filter((x) => x.publication_date === newest)) {
      await readRegister(unzip(Buffer.from(await (await get(d.download_link)).arrayBuffer())), wanted, found);
    }
  }
  return buildNames(found);
}
