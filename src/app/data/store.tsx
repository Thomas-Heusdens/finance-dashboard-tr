import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import sampleCsv from '../../../tests/sample.csv?raw';
import samplePrices from '../../../tests/sample-prices.json';
import sampleAnswers from '../../../tests/sample-answers.json';
import sampleChoices from '../../../tests/sample-choices.json';
import type { Answers, Ledger, PriceLookup } from '../../engine/types.ts';
import { buildLedger } from '../../import/ledger.ts';
import { mergeExports, parseExport } from '../../import/parse.ts';
import type { ParsedExport } from '../../import/parse.ts';
import { priceBook } from '../../prices/book.ts';
import { belgium } from '../../tax/be/index.ts';
import i18n from '../i18n.ts';
import * as db from './db.ts';
import { fetchFile, lookupOf, updatePrices } from './prices.ts';

type Own = ParsedExport & { importedOn: string };
type PriceState = 'idle' | 'loading' | 'failed';
export interface ImportResult { added: number; duplicates: number }

const SAMPLE_DAY = '2026-12-28';
/** Today where the user is, as 2026-12-28. The only place where the app reads the clock. */
const localDay = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };

function useStore() {
  const [ready, setReady] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [sample, setSample] = useState(false);
  const [own, setOwn] = useState<Own | null>(null);
  const [ownAnswers, setOwnAnswers] = useState<Answers>({});
  const [demoAnswers, setDemoAnswers] = useState<Answers>(sampleAnswers);
  const [ownChoices, setOwnChoices] = useState<db.Choices>({});
  const [demoChoices, setDemoChoices] = useState<db.Choices>(sampleChoices);
  const [stored, setStored] = useState<db.StoredPrices[]>([]);
  const [typed, setTyped] = useState<db.TypedPrice[]>([]);
  const [settings, setSettings] = useState<db.Settings>({});
  const [updated, setUpdated] = useState<string | null>(null);
  const [priceState, setPriceState] = useState<PriceState>('idle');
  const [today, setToday] = useState(localDay);
  const [lastImport, setLastImport] = useState<ImportResult | null>(null);

  const refresh = useCallback(async (data: ParsedExport, have: db.StoredPrices[]) => {
    const isins = [...new Set(data.txs.flatMap((t) => (t.kind === 'buy' || t.kind === 'sell' ? [t.isin] : [])))];
    if (isins.length === 0) return;
    setPriceState('loading');
    const update = await updatePrices(isins, have, fetchFile).catch(() => null);
    setPriceState(update ? 'idle' : 'failed');
    if (!update) return;
    const { rows, latest } = update;
    setStored((old) => [...old.filter((o) => !isins.includes(o.isin)), ...rows]);
    setUpdated(latest.updated);
    try {
      await db.savePrices(rows);
      await db.write('pricesCheckedOn', localDay());
      await db.write('pricesUpdated', latest.updated);
    } catch { setStorageFailed(true); }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [data, answers, prices, byHand, saved, checkedOn, lastUpdate, chosen] = await Promise.all([
          db.loadImport(), db.read('answers'), db.loadPrices(), db.loadTyped(), db.read('settings'), db.read('pricesCheckedOn'), db.read('pricesUpdated'), db.read('choices'),
        ]);
        setOwn(data); setOwnChoices(chosen ?? {}); setOwnAnswers(answers ?? {}); setStored(prices); setTyped(byHand); setSettings(saved ?? {}); setUpdated(lastUpdate ?? null);
        if (saved?.language) await i18n.changeLanguage(saved.language);
        setReady(true);
        // At most once a day by itself.
        if (data && checkedOn !== localDay()) await refresh(data, prices);
      } catch { setStorageFailed(true); setReady(true); }
    })();
  }, [refresh]);

  // An installed app can stay open for days: check the date again when it comes back on screen.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible' || localDay() === today) return;
      setToday(localDay());
      if (own) void refresh(own, stored);
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [today, own, stored, refresh]);

  const answers = sample ? demoAnswers : ownAnswers;
  const input = useMemo(() => (sample ? parseExport(sampleCsv) : own), [sample, own]);
  const ledger: Ledger | null = useMemo(() => (input ? buildLedger(input, answers) : null), [input, answers]);
  const prices: PriceLookup = useMemo(() => (sample ? priceBook(samplePrices) : lookupOf(stored, typed)), [sample, stored, typed]);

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

  return {
    ready, storageFailed, sample, settings, ledger, prices, tax, answers, choices, priceState, updated, lastImport: sample ? null : lastImport, typed: sample ? [] : typed,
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
      void refresh(data, stored);
    },
    answer(change: (old: Answers) => Answers) {
      if (sample) { setDemoAnswers(change); return; }
      const next = change(ownAnswers);
      setOwnAnswers(next);
      void db.write('answers', next).catch(() => setStorageFailed(true));
    },
    choose(change: Partial<db.Choices>) {
      if (sample) { setDemoChoices((old) => ({ ...old, ...change })); return; }
      const next = { ...ownChoices, ...change };
      setOwnChoices(next);
      void db.write('choices', next).catch(() => setStorageFailed(true));
    },
    typePrice(price: db.TypedPrice) {
      setTyped((old) => [...old.filter((t) => t.isin !== price.isin || t.day !== price.day), price]);
      void db.saveTyped(price).catch(() => setStorageFailed(true));
    },
    removePrice(isin: string, day: string) {
      setTyped((old) => old.filter((t) => t.isin !== isin || t.day !== day));
      void db.removeTyped(isin, day).catch(() => setStorageFailed(true));
    },
    refreshPrices: () => (own ? refresh(own, stored) : Promise.resolve()),
    async deleteEverything() { await db.deleteEverything(); location.hash = ''; location.reload(); },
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
