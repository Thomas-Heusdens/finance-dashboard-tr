import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Maybe } from '../../engine/types.ts';
import { dec } from '../../money.ts';
import { valueChart } from '../data/home.ts';
import type { ChartPoint } from '../data/home.ts';
import { overview, yes } from '../data/overview.ts';
import type { HoldingRow, Overview } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import type { ImportResult } from '../data/store.tsx';
import { taxPage } from '../data/tax.ts';
import { Chart } from '../look/chart.tsx';
import { About, Calendar, Code, Foot, HowPercent, Item, Periods, Total, useLength, usePeriod, usePeriodLabel } from '../look/page.tsx';
import type { PeriodState } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top, useCount } from '../look/parts.tsx';
import { pageOf } from '../pages.ts';
import { useFollowed } from '../parts/followed.ts';
import { Money, Percent, useAmount, useFormats } from '../parts/shared.tsx';
import { Holding } from './Holding.tsx';

type SheetName = 'calendar' | 'costs' | 'gain' | 'notes' | 'sold' | 'about';
/** Where the list was before a holding opened, to come back to the same place. */
let place = 0;

/** Home, and on a wide screen the page of one holding next to the same list. */
export function HomeScreen({ isin }: { isin: string | null }) {
  const { ledger, prices, today, tax } = useApp();
  const state = usePeriod(today);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const data = useMemo(() => (ledger ? overview(ledger, prices, today, tax, state.period) : null), [ledger, prices, today, tax, state.period]);
  useLayoutEffect(() => { if (!isin) { scrollTo(0, place); place = 0; } }, [isin]);
  if (!data) return null;
  return (
    <div className="n page" data-open={isin ? '' : undefined}>
      <Nav at="home" />
      <main>
        <div className="pane">{isin ? <Holding key={isin} isin={isin} state={state} onCalendar={() => setSheet('calendar')} /> : <Hero data={data} state={state} onSheet={setSheet} />}</div>
        <section className="list">
          <Holdings data={data} isin={isin} onSheet={setSheet} />
          <Foot data={data} onOpen={() => setSheet('about')} />
        </section>
      </main>
      {sheet && <Sheets sheet={sheet} data={data} state={state} onClose={() => setSheet(null)} />}
      <Added />
    </div>
  );
}

