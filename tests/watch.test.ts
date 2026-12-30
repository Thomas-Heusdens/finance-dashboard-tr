import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { watchlistSchema } from '../alerts/src/watchlist.ts';
import { buildNames, pickName, readRegister, unzip } from '../jobs/prices/names.ts';
import type { Found } from '../jobs/prices/names.ts';
import type { Choices } from '../src/app/data/db.ts';
import { follow, gaps, matches, moveOf, nextAlert, randomTopic, recentChart, watchlistFile } from '../src/app/data/watch.ts';
import { snapshot } from '../src/engine/snapshot.ts';
import { dec } from '../src/money.ts';
import { buildLedger } from '../src/import/ledger.ts';
import { parseExport } from '../src/import/parse.ts';
import { priceBook } from '../src/prices/book.ts';
import { searchNames } from '../src/prices/names.ts';
import type { NameRow } from '../src/prices/names.ts';
import answers from './sample-answers.json';
import sampleChoices from './sample-choices.json';
import samplePrices from './sample-prices.json';

const TODAY = '2026-12-28';
const { holdings } = snapshot(buildLedger(parseExport(readFileSync('tests/sample.csv', 'utf8')), answers), priceBook(samplePrices), TODAY, null);
const closesOf = (isin: string) => (samplePrices as Record<string, { closes: Record<string, string> }>)[isin]?.closes ?? null;
const of = (choices: Choices) => follow(choices, holdings, closesOf, TODAY);
const FUND = 'IE00BK5BQT80';
const STOCK = 'US0378331005';

describe('watchlist', () => {
  const all = of(sampleChoices);
  it('has the rules of what is followed and what is owned', () => {
    const rules = Object.fromEntries(all.map((x) => [x.isin, x.item.rules.map((r) => r.kind)]));
    expect(rules.US5949181045).toEqual(['since-added', 'results']);
    expect(rules[FUND]).toEqual(['high', 'below']);
    expect(rules[STOCK]).toEqual(['high']);
  });
  it('uses 15% for funds and 25% for stocks until changed, and can be switched off', () => {
    const high = (choices: Choices, isin: string) => of(choices).find((x) => x.isin === isin)!.item.rules.find((r) => r.kind === 'high');
    expect([high({}, FUND), high({}, STOCK)]).toEqual([{ kind: 'high', percent: '15' }, { kind: 'high', percent: '25' }]);
    expect(high({ rules: { [STOCK]: { high: '30' } } }, STOCK)).toEqual({ kind: 'high', percent: '30' });
    expect(high({ rules: { [STOCK]: { highOff: true } } }, STOCK)).toBeUndefined();
  });
  it('shows what needs a look: the invented fall of 18% since it was added', () => {
    expect(all.filter((x) => x.states.length > 0).map((x) => [x.isin, x.states.map((s) => (s.type === 'price' ? s.rule.kind : s.type))])).toEqual([['US5949181045', ['since-added']]]);
  });
  it('makes a file the phone alerts accept, without amounts or numbers of shares', () => {
    const file = watchlistFile(all, TODAY, 'nl');
    expect(watchlistSchema.parse(JSON.parse(JSON.stringify(file)))).toEqual(file);
    // A percentage is the user's own choice, and can be the same digits as an amount.
    const text = JSON.stringify(file).replace(/"percent":"[^"]*"/g, '');
    for (const h of holdings.filter((x) => !x.closed)) {
      for (const secret of [h.shares.toFixed(), h.realCost.toFixed(), h.realCost.toFixed(2), h.value.ok ? h.value.value.toFixed(2) : '-']) expect(text).not.toContain(`"${secret}"`);
    }
    expect(text).not.toMatch(/shares|amount|value|cost/i);
  });
  it('gives the trigger price for a percentage below the average price', () => {
    const h = holdings.find((x) => x.isin === FUND)!;
    const rule = all.find((x) => x.isin === FUND)!.item.rules.find((r) => r.kind === 'below')!;
    expect(Number(rule.kind === 'below' && rule.price)).toBeCloseTo((h.averagePrice.ok ? h.averagePrice.value.toNumber() : 0) * 0.9, 3);
  });
  it('merges something that is followed and owned, and leaves out what has no rule', () => {
    const watch = [{ isin: STOCK, name: 'My name', added: '2026-12-01', price: '300' }, { isin: 'US1912161007', name: 'No rule', added: '2026-12-01', price: '60' }];
    const list = of({ watch, rules: { [STOCK]: { drop: '10' } } });
    expect(list.filter((x) => x.isin === STOCK)).toHaveLength(1);
    const file = watchlistFile(list, TODAY, 'en');
    expect(file.items.find((i) => i.isin === STOCK)).toMatchObject({ name: 'My name', rules: [{ kind: 'since-added' }, { kind: 'high' }] });
    expect(file.items.some((i) => i.isin === 'US1912161007')).toBe(false);
  });
  it('survives odd input', () => {
    const watch = [{ isin: 'US1912161007', name: ' ', added: TODAY, price: null }];
    const file = watchlistFile(of({ watch, rules: { US1912161007: { drop: '10', target: '0', note: '  ', remind: '2027-01-01' } } }), TODAY, 'fr');
    expect(watchlistSchema.safeParse(file).success).toBe(true);
    expect(file.items[0]).toEqual({ isin: 'US1912161007', name: 'US1912161007', rules: [{ kind: 'reminder', date: '2027-01-01', text: '' }] });
  });
  it('shows dates 3 days before, and until they are cleared', () => {
    const at = (rules: object) => of({ watch: [{ isin: 'US1912161007', name: 'x', added: TODAY, price: '60' }], rules: { US1912161007: rules } })[0]!.states.map((s) => s.type);
    expect([at({ results: '2027-01-01' }), at({ results: '2026-12-31' }), at({ results: TODAY }), at({ remind: '2026-12-29' }), at({ remind: '2026-12-20' })]).toEqual([[], ['results-soon'], ['results-due'], [], ['reminder']]);
  });
  it('makes channel names that nobody can guess', () => { const [a, b] = [randomTopic(), randomTopic()]; expect(a).toMatch(/^[a-z2-9]{32}$/); expect(a).not.toBe(b); });
});

