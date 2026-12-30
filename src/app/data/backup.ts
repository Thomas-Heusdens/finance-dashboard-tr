import { z } from 'zod';
import type { Answers, AttentionCode, RowMeaning, Trade, Tx } from '../../engine/types.ts';
import { buildLedger } from '../../import/ledger.ts';
import type { TobKind } from '../../tax/be/config.ts';
import type { Choices, Settings, StoredImport, TypedPrice, WatchRules } from './db.ts';
import { fromText } from './db.ts';

// One file with everything the user typed or imported. The key for GitHub is not in it, and neither are downloaded prices.

export interface Backup { app: 'finance-dashboard-tr'; version: 1; made: string; import: StoredImport | null; answers: Answers; choices: Choices; settings: Settings; typed: TypedPrice[] }
export type BackupData = Omit<Backup, 'app' | 'version' | 'made'>;
export type BackupProblem = 'other-file' | 'newer' | 'damaged';
export class BackupError extends Error {
  problem: BackupProblem;
  constructor(problem: BackupProblem) { super(problem); this.problem = problem; }
}

const text = z.string().max(5_000);
const number = z.string().regex(/^-?\d{1,20}(\.\d{1,40})?(e[-+]?\d{1,2})?$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)));
// Every field is named here, and a field that is missing here does not compile. An unknown field is refused, never dropped silently.
const strict = <T,>() => <S extends { [K in keyof Required<T>]: z.ZodType }>(shape: S) => z.strictObject(shape);
const map = (value: z.ZodType) => z.record(text, value).optional();
const typedNumber = number.optional();

const base = { id: text.min(1), at: z.string().refine((d) => !Number.isNaN(Date.parse(d))), date: day, amount: number, fee: number, tax: number };
const trade = { ...base, isin: text.min(1), name: text, assetClass: text, shares: number, price: number, hint: z.enum(['plan', 'manual', 'unknown']) };
const of = <K extends Tx['kind']>() => strict<Extract<Tx, { kind: K }>>();
const tx = z.discriminatedUnion('kind', [
  strict<Trade>()({ ...trade, kind: z.enum(['buy', 'sell']) }),
  of<'transfer'>()({ ...base, kind: z.literal('transfer') }), of<'card'>()({ ...base, kind: z.literal('card') }),
  of<'interest'>()({ ...base, kind: z.literal('interest') }), of<'bonus'>()({ ...base, kind: z.literal('bonus') }),
  of<'account-cost'>()({ ...base, kind: z.literal('account-cost') }), of<'saveback'>()({ ...base, kind: z.literal('saveback'), isin: text.nullable() }),
  of<'dividend'>()({ ...base, kind: z.literal('dividend'), isin: text, name: text }),
  of<'unclassified'>()({ ...base, kind: z.literal('unclassified'), category: text, type: text, assetClass: text, isin: text.nullable(), name: text, shares: number.nullable() }),
]);
const CODES = Object.keys({
  'unknown-row': 1, 'unreadable-row': 1, 'id-conflict': 1, 'unknown-column': 1, 'order-source': 1, 'gift-match': 1, 'saveback-match': 1,
  rebuy: 1, 'tax-unexplained': 1, 'price-mismatch': 1, 'sold-more-than-bought': 1, 'negative-cash': 1,
} satisfies Record<AttentionCode, 1>);
const MEANINGS = Object.keys({ 'deposit-or-withdrawal': 1, 'card-spending': 1, interest: 1, gift: 1, 'account-cost': 1, 'gifted-shares': 1 } satisfies Record<RowMeaning, 1>);
const TOB_KINDS = Object.keys({ low: 1, stock: 1, high: 1 } satisfies Record<TobKind, 1>);

