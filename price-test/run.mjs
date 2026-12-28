// Run from the project folder:  node price-test/run.mjs
// Reads private/securities.json and private/keys.json. Writes private/price-test-result.json.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { providers, redact } from './providers.js';

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const securities = await readJson('private/securities.json');
const keys = await readJson('private/keys.json');

// Reads only date, type, symbol and price. Used to see which exchange matches your real trades.
async function myPurchases() {
  if (!existsSync('private/export.csv')) return [];
  const lines = (await readFile('private/export.csv', 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const cells = (l) => [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, ''));
  const head = cells(lines[0]);
  return lines.slice(1).map(cells)
    .map((c) => ({ type: c[head.indexOf('type')], date: c[head.indexOf('date')], isin: c[head.indexOf('symbol')], price: Number(c[head.indexOf('price')]) }))
    .filter((t) => t.type === 'BUY' && t.price > 0);
}
const purchases = await myPurchases();

// How many of my purchases fall inside that day's low-high range (0.5% margin)?
function matchTrades(r) {
  if (!r.series || r.currency !== 'EUR') return '';
  const mine = purchases.filter((p) => p.isin === r.isin);
  const comparable = mine.map((p) => [p, r.series.find((d) => d.date === p.date)]).filter(([, d]) => d?.low && d?.high);
  if (!comparable.length) return '';
  const inside = comparable.filter(([p, d]) => p.price >= d.low * 0.995 && p.price <= d.high * 1.005);
  return `${inside.length}/${comparable.length}`;
}

const result = {};
await Promise.all(Object.entries(providers).map(async ([id, p]) => {
  if (!keys[id]) { result[id] = { skipped: 'no key in private/keys.json' }; return; }
  const started = Date.now();
  const entry = { prices: [], resultsDates: [] };
  try { entry.prices = await p.prices(securities, keys[id]); } catch (e) { entry.error = redact(e.message, keys); }
  if (p.resultsDates) {
    try { entry.resultsDates = await p.resultsDates(securities, keys[id]); } catch (e) { entry.resultsError = redact(e.message, keys); }
  }
  entry.prices = entry.prices.map((r) => {
    const { series, ...rest } = r;
    return { ...rest, note: redact(r.note, keys), tradesMatch: matchTrades(r) };
  });
  entry.resultsDates = entry.resultsDates.map((r) => ({ ...r, note: redact(r.note, keys) }));
  entry.seconds = Math.round((Date.now() - started) / 1000);
  result[id] = entry;
}));

for (const [id, p] of Object.entries(providers)) {
  const r = result[id];
  console.log(`\n=== ${p.label} ${r.skipped ? `- skipped: ${r.skipped}` : `(${r.seconds}s)`}`);
  if (r.error) console.log('ERROR', r.error);
  if (r.prices?.length) {
    console.table(r.prices.map((x) => ({
      isin: x.isin, source: x.source, price: x.price ?? 'n/a', cur: x.currency ?? '?', date: x.date ?? '',
      from: x.from ?? '', days: x.days, myTrades: x.tradesMatch, note: x.note.slice(0, 70),
    })));
  }
  if (r.resultsError) console.log('Results dates ERROR', r.resultsError);
  if (r.resultsDates?.length) console.table(r.resultsDates);
}
await writeFile('private/price-test-result.json', JSON.stringify({ ranAt: new Date().toISOString(), result }, null, 2));
console.log('\nSaved to private/price-test-result.json');
