import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BackupError, backupDue, readBackup, typedContent, writeBackup } from '../src/app/data/backup.ts';
import type { BackupData } from '../src/app/data/backup.ts';
import { fromText, toText } from '../src/app/data/db.ts';
import { snapshot } from '../src/engine/snapshot.ts';
import { buildLedger } from '../src/import/ledger.ts';
import { mergeExports, parseExport } from '../src/import/parse.ts';
import { priceBook } from '../src/prices/book.ts';
import answers from './sample-answers.json';
import choices from './sample-choices.json';
import samplePrices from './sample-prices.json';

const DAY = '2026-12-28';
const csv = readFileSync('tests/sample.csv', 'utf8');
const parsed = parseExport(csv);
const all: BackupData = {
  import: { txs: toText(parsed.txs), attention: [{ code: 'unknown-column', key: 'column:new', txIds: [], options: [], detail: { column: 'new' } }], importedOn: DAY },
  answers: { ...answers, rows: { x: { as: 'gift', value: '1.5' } }, orders: { y: 'roundup' }, gifts: { z: null }, refunds: { 2026: { amount: '12.5', date: DAY } } },
  // Every choice the app knows, so a forgotten one is noticed.
  choices: {
    ...choices, next: '200', saveback: { max: '15', minimum: '50' }, taxOff: false, taxStatus: { 2027: 'out' }, tob: { a: 'low', b: 'stock', c: 'high' }, fee: '1', spread: '0.1',
    projection: { monthly: '100', years: 20, changeAfter: '5', changeTo: '250', rates: ['4', undefined, '8'], inflation: '2' }, watchFile: '["en",[]]',
    rules: { ...choices.rules, US0378331005: { note: 'Été ✓ <b>', drop: '5', target: '1.25', targetUp: true, results: DAY, remind: DAY, remindText: 'r', high: '20', highOff: true, below: '3' } },
  },
  settings: { language: 'nl', theme: 'dark', hidden: true },
  typed: [{ isin: 'IE00BK5BQT80', day: DAY, price: '123.45' }],
};
const file = writeBackup(all, DAY);
const problem = (text: string) => { try { readBackup(text); return null; } catch (e) { return e instanceof BackupError ? e.problem : e; } };
const changed = (change: (b: any) => void) => { const b = JSON.parse(file); change(b); return JSON.stringify(b); };

describe('backup', () => {
  it('gives back everything', () => {
    const { app, version, made, ...back } = readBackup(file);
    expect([app, version, made]).toEqual(['finance-dashboard-tr', 1, DAY]);
    expect(back).toEqual(JSON.parse(JSON.stringify(all)));
  });
  it('gives the same numbers after a restore', () => {
    const totals = (txs: ReturnType<typeof fromText>) => JSON.stringify(snapshot(buildLedger({ txs, attention: [] }, answers), priceBook(samplePrices), DAY, null).totals);
    expect(totals(fromText(readBackup(file).import!.txs))).toBe(totals(parsed.txs));
  });
  it('knows every transaction again at the next import, also from a file that was sorted by another program', () => {
    const sorted = changed((b) => { b.import.txs = b.import.txs.map((t: object) => Object.fromEntries(Object.entries(t).sort().reverse())); });
    for (const f of [file, sorted]) {
      const merged = mergeExports({ txs: fromText(readBackup(f).import!.txs), attention: [] }, parseExport(csv));
      expect([merged.duplicates, merged.txs.length, merged.attention.filter((a) => a.code === 'id-conflict')]).toEqual([parsed.txs.length, parsed.txs.length, []]);
    }
  });
  it('works without transactions', () => expect(readBackup(writeBackup({ import: null, answers: {}, choices: {}, settings: {}, typed: [] }, DAY)).import).toBeNull());
  it('never holds the key for GitHub', () => {
    expect(() => writeBackup({ ...all, github: { repo: 'a/b', token: 'pretend' } } as BackupData, DAY)).toThrow();
    expect(() => writeBackup({ ...all, choices: { ...all.choices, github: 'pretend' } as object }, DAY)).toThrow();
  });
  it('refuses other files, newer versions and anything that was changed', () => {
    expect([problem(csv), problem('{}'), problem('null'), problem('[]'), problem('')]).toEqual(Array(5).fill('other-file'));
    expect(problem(changed((b) => { b.version = 2; }))).toBe('newer');
    const damage: ((b: any) => void)[] = [
      (b) => { b.import.txs[0].amount = 'a lot'; }, (b) => { b.import.txs[0].amount = 5; }, (b) => { delete b.import.txs[0].date; }, (b) => { b.import.txs[0].date = '2026-13-45'; },
      (b) => { b.import.txs[0].kind = 'other'; }, (b) => { b.import.txs.push(b.import.txs[0]); }, (b) => { b.choices.targets = 'x'; }, (b) => { b.choices.fee = 'NaN'; },
      (b) => { b.extra = 1; }, (b) => { b.settings.language = 'de'; }, (b) => { b.typed[0].price = ''; }, (b) => { b.answers.refunds[2026].amount = 'Infinity'; }, (b) => { delete b.answers; }, (b) => { b.version = '1'; },
    ];
    expect(damage.map((d) => problem(changed(d)))).toEqual(damage.map(() => 'damaged'));
  });
  it('reminds only when something typed is not saved yet, at most once a month', () => {
    const content = typedContent(all);
    const due = (state: object, today = DAY, c = content) => backupDue(c, state, today);
    expect(typedContent({ answers: {}, choices: { watchFile: 'x', targets: [], taxOff: false }, typed: [] })).toBe('');
    expect([due({}, DAY, ''), due({}), due({ made: '2026-01-01', content }), due({ made: '2026-12-01', content: 'old' }), due({ made: '2026-11-01', content: 'old' }), due({ made: '2026-11-01', content: 'old', later: '2026-12-20' })])
      .toEqual([false, true, false, false, true, false]);
  });
});