function Hero({ data, state, onSheet }: { data: Overview; state: PeriodState; onSheet: (s: SheetName) => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { ledger, prices, today, storageFailed } = useApp();
  const [at, setAt] = useState<string | null>(null);
  const { span, period } = state;
  const points = useMemo(() => (ledger && data.since ? valueChart(ledger, prices, period, data.since, data.priceDate, today) : []), [ledger, prices, today, period, data]);
  const missing: Maybe = { ok: false, reason: 'price-missing' };
  const known = (p: ChartPoint | undefined): Maybe => (p?.value ? yes(p.value) : missing);
  const point = points.find((p) => p.day === at) ?? null;
  const value = point ? known(point) : span === 'custom' ? known(points.at(-1)) : data.now.totals.portfolioValue;
  const gain: Maybe = !point ? data.gain : point.value && point.even ? yes(point.value.minus(point.even)) : missing;
  const pct = point ? null : data.share?.pct ?? data.now.totals.totalGainPct;
  const label = usePeriodLabel(state, data.since ?? today);
  const id = `${state.id}:${points.length}`;
  const [v, g] = [useCount(value.ok ? value.value.toNumber() : 0, id), useCount(gain.ok ? gain.value.toNumber() : 0, id)];
  // While dragging, the exact number at once. Otherwise it counts to the new one.
  const moving = (m: Maybe, n: number | null) => (n === null || point || !m.ok ? m : yes(dec(n)));
  // A price of a day that is not over always shows its time.
  const dated = (day: string) => `${f.date(day)}${day === data.priceDate && data.priceTime ? `, ${data.priceTime}` : ''}`;
  const text = (p: ChartPoint) => (p.value && p.even ? t('home.point', { date: dated(p.day), value: amount(p.value), gain: amount(p.value.minus(p.even), true) }) : `${dated(p.day)}: ${t('notAvailable')}`);
  return (
    <section className="hero">
      <Top />
      {storageFailed && <p className="alert" role="alert">{t('welcome.storage')}</p>}
      <Notes data={data} onOpen={() => onSheet('notes')} />
      <div className="figures">
        <h1 className="big" style={useLength(value)}><span className="sr">{t('home.value')} </span><Money of={moving(value, v)} /></h1>
        {data.since && <button type="button" className="gainline" onClick={() => onSheet('gain')}>
          {value.ok && <Money of={moving(gain, g)} sign tone />}{value.ok && pct && <Percent of={pct} tone />}<span className="when">{point ? dated(point.day) : label}<span className="sr">, {t('home.how')}</span><Icon name="info" size={18} /></span>
        </button>}
      </div>
      {points.some((p) => p.value) ? <Chart points={points} id={id} at={at} onAt={setAt} name={t('home.chart')} text={text} /> : <p className="nothing">{t(data.since ? 'chart.none' : 'statement.empty')}</p>}
      {data.since && <Periods state={state} onCalendar={() => onSheet('calendar')} />}
    </section>
  );
}

function Holdings({ data, isin, onSheet }: { data: Overview; isin: string | null; onSheet: (s: SheetName) => void }) {
  const { t } = useTranslation();
  const gross = useApp().settings.beforeCosts ?? false;
  if (data.holdings.length === 0 && data.closed.length === 0) return null;
  return <div className="holdings">
    <header>
      <h2>{t('holdings')}</h2>
      <button type="button" className="quiet" onClick={() => onSheet('costs')}>{t(gross ? 'costs.before' : 'costs.after')}<Icon name="down" size={16} /></button>
    </header>
    <ul>
      {data.holdings.map((h) => <Row key={h.isin} holding={h} gross={gross} open={h.isin === isin} />)}
      {data.closed.length > 0 && <li><button type="button" className="row sold" onClick={() => onSheet('sold')}>
        <span className="name">{t('closed')}</span><span className="count">{data.closed.length}</span><Icon name="right" size={18} />
      </button></li>}
    </ul>
  </div>;
}

function Row({ holding: h, gross, open }: { holding: HoldingRow; gross: boolean; open: boolean }) {
  const { gain, gainPct } = gross ? h.beforeCosts : h;
  return <li><a className="row" href={pageOf('holding', h.isin)} aria-current={open ? 'true' : undefined} onClick={() => { place = scrollY; }}>
    <Code name={h.name} /><span className="name">{h.name}</span>
    <span className="eur"><Money of={h.value} /></span>
    <span className="made">{gain.ok && <Money of={gain} sign tone />} <Percent of={gainPct} tone /></span>
  </a></li>;
}

interface Note { text: string; to?: string; /** Hides it for now. */ later?: () => void }
function useNotes(data: Overview): Note[] {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { ledger, prices, today, tax, choices, backup, sample, updated, priceState } = useApp();
  const look = useFollowed().filter((x) => x.states.length > 0).length;
  const advice = useMemo(() => {
    const page = ledger && tax ? taxPage(ledger, prices, today, tax, choices, Number(today.slice(0, 4))) : null;
    return page?.late === true && page.advice?.rows.some((r) => r.verdict === 'useful') === true;
  }, [ledger, prices, today, tax, choices]);
  const count = data.now.attention.length;
  const check = data.now.reconciliation;
  const old = !sample && updated !== null && (Date.parse(today) - Date.parse(updated.slice(0, 10))) / 86_400_000 > 6;
  return [
    ...(count > 0 ? [{ text: t('questions.banner', { count }), to: '#/questions' }] : []),
    ...(check.status === 'off' ? [{ text: t('check.off', { amount: amount(check.difference, true) }) }] : []),
    ...data.withoutPrice.map((h) => ({ text: t('prices.missing', { names: h.name }), to: pageOf('holding', h.isin) })),
    ...(look > 0 ? [{ text: t('watch.look', { count: look }), to: '#/watch' }] : []),
    ...(advice ? [{ text: t('advice.banner'), to: `#/tax/${today.slice(0, 4)}/rebuy` }] : []),
    ...(backup.due ? [{ text: t('backup.due'), to: '#/settings/backup', later: backup.later }] : []),
    ...(priceState === 'failed' && !sample ? [{ text: t('prices.failed'), to: '#/settings/prices' }] : []),
    ...(old ? [{ text: t('prices.old', { date: f.date(updated.slice(0, 10)) }), to: '#/settings/prices' }] : []),
  ];
}

/** Everything that needs a look, in one small line. */
function Notes({ data, onOpen }: { data: Overview; onOpen: () => void }) {
  const { t } = useTranslation();
  const notes = useNotes(data);
  const [only] = notes;
  if (!only) return null;
  if (notes.length === 1 && only.to && !only.later) return <a className="notes" href={only.to}><span>{only.text}</span><Icon name="right" size={16} /></a>;
  return <button type="button" className="notes" onClick={onOpen}><span>{t('home.notes', { count: notes.length })}</span><Icon name="right" size={16} /></button>;
}

let told: ImportResult | null = null;
/** After an import: how many transactions are new. It leaves by itself. */
function Added() {
  const { t } = useTranslation();
  const { lastImport } = useApp();
  const [shown, setShown] = useState<ImportResult | null>(() => (lastImport === told ? null : lastImport));
  useEffect(() => {
    if (!shown) return;
    told = shown;
    const timer = setTimeout(() => setShown(null), 6000);
    return () => clearTimeout(timer);
  }, [shown]);
  return <p className="toast" role="status">{shown && <span>{t('import.added', { count: shown.added })} {shown.duplicates > 0 && t('import.known', { count: shown.duplicates })}</span>}</p>;
}

function Sheets({ sheet, data, state, onClose }: { sheet: SheetName; data: Overview; state: PeriodState; onClose: () => void }) {
  const { t } = useTranslation();
  const app = useApp();
  const notes = useNotes(data);
  if (sheet === 'calendar') return <Calendar state={state} since={data.since} onClose={onClose} />;
  if (sheet === 'costs') {
    const gross = app.settings.beforeCosts ?? false;
    return <Sheet title={t('costs.label')} onClose={onClose}>
      <ul className="options">{[false, true].map((b) => <li key={String(b)}><button type="button" aria-pressed={gross === b} onClick={() => { app.updateSettings({ beforeCosts: b }); onClose(); }}>
        <span>{t(b ? 'costs.before' : 'costs.after')}<small>{t(b ? 'costs.beforeNote' : 'holdingsNote')}</small></span>{gross === b && <Icon name="check" size={20} />}</button></li>)}</ul>
    </Sheet>;
  }
  if (sheet === 'gain') {
    return <Sheet title={t('home.how')} onClose={onClose}>
      <ul className="sums">{data.earned.map((l) => <Item key={l.key} name={t(l.key)}><Money of={l.value} sign /></Item>)}<Total name={t('total')} of={data.gain} sign tone /></ul>
      <HowPercent data={data} />
      <p>{t('home.dotted')}</p>
    </Sheet>;
  }
  if (sheet === 'notes') return <Sheet title={t('home.notesTitle')} onClose={onClose}><ul className="options">{notes.map((x) => <li key={x.text}>{x.to ? <a href={x.to}><span>{x.text}</span><Icon name="right" size={18} /></a> : <p>{x.text}</p>}{x.later && <button type="button" className="link" onClick={() => { x.later?.(); onClose(); }}>{t('backup.later')}</button>}</li>)}</ul></Sheet>;
  if (sheet === 'sold') {
    const gross = app.settings.beforeCosts ?? false;
    return <Sheet title={t('closed')} onClose={onClose}><ul className="options">{data.closed.map((h) => { const { gain, gainPct } = gross ? h.beforeCosts : h; return <li key={h.isin}><a href={pageOf('holding', h.isin)} onClick={onClose}><span>{h.name}</span><span className="end"><Money of={gain} sign tone /> <Percent of={gainPct} tone /></span></a></li>; })}</ul><p>{t('closedNote')}</p></Sheet>;
  }
  return <About data={data} onClose={onClose} />;
}
