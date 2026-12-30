// The price job, about once an hour on trading days. Runs on GitHub, never on a user's device:
//   SPARCERO_KEY=... node jobs/prices/run.ts [--previous https://the-site/prices/latest.json]
// Writes public/prices/. Exits with an error, writing nothing, if the data looks wrong.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { z } from 'zod';
import { latestSchema, nowSchema, partSchema } from '../../src/prices/files.ts';
import type { Latest } from '../../src/prices/files.ts';
import { buildFiles, buildNow, isClosed, nowLooksWrong, problems } from './build.ts';
import type { History, LastTrades } from './build.ts';
import { namesSchema } from '../../src/prices/names.ts';
import type { Names } from '../../src/prices/names.ts';
import { downloadNames } from './names.ts';

const API = 'https://mifid.sparcero.com/api/1.0';
const VENUE = 'TGAT';
const OUT = 'public/prices';
const BATCH = 100;
const AT_ONCE = 4;

const { values } = parseArgs({ options: { previous: { type: 'string' } } });
const key = process.env.SPARCERO_KEY;
if (!key) throw new Error('SPARCERO_KEY is missing. Add it as a GitHub Secret.');

/** Errors never include the address, because it contains the key. */
async function get(path: string, what: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt += 1) {
    let problem: string;
    try {
      const r = await fetch(`${API}/${path}${path.includes('?') ? '&' : '?'}api_key=${key}`, { signal: AbortSignal.timeout(60_000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      problem = `HTTP ${r.status}`;
    } catch (e) { problem = e instanceof Error ? e.name : 'network error'; }
    if (attempt === 4) throw new Error(`${what}: ${problem}`);
    await new Promise((done) => { setTimeout(done, attempt * 3000); });
  }
}

const listSchema = z.record(z.string(), z.record(z.string(), z.unknown()));
const candlesSchema = z.object({
  fields: z.array(z.string()),
  series: z.array(z.object({
    isin: z.string(), operatingVenue: z.string(), currency: z.string(), unfinished: z.boolean().nullish(),
    candles: z.array(z.array(z.number().nullable())),
  })),
});

const raw = await get('files/last-prices.json.gz', 'list of securities');
const list = listSchema.parse(JSON.parse((raw[0] === 0x1f ? gunzipSync(raw) : raw).toString('utf8')));
const isins = Object.keys(list).filter((i) => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(i) && (list[i]?.[VENUE] as Record<string, unknown> | undefined)?.EUR).sort();
console.log(`${isins.length} securities in euros`);

const tradeSchema = z.object({ p: z.number().positive(), t: z.number().positive() });
const trades: LastTrades = new Map(isins.flatMap((i) => {
  const found = tradeSchema.safeParse((list[i]?.[VENUE] as Record<string, unknown>).EUR);
  return found.success ? [[i, found.data] as const] : [];
}));

const started = new Date();
const history: History = new Map();
const batches = Array.from({ length: Math.ceil(isins.length / BATCH) }, (_, i) => isins.slice(i * BATCH, (i + 1) * BATCH));
async function worker() {
  for (let batch = batches.shift(); batch; batch = batches.shift()) {
    const body = await get(`cgi/candles/?pairs=${batch.map((i) => `${VENUE}:${i}`).join(',')}&interval=1d&fields=c`, 'history');
    const { fields, series } = candlesSchema.parse(JSON.parse(body.toString('utf8')));
    const [t, c] = [fields.indexOf('t'), fields.indexOf('c')];
    if (t < 0 || c < 0) throw new Error('history: the format has changed');
    for (const s of series) {
      if (s.currency !== 'EUR' || s.operatingVenue !== VENUE) continue;
      // Sparcero calls today unfinished until midnight UTC, so the closing time decides.
      const lastTime = s.candles.at(-1)?.[t];
      const open = s.unfinished && !(lastTime && isClosed(new Date(lastTime * 1000).toISOString().slice(0, 10), started));
      const candles = open ? s.candles.slice(0, -1) : s.candles;
      const closes: Record<string, string> = {};
      for (const candle of candles) {
        const [time, close] = [candle[t], candle[c]];
        if (time && close && close > 0) closes[new Date(time * 1000).toISOString().slice(0, 10)] = String(close);
      }
      if (Object.keys(closes).length > 0) history.set(s.isin, closes);
    }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, worker));

let previous: Latest | null = null;
if (values.previous) {
  const r = await fetch(values.previous, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  if (r.ok) previous = latestSchema.parse(await r.json());
  else if (r.status !== 404) throw new Error(`could not read the prices that are online now: HTTP ${r.status}`);
}
const now = new Date().toISOString();
const { latest, parts } = buildFiles(history, now);
const wrong = problems(latest, previous, now.slice(0, 10));
if (wrong.length > 0) throw new Error(`Not published:\n- ${wrong.join('\n- ')}`);

// A problem with the prices of today never stops the closes.
let today = buildNow(trades, started);
if (nowLooksWrong(today, latest)) { console.log('The prices of today look wrong, so they are left out.'); today = { ...today, prices: {} }; }

latestSchema.parse(latest);
nowSchema.parse(today);
parts.forEach((p) => partSchema.parse(p));
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/latest.json`, JSON.stringify(latest));
writeFileSync(`${OUT}/now.json`, JSON.stringify(today));
parts.forEach((p, i) => writeFileSync(`${OUT}/${i}.json`, JSON.stringify(p)));

// Names change rarely, so once a week is enough. A problem with them never stops the prices.
const oldNames: Names | null = values.previous
  ? await fetch(new URL('names.json', values.previous), { cache: 'no-store', signal: AbortSignal.timeout(30_000) }).then(async (r) => (r.ok ? namesSchema.parse(await r.json()) : null)).catch(() => null) : null;
let names = oldNames;
if (!oldNames || Date.parse(now) - Date.parse(oldNames.updated) > 7 * 86_400_000) {
  try {
    const rows = await downloadNames(new Set(Object.keys(latest.prices)), now.slice(0, 10));
    if (rows.length < 5000) throw new Error(`names: only ${rows.length}`);
    names = namesSchema.parse({ version: 1, updated: now, rows });
  } catch (e) { console.log(`The old names stay: ${e instanceof Error ? e.message : 'unknown problem'}`); }
}
if (names) writeFileSync(`${OUT}/names.json`, JSON.stringify(names));
console.log(`${names?.rows.length ?? 0} names`);
console.log(`${Object.keys(today.prices).length} prices of ${today.day} so far`);
console.log(`${Object.keys(latest.prices).length} securities up to ${latest.days[0]}, history from ${parts[0]?.days[0]}`);
