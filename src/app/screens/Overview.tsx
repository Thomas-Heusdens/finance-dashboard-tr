import { useContext, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { Maybe } from '../../engine/types.ts';
import { ZERO, sum } from '../../money.ts';
import { overview } from '../data/overview.ts';
import type { HoldingRow, Line, Overview, Period } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import { taxPage } from '../data/tax.ts';
import { WatchBanner } from './Watch.tsx';
import { ValueChart } from '../parts/Chart.tsx';
import { Hidden, Missing, Money, Percent, Result, SumLine, Tags, useAmount, useFormats } from '../parts/shared.tsx';
import { pageOf } from '../pages.ts';

const amountOf = (m: Maybe) => (m.ok ? m.value : ZERO);

export function OverviewScreen() {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { ledger, prices, today, lastImport, sample, tax, choices, backup, settings, updateSettings } = useApp();
  const gross = settings.beforeCosts ?? false;
  const [period, setPeriod] = useState<Period>({ kind: 'all' });
  const [day, setDay] = useState<string | null>(null);
  const valid = period.kind !== 'custom' || (period.from !== '' && period.to !== '' && period.from <= period.to);
  const data = useMemo(() => (ledger ? overview(ledger, prices, today, tax, valid ? period : { kind: 'all' }) : null), [ledger, prices, today, tax, period, valid]);
  const advice = useMemo(() => {
    const page = ledger && tax ? taxPage(ledger, prices, today, tax, choices, Number(today.slice(0, 4))) : null;
    return page?.late === true && page.advice?.rows.some((r) => r.verdict === 'useful') === true;
  }, [ledger, prices, today, tax, choices]);
  if (!data) return null;
  const { now, since } = data;
  const gain = now.totals.totalGain;
  const mood = !gain.ok ? null : gain.value.isZero() ? 'even' : gain.value.gt(0) ? 'ahead' : 'behind';
  const count = now.attention.length;

  return (
    <main>
      {lastImport && <p className="notice" role="status">{t('import.added', { count: lastImport.added })} {lastImport.duplicates > 0 && t('import.known', { count: lastImport.duplicates })}</p>}
      {count > 0 && <a className="notice ask" href="#/questions">{t('questions.banner', { count })}</a>}
      <WatchBanner />
      {backup.due && <div className="notice"><p>{t('backup.due')}</p><p className="buttons"><a className="button" href="#/settings">{t('backup.dueOpen')}</a><button type="button" className="button" onClick={backup.later}>{t('backup.later')}</button></p></div>}
      {advice && <a className="notice ask" href="#/tax">{t('advice.banner')}</a>}
      {!since ? <h1>{t('statement.empty')}</h1> : <>
        <h1>
          <Trans i18nKey="statement.worth" components={[<strong key="v"><Money of={now.totals.portfolioValue} /></strong>]} />{' '}
          {mood && gain.ok && <Trans i18nKey={`statement.${mood}`} components={[
            <strong key="g" className={mood === 'behind' ? 'loss' : 'gain'}><Money of={gain.value.abs()} /></strong>]} />}
        </h1>
        {now.totals.totalGainPct.ok && <p className="sub">{t('statement.since', { percent: f.percent(now.totals.totalGainPct.value), date: f.date(since) })}</p>}
        {data.withoutPrice.length > 0 && <p className="sub">{t('prices.missing', { names: data.withoutPrice.map((h) => h.name).join(', ') })}</p>}
        <PeriodPicker period={period} onChange={setPeriod} valid={valid} first={since} today={today} />
      </>}

      {since && <>
        <div className="sums">
          <section>
            <h2>{t('earned')}</h2>
            <Steps lines={data.earned} />
            <Result label={t('total')} value={data.gain} sign />
            {data.share && <PeriodShare gain={data.gain} share={data.share} />}
          </section>
          <section>
            <h2>{t('went')}</h2>
            <ul>{data.went.map((l) => <SumLine key={l.key} line={l} sign={false} />)}</ul>
            <Result label={t('paid')} value={data.paid} />
            {data.back.gt(0) && <p className="note">{t('salesBack', { amount: amount(data.back) })}</p>}
            {!data.otherCosts.isZero() && <p className="note">{t('otherCosts', { amount: amount(data.otherCosts) })}</p>}
          </section>
        </div>
        <section>
          <h2>{t('chart.title')}</h2>
          <ValueChart data={data} day={day} onDay={setDay} />
        </section>
        {data.holdings.length > 0 && <section>
          <h2>{t('holdings')}</h2>
          <div className="switch" role="group" aria-label={t('costs.label')}>
            {[false, true].map((b) => <button key={String(b)} type="button" aria-pressed={gross === b} onClick={() => updateSettings({ beforeCosts: b })}>{t(b ? 'costs.before' : 'costs.after')}</button>)}
          </div>
          <Rows holdings={data.holdings} gross={gross} />
          <p className="note">{t(gross ? 'costs.beforeNote' : 'holdingsNote')}</p>
        </section>}
        {data.closed.length > 0 && <section>
          <h2>{t('closed')}</h2>
          <Rows holdings={data.closed} gross={gross} />
          <p className="note">{t('closedNote')}</p>
        </section>}
      </>}
      <Foot data={data} sample={sample} />
    </main>
  );
}

function PeriodPicker({ period, onChange, valid, first, today }: { period: Period; onChange: (p: Period) => void; valid: boolean; first: string; today: string }) {
  const { t } = useTranslation();
  const choose = (kind: string) => onChange(kind === 'custom' ? { kind, from: first, to: today } : { kind: kind as 'all' });
  return (
    <div className="period">
      <label>{t('period.label')}
        <select value={period.kind} onChange={(e) => choose(e.target.value)}>
          {(['all', 'year', 'months12', 'month', 'custom'] as const).map((k) => <option key={k} value={k}>{t(`period.${k}`)}</option>)}
        </select>
      </label>
      {period.kind === 'custom' && <>
        <label>{t('period.from')} <input type="date" value={period.from} max={today} onChange={(e) => onChange({ ...period, from: e.target.value })} /></label>
        <label>{t('period.to')} <input type="date" value={period.to} max={today} onChange={(e) => onChange({ ...period, to: e.target.value })} /></label>
      </>}
      {!valid && <p className="error" role="alert">{t('period.wrong')}</p>}
      {period.kind !== 'all' && valid && <p className="note">{t('period.note')}</p>}
    </div>
  );
}

/** The percentage of a period, with its calculation written out. */
function PeriodShare({ gain, share }: { gain: Maybe; share: NonNullable<Overview['share']> }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  if (!gain.ok) return null;
  if (!share.pct.ok || !share.start.ok) return <p className="note">{t('period.percent')} <Missing reason={share.pct.ok ? 'other' : share.pct.reason} /></p>;
  return (
    <p className="note">
      <strong>{f.percent(share.pct.value)}</strong>{' '}
      {t('period.share', { gain: amount(gain.value, true), start: amount(share.start.value), added: amount(share.added) })}
      {share.older.gt(0) && <>{' '}{t('period.older', { amount: amount(share.older) })}</>}
    </p>
  );
}

/** Each bar starts where the previous one stopped, so the last one ends at the total gain. */
function Steps({ lines }: { lines: Line[] }) {
  const hidden = useContext(Hidden);
  const known = lines.every((l) => l.value.ok);
  const ends = lines.map((_, i) => sum(lines.slice(0, i + 1).map((l) => amountOf(l.value))).toNumber());
  const low = Math.min(0, ...ends);
  const span = Math.max(0, ...ends) - low;
  const x = (n: number) => ((n - low) / span) * 100;
  return (
    <ul>
      {lines.map((l, i) => {
        const from = ends[i - 1] ?? 0;
        const to = ends[i] ?? 0;
        const width = (Math.abs(to - from) / span) * 100;
        return <SumLine key={l.key} line={l} sign extra={known && !hidden && span > 0 && (
          <svg className="step" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
            {width > 0 && <rect x={Math.min(x(Math.min(from, to)), 99.4)} width={Math.max(width, 0.6)} y="0" height="8" className={to >= from ? 'up' : 'down'} />}
            {low < 0 && <line x1={x(0)} x2={x(0)} y1="0" y2="8" className="zero" />}
          </svg>
        )} />;
      })}
    </ul>
  );
}

function Rows({ holdings, gross }: { holdings: HoldingRow[]; gross: boolean }) {
  const { t } = useTranslation();
  const f = useFormats();
  return (
    <ul className="rows">
      {holdings.map((h) => { const shown = gross ? h.beforeCosts : h; return (
        <li key={h.isin}>
          <a href={pageOf('holding', h.isin)}>
            <span className="name">{h.name}</span>
            <span className="amount">{!h.closed && <Money of={h.value} />}</span>
            <span className="meta">{t('boughtSince', { date: f.shortDate(h.firstPurchase) })} <Tags holding={h} /></span>
            <span className="change">{shown.gain.ok && <Money of={shown.gain} sign tone />} <Percent of={shown.gainPct} /></span>
          </a>
        </li>
      ); })}
    </ul>
  );
}

function Foot({ data, sample }: { data: ReturnType<typeof overview>; sample: boolean }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { importedOn } = useApp();
  const r = data.now.reconciliation;
  return (
    <footer className="foot">
      <p>{r.status === 'not-possible' ? t([`check.${r.reason}`, 'check.price-missing']) : t(`check.${r.status}`, { amount: r.status === 'off' ? amount(r.difference, true) : '' })}</p>
      <p>
        {importedOn && t('importDate', { date: f.date(importedOn) })}<br />
        {data.priceDate && <>{t(data.priceTime ? 'prices.dateTime' : 'prices.date', { date: f.date(data.priceDate), time: data.priceTime })}<br /></>}
        <PriceSource exchanges={data.exchanges} sample={sample} />
      </p>
      <p>{t('disclaimer')}</p>
    </footer>
  );
}

export function PriceSource({ exchanges, sample }: { exchanges: string[]; sample: boolean }) {
  const { t } = useTranslation();
  if (sample) return <>{t('prices.sample')}</>;
  const published = exchanges.filter((e) => e !== 'typed');
  return published.length > 0 ? <>{t('prices.source', { exchange: published.join(', ') })}</> : null;
}