describe('the page of one security', () => {
  const MSFT = 'US5949181045';
  const one = (isin: string, choices: Choices = sampleChoices) => of(choices).find((x) => x.isin === isin)!;
  const day = (n: number) => new Date(Date.parse('2026-12-01') + n * 86_400_000).toISOString().slice(0, 10);
  it('measures the change from what the met rule measures from', () => {
    const added = moveOf(one(MSFT), closesOf(MSFT))!;
    expect([added.from, added.share.times(100).toFixed(1)]).toEqual(['added', '-18.1']);
    const owned = moveOf(one(FUND), closesOf(FUND))!;
    expect([owned.from, owned.share.times(100).toFixed(1)]).toEqual(['high', '-1.0']);
    // Followed and owned, with a big drop from the high: the number must be the one the sentence is about.
    const both = one(STOCK, { watch: [{ isin: STOCK, name: 'x', added: '2026-12-01', price: '1' }], rules: { [STOCK]: { high: '1' } } });
    expect([both.states.length, moveOf(both, closesOf(STOCK))!.from]).toEqual([1, 'high']);
    expect(moveOf({ ...one(MSFT), now: null }, null)).toBeNull();
  });
  it('shows the rule that is met, or else the closest one', () => {
    expect(nextAlert(one(MSFT))!.checked.trigger.toFixed(3)).toBe('365.925');
    expect(nextAlert(one(FUND))!.rule.kind).toBe('high');
    // How far that is, as a part of the price. What needs a look already is at 0, and without a price or a rule it stays out.
    const far = Object.fromEntries(gaps(of(sampleChoices)).map(({ x, gap }) => [x.isin, gap]));
    expect(far[MSFT]).toBe(0);
    expect(far[FUND]).toBeCloseTo(1 - nextAlert(one(FUND))!.checked.trigger.div(one(FUND).now!.price).toNumber(), 10);
    expect(gaps([{ ...one(FUND), now: null }, { ...one(FUND), checks: [] }])).toEqual([]);
    const now = one(MSFT).now!.price;
    const near = { watch: sampleChoices.watch, rules: { [MSFT]: { drop: '90', target: now.times('1.01').toFixed(2), targetUp: true } } };
    expect(nextAlert(one(MSFT, near))!.rule.kind).toBe('target');
    expect(nextAlert(one(MSFT, { watch: sampleChoices.watch }))).toBeNull();
  });
  it('draws only real closes of the last 90 days', () => {
    const closes = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [day(i), String(100 + (i % 7))]));
    const points = recentChart(closes, { day: day(98), price: dec(closes[day(98)]!) }, null);
    expect([points.length, points[0]!.day, points.at(-1)!.day]).toEqual([90, day(9), day(98)]);
    expect(points.every((p) => p.value!.eq(closes[p.day]!) && p.even === null)).toBe(true);
    expect(recentChart(null, null, null)).toEqual([]);
  });
  it('leaves out a trigger that would make the closes look flat', () => {
    const closes = { [day(0)]: '100', [day(1)]: '110' };
    const line = (trigger: string) => recentChart(closes, { day: day(1), price: dec('110') }, dec(trigger))[0]!.even?.toFixed() ?? null;
    expect([line('90'), line('105'), line('71'), line('20'), line('400')]).toEqual(['90', '105', '71', null, null]);
  });
});

