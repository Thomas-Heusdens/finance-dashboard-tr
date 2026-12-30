import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { Answers, Attention, Tx } from '../../engine/types.ts';
import type { ParsedExport } from '../../import/parse.ts';
import { dec } from '../../money.ts';
import type { TobKind } from '../../tax/be/config.ts';
import type { Closes } from '../../prices/files.ts';
import type { Backup, BackupData, BackupState } from './backup.ts';
import type { Connection } from './github.ts';

// Everything stays in this browser. Personal fields never get here: the import drops them first.

const AMOUNTS = new Set(['amount', 'fee', 'tax', 'shares', 'price']);

/** Exact numbers are stored as text and turned back into exact numbers. */
export const toText = (txs: Tx[]): string => JSON.stringify(txs);
export const fromText = (text: string): Tx[] =>
  (JSON.parse(text) as Record<string, unknown>[]).map((tx) =>
    Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, AMOUNTS.has(k) && typeof v === 'string' ? dec(v) : v])) as unknown as Tx);

export interface TypedPrice { isin: string; day: string; price: string }
export interface StoredPrices {
  isin: string; closes: Closes; checkedUpTo: string;
  /** Newest price of a day that was not over yet, with its time as 14:21. The close replaces it later. */
  now?: { day: string; price: string; time: string };
}
export interface Settings {
  language?: string; /** Not set: dark. */
  theme?: 'light' | 'dark' | 'auto'; hidden?: boolean;
  /** True: the list of holdings shows the gain without fees and taxes. */
  beforeCosts?: boolean;
}

/** What the user filled in on the plan and tax pages. Numbers are text, so they stay exact. */
export interface Choices {
  /** Monthly savings plan the user wants. */
  targets?: { isin: string; name: string; amount: string }[];
  /** New money to divide. Not set: one month of the plan. */
  next?: string | undefined;
  saveback?: { max?: string; minimum?: string };
  taxOff?: boolean;
  /** Tax year -> opt-in or opt-out. A year without a choice follows the year before it. */
  taxStatus?: Record<string, 'in' | 'out'>;
  tob?: Record<string, TobKind>;
  /** Fee of one order in euros, and the estimated spread in percent. */
  fee?: string | undefined;
  spread?: string | undefined;
  /** Look ahead. Everything that is not set uses the assumption shown on the page. */
  projection?: {
    monthly?: string | undefined;
    years?: number;
    /** Another monthly amount after this many years. */
    changeAfter?: string | undefined; changeTo?: string | undefined;
    /** Yearly returns and inflation, in percent. */
    rates?: (string | undefined)[]; inflation?: string | undefined;
  };
  watch?: Watched[];
  /** Alerts per ISIN, for what is watched and for what is owned. */
  rules?: Record<string, WatchRules>;
  /** What the last downloaded watchlist.json held, to see if it changed. */
  watchFile?: string;
}

/** Something to follow, with the price it had when it was added. */
export interface Watched { isin: string; name: string; added: string; price: string | null }
/** Percentages, prices and days as text. */
export interface WatchRules {
  note?: string;
  /** Percent below the price when it was added. */
  drop?: string | undefined;
  target?: string | undefined; targetUp?: boolean;
  results?: string | undefined;
  remind?: string | undefined; remindText?: string;
  /** Only for something owned: percent below the highest close of 90 days, and below the average price. */
  high?: string | undefined; highOff?: boolean; below?: string | undefined;
}

export interface StoredImport { txs: string; attention: Attention[]; importedOn: string }
interface Values { import: StoredImport; backup: BackupState; answers: Answers; settings: Settings; choices: Choices; /** Apart from the choices, so a backup can never hold the key. */ github: Connection; /** In milliseconds. */ pricesCheckedAt: number; pricesUpdated: string }

class Database extends Dexie {
  values!: Table<{ key: string; value: unknown }, string>;
  prices!: Table<StoredPrices, string>;
  typed!: Table<TypedPrice, [string, string]>;
  constructor() {
    super('finance-dashboard');
    this.version(1).stores({ values: 'key', prices: 'isin', typed: '[isin+day]' });
  }
}
const db = new Database();

export async function read<K extends keyof Values>(key: K): Promise<Values[K] | undefined> {
  return (await db.values.get(key))?.value as Values[K] | undefined;
}
export const write = <K extends keyof Values>(key: K, value: Values[K]) => db.values.put({ key, value });

export const remove = (key: keyof Values) => db.values.delete(key);

export async function loadImport(): Promise<(ParsedExport & { importedOn: string }) | null> {
  const saved = await read('import');
  return saved ? { txs: fromText(saved.txs), attention: saved.attention, importedOn: saved.importedOn } : null;
}
export const saveImport = (data: ParsedExport, importedOn: string) =>
  write('import', { txs: toText(data.txs), attention: data.attention, importedOn });

export const loadPrices = () => db.prices.toArray();
export const savePrices = (rows: StoredPrices[]) => db.prices.bulkPut(rows);
export const loadTyped = () => db.typed.toArray();
export const saveTyped = (price: TypedPrice) => db.typed.put(price);
export const removeTyped = (isin: string, day: string) => db.typed.delete([isin, day]);

/** Everything for a backup. The key for GitHub is never read here. */
export async function loadBackup(): Promise<BackupData> {
  const [own, answers, choices, settings, typed] = await Promise.all([read('import'), read('answers'), read('choices'), read('settings'), loadTyped()]);
  return { import: own ?? null, answers: answers ?? {}, choices: choices ?? {}, settings: settings ?? {}, typed };
}
/** Replaces everything at once: if one part fails, the device keeps what it had. */
export const restoreBackup = (b: Backup, state: BackupState) => db.transaction('rw', db.values, db.typed, async () => {
  await (b.import ? write('import', b.import) : remove('import'));
  await write('answers', b.answers);
  await write('choices', b.choices);
  await write('settings', b.settings);
  await write('backup', state);
  await db.typed.clear();
  await db.typed.bulkPut(b.typed);
});

/** Deletes everything this app stored on the device. */
export const deleteEverything = () => db.delete();
