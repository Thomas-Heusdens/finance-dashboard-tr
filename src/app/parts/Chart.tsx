import { useContext } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { HoldingDetail } from '../data/holding.ts';
import type { Overview } from '../data/overview.ts';
import type { Decimal } from '../../money.ts';
import { Hidden, Money, useFormats } from './shared.tsx';

// Only the position on the screen uses normal numbers. Every amount shown as text comes from the exact value.
interface Point { day: string; time: number; [line: string]: number | string | null }
const DAY = 86_400_000;

/** About four round dates: months for a long time, days for a short one. */
function ticks(points: Point[]): { at: number[]; months: boolean } {
  const [first, last] = [points[0]?.time ?? 0, points.at(-1)?.time ?? 0];
  const months = (last - first) / DAY > 75;
  const starts = months ? points.filter((p, i) => i > 0 && p.day.slice(0, 7) !== points[i - 1]?.day.slice(0, 7)) : points;
  const every = Math.max(1, Math.ceil(starts.length / 4));
  return { at: starts.filter((_, i) => i % every === 0).map((p) => p.time), months };
}

/** The shared frame of both charts. The numbers of the chosen day are shown above it, so nothing covers the lines. */
function Frame({ points, onDay, summary, zero, children }: {
  points: Point[]; onDay: (day: string | null) => void; summary: string; zero: boolean; children: ReactNode;
}) {
  const f = useFormats();
  const hidden = useContext(Hidden);
  const { at, months } = ticks(points);
  const choose = (s: { isTooltipActive?: boolean; activeLabel?: unknown }) =>
    onDay(s.isTooltipActive ? points.find((p) => p.time === Number(s.activeLabel))?.day ?? null : null);
  return (
    <figure className="chart">
      <figcaption className="sr">{summary}</figcaption>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={points} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
          onMouseMove={choose} onMouseLeave={() => onDay(null)} onTouchMove={choose} onTouchEnd={() => onDay(null)}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="time" type="number" scale="time" domain={['dataMin', 'dataMax']} ticks={at}
            tickFormatter={(time: number) => { const day = new Date(time).toISOString().slice(0, 10); return months ? f.month(day) : f.dayMonth(day); }}
            tick={{ fill: 'var(--soft)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--axis)' }} height={24} />
          <YAxis orientation="right" width={hidden ? 4 : 46} tickCount={4} domain={zero ? [0, 'auto'] : ['auto', 'auto']}
            tickFormatter={(n: number) => (hidden ? '' : f.axis(n))} tick={{ fill: 'var(--soft)', fontSize: 12 }} tickLine={false} axisLine={false} />
          {children}
          <Tooltip cursor={{ stroke: 'var(--soft)', strokeWidth: 1 }} isAnimationActive={false} content={() => null} />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  );
}
const still = { isAnimationActive: false, dot: false } as const;
const activeDot = { r: 4.5, fill: 'var(--value-line)', stroke: 'var(--page)', strokeWidth: 2 };

function Row({ mark, label, value }: { mark: string; label: string; value?: Decimal | null | undefined }) {
  return (
    <div>
      <dt><i className={`key ${mark}`} />{label}</dt>
      {value !== undefined && <dd><Money of={value ?? { ok: false, reason: 'price-missing' }} /></dd>}
    </div>
  );
}

export function ValueChart({ data, day, onDay }: { data: Overview; day: string | null; onDay: (day: string | null) => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const shown = data.history.find((p) => p.day === day) ?? data.history.at(-1);
  const points: Point[] = data.history.map((p) => ({ day: p.day, time: Date.parse(p.day), value: p.value?.toNumber() ?? null, cost: p.cost.toNumber() }));
  const last = points.findLast((p) => p.value !== null);
  const first = points[0];
  if (!first || !last || !shown) return <p className="note">{t('chart.none')}</p>;
  return <>
    <p className="day">{f.date(shown.day)}</p>
    <dl className="legend"><Row mark="value" label={t('chart.value')} value={shown.value} /><Row mark="cost" label={t('chart.cost')} value={shown.cost} /></dl>
    <Frame points={points} onDay={onDay} zero summary={t('chart.summary', { from: f.date(first.day), to: f.date(last.day) })}>
      <Area {...still} dataKey="value" type="linear" stroke="none" fill="var(--value-line)" fillOpacity={0.1} activeDot={false} />
      <Line {...still} dataKey="cost" type="stepAfter" stroke="var(--cost-line)" strokeWidth={2} activeDot={false} />
      <Line {...still} dataKey="value" type="linear" stroke="var(--value-line)" strokeWidth={2} strokeLinejoin="round" activeDot={activeDot} />
      <ReferenceDot x={last.time} y={Number(last.value)} r={4.5} fill="var(--value-line)" stroke="var(--page)" strokeWidth={2} />
    </Frame>
    <p className="note">{t('chart.help')}</p>
  </>;
}

export function PriceChart({ data, day, onDay }: { data: HoldingDetail; day: string | null; onDay: (day: string | null) => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { holding, trades } = data;
  const known = data.points.filter((p) => p.price !== null);
  const shown = data.points.find((p) => p.day === day) ?? known.at(-1);
  const points: Point[] = data.points.map((p) => ({ day: p.day, time: Date.parse(p.day), price: p.price?.toNumber() ?? null }));
  const [first, last] = [points[0], points.at(-1)];
  if (known.length < 2 || !first || !last || !shown) return <p className="note">{t('chart.none')}</p>;
  const average = holding.averagePrice.ok ? holding.averagePrice.value : null;
  const sold = trades.some((x) => x.kind === 'sell');
  return <>
    <p className="day">{f.date(shown.day)}</p>
    <dl className="legend">
      <Row mark="value" label={t('chart.price')} value={shown.price} />
      {average && <Row mark="average" label={t('chart.average')} value={average} />}
      <Row mark="buy" label={t('chart.buy')} />
      {sold && <Row mark="sell" label={t('chart.sell')} />}
    </dl>
    <Frame points={points} onDay={onDay} zero={false} summary={t('chart.priceSummary', { name: holding.name, from: f.date(first.day), to: f.date(last.day) })}>
      {average && <ReferenceLine y={average.toNumber()} stroke="var(--soft)" strokeWidth={1.5} strokeDasharray="6 4" ifOverflow="extendDomain" />}
      <Line {...still} dataKey="price" type="linear" stroke="var(--value-line)" strokeWidth={2} strokeLinejoin="round" activeDot={activeDot} />
      {/* Sales first and larger, so a sale and a purchase on the same day both stay visible. */}
      {trades.toSorted((a, b) => Number(a.kind === 'buy') - Number(b.kind === 'buy')).map((x) => (
        <ReferenceDot key={x.id} x={Math.min(Math.max(Date.parse(x.date), first.time), last.time)} y={x.price.toNumber()} r={x.kind === 'buy' ? 5 : 8} ifOverflow="extendDomain" strokeWidth={2}
          fill={x.kind === 'buy' ? 'var(--ink)' : 'var(--page)'} stroke={x.kind === 'buy' ? 'var(--page)' : 'var(--ink)'} />
      ))}
    </Frame>
  </>;
}
