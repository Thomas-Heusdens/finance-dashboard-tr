import { describe, expect, it } from 'vitest';
import { buildFiles, buildNow, isClosed, nowLooksWrong, problems } from '../jobs/prices/build.ts';
import { lookupOf, updatePrices } from '../src/app/data/prices.ts';
import type { StoredPrices } from '../src/app/data/db.ts';
import { PARTS, closesIn, partOf } from '../src/prices/files.ts';
import type { Latest, Now } from '../src/prices/files.ts';

const A = 'IE0000000001';
const B = 'US0000000002';
const DAYS = ['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23'];
const closes = (...prices: (string | null)[]) => Object.fromEntries(prices.flatMap((p, i) => (p ? [[DAYS[i] ?? '', p]] : [])));

describe('price files', () => {
  const history = new Map([[A, closes('10.1', '10.2', '10.3', '10.4')], [B, closes(null, '0.0042', null, '0.0044')]]);
  const { latest, parts } = buildFiles(history, 'now');
  it('gives back exactly the closes that went in', () => {
    for (const [isin, c] of history) expect(closesIn(parts[partOf(isin)]!, isin)).toEqual(c);
    expect(parts).toHaveLength(PARTS);
    expect(latest.prices[A]).toEqual([10.4, 0]);
    expect(latest.days[0]).toBe('2026-12-23');
  });
  it('spreads securities, so one file never points at one security', () => {
    const count = Array.from({ length: PARTS }, () => 0);
    for (let i = 0; i < 7500; i += 1) count[partOf(`IE${String(i * 7919).padStart(9, '0')}${i % 10}`)]! += 1;
    expect(Math.min(...count)).toBeGreaterThan(50);
  });
});

describe('when a day is closed', () => {
  it('uses the closing time in Germany, in winter and in summer', () => {
    expect(isClosed('2026-12-28', new Date('2026-12-28T21:19:00Z'))).toBe(false);
    expect(isClosed('2026-12-28', new Date('2026-12-28T21:20:00Z'))).toBe(true);
    expect(isClosed('2026-07-06', new Date('2026-07-06T20:19:00Z'))).toBe(false);
    expect(isClosed('2026-07-06', new Date('2026-07-06T20:20:00Z'))).toBe(true);
  });
  it('keeps a day closed when the job starts late, and a new day open', () => {
    expect(isClosed('2026-12-28', new Date('2026-12-28T23:30:00Z'))).toBe(true);
    expect(isClosed('2026-12-29', new Date('2026-12-28T23:30:00Z'))).toBe(false);
  });
});

describe('safety check before publishing', () => {
  const make = (count: number, newest: string, price = 10): Latest => ({
    version: 1, updated: '', days: [newest, '2026-12-22'], prices: Object.fromEntries(Array.from({ length: count }, (_, i) => [`X${i}`, [price, 0] as [number, number]])),
  });
  const before = make(7000, '2026-12-22');
  it('accepts a normal day', () => expect(problems(make(6950, '2026-12-23'), before, '2026-12-23')).toEqual([]));
  it.each([
    ['too few securities', make(6000, '2026-12-23')], ['another unit', make(7000, '2026-12-23', 1000)],
    ['older than online', make(7000, '2026-12-21')], ['the future', make(7000, '2026-12-30')], ['almost empty', make(10, '2026-12-23')],
  ])('refuses %s', (_, next) => expect(problems(next, before, '2026-12-23').length).toBeGreaterThan(0));
  it('refuses prices of more than a week ago', () => expect(problems(make(7000, '2026-12-23'), null, '2027-01-04')).toHaveLength(1));
});

describe('updating on the device', () => {
  const full = buildFiles(new Map([[A, closes('10.1', '10.2', '10.3', '10.4')], [B, closes('1', '2', '3', null)]]), 'now');
  const asked: string[] = [];
  let today: Now | null = null;
  const get = async (name: string) => { asked.push(name); if (name === 'now.json') { if (!today) throw new Error('HTTP 404'); return today; } return name === 'latest.json' ? full.latest : full.parts[Number(name.replace('.json', ''))]; };
  const stored = (isin: string, c: Record<string, string>, checkedUpTo: string): StoredPrices => ({ isin, closes: c, checkedUpTo });
  const run = async (isins: string[], have: StoredPrices[]) => { asked.length = 0; return (await updatePrices(isins, have, get)).rows; };

  it('downloads the history once, then only the newest prices', async () => {
    const first = await run([A], []);
    expect(asked).toEqual(['latest.json', 'now.json', `${partOf(A)}.json`]);
    expect(first[0]?.closes).toEqual(closes('10.1', '10.2', '10.3', '10.4'));
    const next = await run([A], [stored(A, closes('10.1', '10.2', '10.3'), '2026-12-22')]);
    expect(asked).toEqual(['latest.json', 'now.json']);
    expect(next).toEqual(first);
  });
  it('downloads the history again after missing a day', async () => {
    const rows = await run([A], [stored(A, closes('10.1'), '2026-12-18')]);
    expect(asked).toHaveLength(3);
    expect(rows[0]?.closes).toEqual(closes('10.1', '10.2', '10.3', '10.4'));
  });
  it('adds nothing on a day without a trade, and nothing for an unknown security', async () => {
    const rows = await run([B, 'FR0000000003'], [stored(B, closes('1', '2', '3'), '2026-12-22')]);
    expect(rows[0]).toEqual(stored(B, closes('1', '2', '3'), '2026-12-23'));
    expect(rows[1]?.closes).toEqual({});
  });
});

