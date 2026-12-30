import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import sampleCsv from '../../../tests/sample.csv?raw';
import samplePrices from '../../../tests/sample-prices.json';
import sampleAnswers from '../../../tests/sample-answers.json';
import sampleChoices from '../../../tests/sample-choices.json';
import sampleNames from '../../../tests/sample-names.json';
import type { Answers, Ledger, PriceLookup } from '../../engine/types.ts';
import { buildLedger } from '../../import/ledger.ts';
import { mergeExports, parseExport } from '../../import/parse.ts';
import type { ParsedExport } from '../../import/parse.ts';
import { latestSchema, nowSchema } from '../../prices/files.ts';
import type { Closes } from '../../prices/files.ts';
import { namesSchema } from '../../prices/names.ts';
import { priceBook } from '../../prices/book.ts';
import { belgium } from '../../tax/be/index.ts';
import i18n from '../i18n.ts';
import * as db from './db.ts';
import { backupDue, typedContent, writeBackup } from './backup.ts';
import type { Backup, BackupState } from './backup.ts';
import type { Connection } from './github.ts';
import { forgetPages } from '../pages.ts';
import { saveFile } from '../save.ts';
import { fetchFile, lookupOf, updatePrices, withNow } from './prices.ts';
import type { SearchData } from './watch.ts';

type Own = ParsedExport & { importedOn: string };
type PriceState = 'idle' | 'loading' | 'failed';
export interface ImportResult { added: number; duplicates: number }

const SAMPLE_DAY = '2026-12-28';
/** New prices come about once an hour. Asking a bit more often finds them soon after, and an unchanged file costs almost nothing. */
const CHECK_EVERY = 15 * 60_000;
/** Today where the user is, as 2026-12-28. The only place where the app reads the clock. */
const localDay = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };

/** Everything that needs a price: what was ever bought, and what is watched. */
const isinsOf = (data: ParsedExport | null, choices: db.Choices) =>
  [...new Set([...(data?.txs ?? []).flatMap((t) => (t.kind === 'buy' || t.kind === 'sell' ? [t.isin] : [])), ...(choices.watch ?? []).map((w) => w.isin)])];

/** The sample searches in its own few securities, with their invented prices. */
const sampleSearch = (): SearchData => ({
  rows: namesSchema.parse({ version: 1, updated: SAMPLE_DAY, rows: sampleNames }).rows,
  latest: { version: 1, updated: SAMPLE_DAY, days: ['2026-12-23'], prices: Object.fromEntries(Object.entries(samplePrices).map(([isin, p]) => [isin, [Number(Object.values(p.closes).at(-1)), 0]])) },
});

