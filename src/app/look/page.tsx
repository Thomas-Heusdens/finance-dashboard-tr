import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Maybe } from '../../engine/types.ts';
import { SPANS, initials, periodOf } from '../data/home.ts';
import type { Span } from '../data/home.ts';
import { daysOf, overview } from '../data/overview.ts';
import type { Overview, Period } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import { Missing, Money, PriceSource, useAmount, useFormats } from '../parts/shared.tsx';
import { Icon, Sheet, Views } from './parts.tsx';

// What several pages share around their number: the period, the grey line at the end, and the rows of a sheet.

/** Everything since the first purchase. */
export function useAllTime(): Overview | null {
  const { ledger, prices, today, tax } = useApp();
  return useMemo(() => (ledger ? overview(ledger, prices, today, tax) : null), [ledger, prices, today, tax]);
}

/** The three views of Plan. Without the tax pages, two. */
export function PlanViews({ at }: { at: 'plan' | 'future' | 'tax' }) {
  const { t } = useTranslation();
  const { tax } = useApp();
  return <Views at={at} of={[{ to: 'plan', name: t('home.view.next') }, { to: 'future', name: t('home.view.ahead') }, ...(tax ? [{ to: 'tax', name: t('nav.tax') }] : [])]} />;
}

/** The chosen period. Home shares it with the page of a holding. */
export function usePeriod(today: string) {
  const [span, setSpan] = useState<Span>('all');
  const [own, setOwn] = useState({ from: '', to: '' });
  const period: Period = useMemo(() => (span === 'custom' ? { kind: 'custom', ...own } : periodOf(span, today)), [span, own, today]);
  const choose = (next: Span, dates?: { from: string; to: string }) => { if (dates) setOwn(dates); setSpan(next); };
  return { span, period, choose, id: `${span}:${own.from}:${own.to}` };
}
export type PeriodState = ReturnType<typeof usePeriod>;

/** "since 19 Jan 2026", "past month" or the chosen dates. */
export function usePeriodLabel({ span, period }: PeriodState, since: string): string {
  const { t } = useTranslation();
  const f = useFormats();
  const days = daysOf(period, useApp().today);
  if (!days || (days.from <= since && days.to === useApp().today)) return t('home.since', { date: f.shortDate(since) });
  return span === 'custom' ? `${f.shortDate(days.from)} – ${f.shortDate(days.to)}` : t(`home.past.${span}`);
}

/** The size follows the number of characters, so a million fits on a small phone too. */
export function useLength(value: Maybe, sign = false): CSSProperties {
  const amount = useAmount();
  return { '--n': Math.max(value.ok ? amount(value.value, sign).length : 10, 7) } as CSSProperties;
}

export function Periods({ state, onCalendar }: { state: PeriodState; onCalendar: () => void }) {
  const { t } = useTranslation();
  const other = !(SPANS as readonly string[]).includes(state.span);
  return (
    <div className="periods" role="group" aria-label={t('period.label')}>
      {SPANS.map((s) => <button key={s} type="button" aria-pressed={state.span === s} aria-label={t(`home.long.${s}`)} onClick={() => state.choose(s)}><span>{t(`home.short.${s}`)}</span></button>)}
      <button type="button" className="other" aria-pressed={other} aria-label={t('home.calendar')} title={t('home.calendar')} onClick={onCalendar}><span><Icon name="calendar" size={20} /></span></button>
    </div>
  );
}