const answers = strict<Answers>()({
  rows: map(z.strictObject({ as: z.enum(MEANINGS), value: text.optional() })), orders: map(z.enum(['manual', 'plan', 'roundup'])),
  gifts: map(text.nullable()), rebuys: map(z.boolean()), refunds: map(z.strictObject({ amount: number, date: day })),
});
const rules = strict<WatchRules>()({
  note: text.optional(), drop: typedNumber, target: typedNumber, targetUp: z.boolean().optional(), results: day.optional(), remind: day.optional(),
  remindText: text.optional(), high: typedNumber, highOff: z.boolean().optional(), below: typedNumber,
});
const choices = strict<Choices>()({
  targets: z.array(z.strictObject({ isin: text.min(1), name: text, amount: number })).optional(), next: typedNumber,
  saveback: z.strictObject({ max: typedNumber, minimum: typedNumber }).optional(), taxOff: z.boolean().optional(), taxStatus: map(z.enum(['in', 'out'])),
  tob: map(z.enum(TOB_KINDS)), fee: typedNumber, spread: typedNumber,
  projection: strict<NonNullable<Choices['projection']>>()({
    monthly: typedNumber, years: z.number().int().min(1).max(100).optional(), changeAfter: typedNumber, changeTo: typedNumber,
    rates: z.array(number.nullable()).max(3).optional(), inflation: typedNumber,
  }).optional(),
  watch: z.array(z.strictObject({ isin: text.min(1), name: text, added: day, price: number.nullable() })).optional(),
  rules: map(rules), watchFile: z.string().max(1_000_000).optional(),
});
const settings = strict<Settings>()({ language: z.enum(['en', 'fr', 'nl']).optional(), theme: z.enum(['light', 'dark', 'auto']).optional(), hidden: z.boolean().optional(), beforeCosts: z.boolean().optional() });
const schema = strict<Backup>()({
  app: z.literal('finance-dashboard-tr'), version: z.literal(1), made: day,
  import: strict<StoredImport>()({ txs: z.array(tx), importedOn: day, attention: z.array(z.strictObject({
    code: z.enum(CODES), key: text, txIds: z.array(text), options: z.array(text), detail: z.record(text, text),
  })) }).nullable(),
  answers, choices, settings, typed: z.array(strict<TypedPrice>()({ isin: text.min(1), day, price: number })),
});

/** Everything to save, as text. Checks that the app can read it back, so a useless backup is never made. */
export function writeBackup(data: BackupData, made: string): string {
  const { import: own, ...rest } = data;
  const file = `${JSON.stringify({ app: 'finance-dashboard-tr', version: 1, made, import: own && { ...own, txs: JSON.parse(own.txs) as unknown }, ...rest }, null, 1)}\n`;
  readBackup(file);
  return file;
}

/** Checks a file completely before anything on the device is replaced. */
export function readBackup(file: string): Backup {
  let data: unknown;
  try { data = JSON.parse(file); } catch { throw new BackupError('other-file'); }
  const { app, version } = (data ?? {}) as { app?: unknown; version?: unknown };
  if (app !== 'finance-dashboard-tr') throw new BackupError('other-file');
  if (typeof version === 'number' && version > 1) throw new BackupError('newer');
  if (!schema.safeParse(data).success) throw new BackupError('damaged');
  // The data as it was written, not the copy of the check: that one has its fields in another order,
  // and the next import would then see every transaction as changed.
  const checked = data as Omit<Backup, 'import'> & { import: (Omit<StoredImport, 'txs'> & { txs: { id: string }[] }) | null };
  const own = checked.import && { ...checked.import, txs: JSON.stringify(checked.import.txs) };
  try {
    if (checked.import && new Set(checked.import.txs.map((t) => t.id)).size !== checked.import.txs.length) throw new Error('double id');
    if (own) buildLedger({ txs: fromText(own.txs), attention: own.attention }, checked.answers);
  } catch { throw new BackupError('damaged'); }
  return { ...checked, import: own };
}

export interface BackupState { made?: string; content?: string; later?: string }
/** What is not in the CSV file, to see if something changed since the last backup. */
export const typedContent = ({ answers: a, choices: { watchFile: _, ...c }, typed }: Pick<BackupData, 'answers' | 'choices' | 'typed'>): string => {
  const filled = (o: object) => Object.values(o).some((v) => v !== undefined && v !== null && v !== false && (typeof v !== 'object' || Object.keys(v as object).length > 0));
  return filled(a) || filled(c) || typed.length > 0 ? JSON.stringify([a, c, typed]) : '';
};
const REMIND_AFTER = 30;
/** Something typed is not in a backup yet, and the last backup or "not now" is a month old. */
export function backupDue(content: string, state: BackupState, today: string): boolean {
  if (content === '' || content === state.content) return false;
  const last = [state.made, state.later].filter((d) => d !== undefined).sort().at(-1);
  return last === undefined || (Date.parse(today) - Date.parse(last)) / 86_400_000 >= REMIND_AFTER;
}