function useStore() {
  const [ready, setReady] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [sample, setSample] = useState(false);
  const [own, setOwn] = useState<Own | null>(null);
  const [ownAnswers, setOwnAnswers] = useState<Answers>({});
  const [demoAnswers, setDemoAnswers] = useState<Answers>(sampleAnswers);
  const [ownChoices, showChoices] = useState<db.Choices>({});
  // Always the newest choices, also for something that finishes later, such as sending the watchlist.
  const newest = useRef<db.Choices>({});
  const setOwnChoices = useCallback((next: db.Choices) => { newest.current = next; showChoices(next); }, []);
  const [github, setGithub] = useState<Connection | null>(null);
  const [backup, setBackup] = useState<BackupState>({});
  const [demoChoices, setDemoChoices] = useState<db.Choices>(sampleChoices);
  const [stored, setStored] = useState<db.StoredPrices[]>([]);
  const [typed, setTyped] = useState<db.TypedPrice[]>([]);
  const [settings, setSettings] = useState<db.Settings>({});
  const [updated, setUpdated] = useState<string | null>(null);
  const [priceState, setPriceState] = useState<PriceState>('idle');
  const [today, setToday] = useState(localDay);
  const [lastImport, setLastImport] = useState<ImportResult | null>(null);

  /** When all prices were last checked, and whether that is happening now. */
  const checked = useRef(0);
  const busy = useRef(false);

  const refresh = useCallback(async (isins: string[], have: db.StoredPrices[], all = true) => {
    if (isins.length === 0) return;
    setPriceState('loading');
    busy.current = true;
    const update = await updatePrices(isins, have, fetchFile).catch(() => null);
    busy.current = false;
    setPriceState(update ? 'idle' : 'failed');
    if (!update) return;
    if (all) checked.current = Date.now();
    const { rows, latest } = update;
    setStored((old) => [...old.filter((o) => !isins.includes(o.isin)), ...rows]);
    setUpdated(latest.updated);
    try {
      await db.savePrices(rows);
      if (all) await db.write('pricesCheckedAt', checked.current);
      await db.write('pricesUpdated', latest.updated);
    } catch { setStorageFailed(true); }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [data, answers, prices, byHand, saved, checkedAt, lastUpdate, chosen, connection, lastBackup] = await Promise.all([
          db.loadImport(), db.read('answers'), db.loadPrices(), db.loadTyped(), db.read('settings'), db.read('pricesCheckedAt'), db.read('pricesUpdated'), db.read('choices'), db.read('github'), db.read('backup'),
        ]);
        setOwn(data); setGithub(connection ?? null); setBackup(lastBackup ?? {}); setOwnChoices(chosen ?? {}); setOwnAnswers(answers ?? {}); setStored(prices); setTyped(byHand); setSettings(saved ?? {}); setUpdated(lastUpdate ?? null);
        if (saved?.language) await i18n.changeLanguage(saved.language);
        setReady(true);
        checked.current = checkedAt ?? 0;
        if (Math.abs(Date.now() - checked.current) > CHECK_EVERY) await refresh(isinsOf(data, chosen ?? {}), prices);
      } catch { setStorageFailed(true); setReady(true); }
    })();
  }, [refresh, setOwnChoices]);

  // An installed app can stay open for days: check the date and the prices when it comes back on screen, and while it is.
  useEffect(() => {
    const check = () => {
      if (!ready || document.visibilityState !== 'visible') return;
      setToday(localDay());
      if (!busy.current && Math.abs(Date.now() - checked.current) > CHECK_EVERY) void refresh(isinsOf(own, ownChoices), stored);
    };
    const timer = setInterval(check, 5 * 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [ready, own, ownChoices, stored, refresh]);

  const answers = sample ? demoAnswers : ownAnswers;
  const input = useMemo(() => (sample ? parseExport(sampleCsv) : own), [sample, own]);
  const ledger: Ledger | null = useMemo(() => (input ? buildLedger(input, answers) : null), [input, answers]);
  const prices: PriceLookup = useMemo(() => (sample ? priceBook(samplePrices) : lookupOf(stored, typed)), [sample, stored, typed]);

  const closesOf = useCallback((isin: string): Closes | null => {
    if (sample) return (samplePrices as Record<string, { closes: Closes }>)[isin]?.closes ?? null;
    const found = stored.find((s) => s.isin === isin);
    return found ? withNow(found) : null;
  }, [sample, stored]);

  const choices = sample ? demoChoices : ownChoices;
  const { taxOff } = choices;
  /** Null when the user switched the tax pages off. */
  const tax = useMemo(() => (taxOff ? null : belgium(prices)), [taxOff, prices]);

  const replaceSettings = (next: db.Settings) => {
    setSettings(next);
    void db.write('settings', next).catch(() => setStorageFailed(true));
  };
  const updateSettings = (change: db.Settings) => {
    if (change.language) void i18n.changeLanguage(change.language);
    replaceSettings({ ...settings, ...change });
  };

  const content = useMemo(() => typedContent({ answers: ownAnswers, choices: ownChoices, typed }), [ownAnswers, ownChoices, typed]);
  const keepBackup = (next: BackupState) => {
    setBackup(next);
    void db.write('backup', next).catch(() => setStorageFailed(true));
  };

  return {
    ready, storageFailed, sample, settings, ledger, prices, tax, answers, choices, closesOf, priceState, updated, lastImport: sample ? null : lastImport, typed: sample ? [] : typed,
    today: sample ? SAMPLE_DAY : today,
    importedOn: sample ? SAMPLE_DAY : own?.importedOn ?? null,
    showSample: setSample,
    updateSettings, replaceSettings,
    async importFile(text: string): Promise<void> {
      const next = parseExport(text);
      const merged = mergeExports({ txs: own?.txs ?? [], attention: [] }, next);
      const data: Own = { ...merged, importedOn: localDay() };
      setSample(false); setOwn(data);
      setLastImport({ added: merged.txs.length - (own?.txs.length ?? 0), duplicates: merged.duplicates });
      try {
        await db.saveImport(data, data.importedOn);
        // Asks the browser not to clear the data by itself.
        await navigator.storage?.persist?.();
      } catch { setStorageFailed(true); }
      void refresh(isinsOf(data, ownChoices), stored);
    },
    answer(change: (old: Answers) => Answers) {
      if (sample) { setDemoAnswers(change); return; }
      const next = change(ownAnswers);
      setOwnAnswers(next);
      void db.write('answers', next).catch(() => setStorageFailed(true));
    },
    choose(change: Partial<db.Choices>) {
      if (sample) { setDemoChoices((old) => ({ ...old, ...change })); return; }
      const next = { ...newest.current, ...change };
      setOwnChoices(next);
      void db.write('choices', next).catch(() => setStorageFailed(true));
    },
    github,
    /** Null forgets the key. */
    connect(connection: Connection | null) {
      setGithub(connection);
      const saved: PromiseLike<unknown> = connection ? db.write('github', connection) : db.remove('github');
      void Promise.resolve(saved).catch(() => setStorageFailed(true));
    },
    /** Only things that are not in the CSV file: that one can always be exported again. */
    backup: { made: backup.made ?? null, due: !sample && own !== null && backupDue(content, backup, today), later: () => keepBackup({ ...backup, later: today }) },
    async saveBackup() {
      const day = localDay();
      saveFile(writeBackup(await db.loadBackup(), day), `finance-dashboard-backup-${day}.json`, 'application/json');
      keepBackup({ made: day, content });
    },
    /** What is on the device now, to compare with a backup. */
    has: { txs: own?.txs.length ?? 0, any: own !== null || content !== '' },
    /** Replaces everything on the device, except the key for GitHub. */
    async restore(b: Backup) {
      const state: BackupState = { made: b.made, content: typedContent(b) };
      await db.restoreBackup(b, state);
      const data = await db.loadImport();
      setOwn(data); setOwnAnswers(b.answers); setOwnChoices(b.choices); setTyped(b.typed); setSettings(b.settings); setBackup(state); setLastImport(null);
      if (b.settings.language) await i18n.changeLanguage(b.settings.language);
      await navigator.storage?.persist?.().catch(() => false);
      void refresh(isinsOf(data, b.choices), stored);
    },
    typePrice(price: db.TypedPrice) {
      setTyped((old) => [...old.filter((t) => t.isin !== price.isin || t.day !== price.day), price]);
      void db.saveTyped(price).catch(() => setStorageFailed(true));
    },
    removePrice(isin: string, day: string) {
      setTyped((old) => old.filter((t) => t.isin !== isin || t.day !== day));
      void db.removeTyped(isin, day).catch(() => setStorageFailed(true));
    },
    refreshPrices: () => refresh(isinsOf(own, ownChoices), stored),
    /** For something that was just added. The rest was already checked today. */
    watchPrices: (isin: string) => (sample ? Promise.resolve() : refresh([isin], stored, false)),
    /** Names and newest prices of all securities, only when somebody searches. The typed text never leaves the device. */
    async loadSearch(): Promise<SearchData> {
      if (sample) return sampleSearch();
      const [names, latest, now] = await Promise.all([fetchFile('names.json').then((x) => namesSchema.parse(x).rows).catch(() => []), fetchFile('latest.json').then((x) => latestSchema.parse(x)), fetchFile('now.json').then((x) => nowSchema.parse(x)).catch(() => null)]);
      return { rows: names, latest, now };
    },
    async deleteEverything() { await db.deleteEverything(); forgetPages(); location.hash = ''; location.reload(); },
  };
}

export type Store = ReturnType<typeof useStore>;
const Context = createContext<Store | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) {
  return <Context value={useStore()}>{children}</Context>;
}
export function useApp(): Store {
  const store = useContext(Context);
  if (!store) throw new Error('StoreProvider is missing');
  return store;
}