describe('search', () => {
  const rows: NameRow[] = [['FR0000121014', 'LVMH Moët Hennessy', 'S', 'louis vuitton'], ['US0378331005', 'Apple Inc', 'S', ''], ['US03784Y2000', 'Apple Hospitality REIT Inc.', 'F', '']];
  const names = (q: string) => searchNames(rows, q).map((r) => r[1]);
  it('ignores accents and capitals, and finds other names', () => { expect(names('MOET')).toEqual(['LVMH Moët Hennessy']); expect(names('vuitton')).toEqual(['LVMH Moët Hennessy']); });
  it('needs every word, and two letters', () => { expect(names('apple reit')).toEqual(['Apple Hospitality REIT Inc.']); expect(names('a')).toEqual([]); expect(names('apple xyz')).toEqual([]); });
  it('gives the price and its day, and finds an ISIN without a name', () => {
    const latest = { version: 1 as const, updated: 'x', days: ['2026-12-28', '2026-12-23'], prices: { US0378331005: [320.7, 1] as [number, number], DE0007164600: [189.7, 0] as [number, number] } };
    expect(matches({ rows, latest }, 'us0378331005').map((m) => [m.name, m.price?.price.toFixed(), m.price?.day])).toEqual([['Apple Inc', '320.7', '2026-12-23']]);
    expect(matches({ rows: [], latest }, 'DE0007164600')).toMatchObject([{ isin: 'DE0007164600', name: 'DE0007164600' }]);
    expect(matches({ rows, latest }, 'DE0007164601')).toEqual([]);
  });
});

describe('names from the public register', () => {
  const record = (isin: string, name: string, cfi = 'ESVUFR') => `<RefData><FinInstrmGnlAttrbts><Id>${isin}</Id><FullNm>${name}</FullNm><ClssfctnTp>${cfi}</ClssfctnTp></FinInstrmGnlAttrbts></RefData>`;
  /** A zip as the register makes them: one compressed file. */
  const zip = (text: string) => {
    const data = deflateRawSync(text); const name = Buffer.from('a.xml');
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt32LE(data.length, 20); entry.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(local.length + name.length + data.length, 16);
    return Buffer.concat([local, name, data, entry, name, end]);
  };
  it('reads a zip in pieces and keeps only what has a price', async () => {
    const found = new Map<string, Found>();
    const text = record('US0378331005', 'APPLE INC').repeat(3) + record('US0378331005', 'Apple Inc.') + record('XX0000000000', 'Other') + record('US00206R1023', 'AT&amp;T Inc');
    async function* pieces() { for await (const p of unzip(zip(text))) for (let i = 0; i < p.length; i += 7) yield p.slice(i, i + 7); }
    await readRegister(pieces(), new Set(['US0378331005', 'US00206R1023']), found);
    expect(buildNames(found)).toEqual([['US0378331005', 'Apple Inc.', 'S', ''], ['US00206R1023', 'AT&T Inc', 'S', '']]);
  });
  it('refuses something that is not a zip', async () => { await expect(async () => { for await (const _ of unzip(Buffer.from('<html>'))); }).rejects.toThrow('not a zip'); });
  it('prefers a readable name, and says what a fund does with dividends', () => {
    const pick = (names: string[], cfi = 'ESVUFR') => pickName({ names: new Map(names.map((n) => [n, 1])), cfi }).name;
    expect(pick(['ASML HOLDING', 'ASML Holding NV', 'ASML Holding N.V. Aandelen op naam EO -,09'])).toBe('ASML Holding NV');
    expect(pick(['Vanguard FTSE All-World UCITS ETF'], 'CEOGES')).toBe('Vanguard FTSE All-World UCITS ETF (Acc)');
    expect(pick(['Vanguard FTSE All-World UCITS ETF'], 'CEOIES')).toBe('Vanguard FTSE All-World UCITS ETF (Dist)');
  });
});