/** This month, this year or own dates. */
export function Calendar({ state, since, onClose }: { state: PeriodState; since: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { today } = useApp();
  const choose = (s: Span, dates?: { from: string; to: string }) => { state.choose(s, dates); onClose(); };
  return <Sheet title={t('home.calendar')} onClose={onClose}>
    <ul className="options">{(['month', 'year'] as const).map((s) => <li key={s}><button type="button" aria-pressed={state.span === s} onClick={() => choose(s)}><span>{t(`period.${s}`)}</span>{state.span === s && <Icon name="check" size={20} />}</button></li>)}</ul>
    <OwnDates since={since ?? today} onChoose={(dates) => choose('custom', dates)} />
  </Sheet>;
}

function OwnDates({ since, onChoose }: { since: string; onChoose: (dates: { from: string; to: string }) => void }) {
  const { t } = useTranslation();
  const { today } = useApp();
  const [from, setFrom] = useState(since);
  const [to, setTo] = useState(today);
  const valid = from !== '' && to !== '' && from <= to;
  return (
    <form className="dates" onSubmit={(e) => { e.preventDefault(); if (valid) onChoose({ from, to }); }}>
      <label>{t('period.from')}<input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /></label>
      <label>{t('period.to')}<input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></label>
      {!valid && <p role="alert">{t('period.wrong')}</p>}
      <button type="submit" className="go" disabled={!valid}>{t('home.apply')}</button>
    </form>
  );
}

/** The grey line at the end of a page with prices. */
export function Foot({ data, onOpen }: { data: Overview; onOpen: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { importedOn, sample } = useApp();
  if (!importedOn) return null;
  return <button type="button" className="foot" onClick={onOpen}>
    {data.priceDate && <>{t('home.foot', { prices: `${f.dayMonth(data.priceDate)}${data.priceTime ? `, ${data.priceTime}` : ''}`, imported: f.dayMonth(importedOn) })}<br /></>}{t(sample ? 'prices.sample' : 'home.source')}
  </button>;
}

/** Behind it: the exchange, the check that everything adds up, and what this app is not. */
export function About({ data, more, onClose }: { data: Overview; more?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const amount = useAmount();
  const { sample } = useApp();
  const r = data.now.reconciliation;
  return <Sheet title={t('home.about')} onClose={onClose}>
    <p><PriceSource exchanges={data.exchanges} sample={sample} /> {more}</p>
    <p>{r.status === 'not-possible' ? t([`check.${r.reason}`, 'check.price-missing']) : t(`check.${r.status}`, { amount: r.status === 'off' ? amount(r.difference, true) : '' })}</p>
    <p>{t('disclaimer')}</p>
  </Sheet>;
}

/** How the percentage of the total gain is calculated, for the chosen period. */
export function HowPercent({ data }: { data: Overview }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const pct = data.now.totals.totalGainPct;
  if (!data.gain.ok) return null;
  if (!data.share) return pct.ok && data.paid.ok ? <p>{t('home.howAll', { percent: f.percent(pct.value), gain: amount(data.gain.value, true), paid: amount(data.paid.value) })}</p> : null;
  const { share } = data;
  if (!share.pct.ok) return <p>{t('period.percent')} <Missing reason={share.pct.reason} /></p>;
  return share.start.ok ? <p>{f.percent(share.pct.value)} {t('period.share', { gain: amount(data.gain.value, true), start: amount(share.start.value), added: amount(share.added) })}{share.older.gt(0) && <> {t('period.older', { amount: amount(share.older) })}</>}</p> : null;
}

export const Code = ({ name }: { name: string }) => <span className="code" aria-hidden="true">{initials(name)}</span>;

/** A row that opens a sheet or a page, or another site. */
export function Go({ name, count, href, out = false, onClick }: { name: string; count?: ReactNode; href?: string; /** Opens another site. */ out?: boolean; onClick?: () => void }) {
  const inside = <><span>{name}</span>{count !== undefined && <span className="count">{count}</span>}<Icon name={out ? 'out' : 'right'} size={18} /></>;
  return <li>{href ? <a href={href} onClick={onClick} {...(out ? { target: '_blank', rel: 'noreferrer' } : {})}>{inside}</a> : <button type="button" onClick={onClick}>{inside}</button>}</li>;
}

/** A line of a sum in a sheet: name, a small note, and the amount. `strong` is the result. */
export const Item = ({ name, note, children, strong = false }: { name: string; note?: string | undefined; children: ReactNode; strong?: boolean }) =>
  <li className={strong ? 'sum' : undefined}><span>{name}{note && <small>{note}</small>}</span>{children}</li>;

/** The result of a sum. Only a gain or a loss has a colour: costs are plain numbers. */
export const Total = ({ name, of, sign = false, tone = false }: { name: string; of: Maybe; sign?: boolean; tone?: boolean }) => <Item strong name={name}><Money of={of} sign={sign} tone={tone} /></Item>;