describe('prices of today, while the exchange is open', () => {
  const at = (time: string) => new Date(`2026-12-28T${time}:00Z`);
  const trade = (p: number, time: string, day = '2026-12-28') => ({ p, t: Date.parse(`${day}T${time}:00Z`) / 1000 });
  const trades = new Map([[A, trade(10.6, '13:21')], [B, trade(5, '20:59', '2026-12-23')]]);
  it('holds only trades of today, with the German time', () => expect(buildNow(trades, at('13:40'))).toMatchObject({ day: '2026-12-28', prices: { [A]: [10.6, 14 * 60 + 21] } }));
  it('is empty after closing, at night and at the weekend', () => {
    expect(buildNow(trades, at('21:37')).prices).toEqual({});
    expect(buildNow(trades, new Date('2026-12-29T00:10:00Z')).prices).toEqual({});
  });
  it('notices a wrong unit, but not one wild price', () => {
    const many = (p: number, wild = 0): Now => ({ version: 1, updated: '', day: '2026-12-28', prices: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`X${i}`, [i < wild ? 99 : p, 600]])) });
    const latest: Latest = { version: 1, updated: '', days: ['2026-12-23'], prices: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`X${i}`, [10, 0]])) };
    expect([many(10.1), many(10.1, 1), many(1010)].map((n) => nowLooksWrong(n, latest))).toEqual([false, false, true]);
  });

  const files = (now: Now | null, ...c: (string | null)[]) => { const { latest, parts } = buildFiles(new Map([[A, closes(...c)]]), 'x'); return async (name: string) => (name === 'latest.json' ? latest : name === 'now.json' ? now : parts[Number(name.replace('.json', ''))]); };
  const open = (price: number, minutes: number): Now => ({ version: 1, updated: '', day: '2026-12-23', prices: { [A]: [price, minutes] } });
  const shown = (rows: StoredPrices[], day = '2026-12-23') => { const p = lookupOf(rows, [])(A, day); return p.ok ? [p.price.toString(), p.date, p.time] : p.reason; };
  it('shows the price so far with its time, then the close, without a trace of the earlier price', async () => {
    const morning = (await updatePrices([A], [], files(open(11, 605), '10.1', '10.2', '10.3'))).rows;
    expect(shown(morning)).toEqual(['11', '2026-12-23', '10:05']);
    expect(shown(morning, '2026-12-22')).toEqual(['10.3', '2026-12-22', undefined]);
    const later = (await updatePrices([A], morning, files(open(12, 725), '10.1', '10.2', '10.3'))).rows;
    expect(shown(later)).toEqual(['12', '2026-12-23', '12:05']);
    const evening = (await updatePrices([A], later, files({ ...open(1, 1), prices: {} }, '10.1', '10.2', '10.3', '10.4'))).rows;
    expect(evening).toEqual([{ isin: A, closes: closes('10.1', '10.2', '10.3', '10.4'), checkedUpTo: '2026-12-23' }]);
  });
  it('keeps the price of today when the two files do not match yet, or one is missing', async () => {
    const morning = (await updatePrices([A], [], files(open(11, 605), '10.1', '10.2', '10.3'))).rows;
    for (const now of [null, { ...open(1, 1), prices: {} }]) expect(shown((await updatePrices([A], morning, files(now, '10.1', '10.2', '10.3'))).rows)).toEqual(['11', '2026-12-23', '10:05']);
  });
  it('never replaces a close with an older price of today', async () => {
    expect(shown((await updatePrices([A], [], files(open(11, 605), '10.1', '10.2', '10.3', '10.4'))).rows)).toEqual(['10.4', '2026-12-23', undefined]);
  });
});

describe('prices typed by hand', () => {
  const published: StoredPrices[] = [{ isin: A, closes: closes('10', null, '12'), checkedUpTo: '2026-12-22' }];
  const at = (day: string, price: string) => lookupOf(published, [{ isin: A, day, price }]);
  const read = (p: ReturnType<ReturnType<typeof lookupOf>>) => (p.ok ? [p.price.toString(), p.exchange] : p.reason);
  it('win on the same day or later, not when older', () => {
    expect(read(at('2026-12-22', '99')(A, '2026-12-23'))).toEqual(['99', 'typed']);
    expect(read(at('2026-12-23', '99')(A, '2026-12-23'))).toEqual(['99', 'typed']);
    expect(read(at('2026-12-21', '99')(A, '2026-12-23'))).toEqual(['12', 'Tradegate']);
  });
  it('fill in for a security without published prices', () => {
    expect(read(lookupOf([], [{ isin: B, day: '2026-12-22', price: '5' }])(B, '2026-12-23'))).toEqual(['5', 'typed']);
    expect(read(lookupOf([], [])(B, '2026-12-23'))).toBe('price-missing');
  });
});
