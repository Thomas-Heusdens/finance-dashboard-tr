import { useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { inTodaysMoney } from '../../engine/projection.ts';
import { ZERO, dec } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { DEFAULT_YEARS, INFLATION, INFLATION_SOURCE, MAX_YEARS, RATES, WITHDRAWALS, YEARS, projection } from '../data/projection.ts';
import type { Projection, Scenario } from '../data/projection.ts';
import { useApp } from '../data/store.tsx';
import { Band } from '../look/band.tsx';
import { About, Foot, Item, PlanViews, useAllTime } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top, useCount } from '../look/parts.tsx';
import { NumberField } from '../parts/forms.tsx';
import { DOTS, Hidden, Missing, Money, useAmount, useFormats } from '../parts/shared.tsx';

/** Three digits are enough for something this uncertain: about 123.000, not 123.457. */
const about = (d: Decimal) => (d.gte(1000) ? d.toSignificantDigits(3) : d.round());

/** A range in whole euros. Hidden amounts are never in the page, only dots. */
function useRange() {
  const f = useFormats();
  const hidden = useContext(Hidden);
  return (low: Decimal, high: Decimal) => (hidden ? DOTS : f.range(about(low), about(high)));
}
/** An amount for a button: without cents when there are none. */
function useShort() {
  const f = useFormats();
  const hidden = useContext(Hidden);
  return (d: Decimal) => (hidden ? DOTS : d.isInteger() ? f.wholeEuro(d) : f.euro(d));
}

/** What the investments could be worth. Always a range, never one promised number. */
export function FutureScreen() {
  const { t } = useTranslation();
  const f = useFormats();
  const range = useRange();
  const short = useShort();
  const { ledger, prices, today, tax, choices, importedOn } = useApp();
  const all = useAllTime();
  const data = useMemo(() => (ledger ? projection(ledger, prices, today, importedOn ?? today, tax, choices) : null), [ledger, prices, today, importedOn, tax, choices]);
  const [at, setAt] = useState<number | null>(null);
  const [rate, setRate] = useState(1);
  const [sheet, setSheet] = useState<string | null>(null);
  const [low, high] = [data?.scenarios[0], data?.scenarios.at(-1)];
  const id = data ? [data.years, data.monthly, data.change?.after, data.change?.monthly, ...data.scenarios.map((s) => s.percent), rate].join(':') : '';
  const lowNow = useCount(low?.value.toNumber() ?? 0, id);
  const highNow = useCount(high?.value.toNumber() ?? 0, id);
  if (!data || !all) return null;
  const { scenarios, years, endYear, start } = data;
  const shown = scenarios[rate] ?? low;
  const first = endYear - years;
  const point = at === null ? years : Math.min(at, years);
  const value = (s: Scenario | undefined, i = point) => s?.points[i]?.value ?? ZERO;
  const percent = (s: Scenario | undefined) => (s ? f.share(dec(s.percent).div(100)) : '');
  const paid = (i: number) => (start.ok ? start.value : ZERO).plus(shown?.points[i]?.added ?? ZERO);
  const chosen = at !== null;
  const text = low && high ? range(chosen ? value(low) : dec(lowNow ?? low.value), chosen ? value(high) : dec(highNow ?? high.value)) : '';
  const numbers = (pick: (i: number) => Decimal) => Array.from({ length: years + 1 }, (_, i) => pick(i).toNumber());
  const inflation = dec(choices.projection?.inflation ?? INFLATION).div(100);
  const close = () => setSheet(null);
  return (
    <div className="n page">
      <Nav at="plan" />
      <main>
        <section className="hero">
          <Top />
          <PlanViews at="future" />
          <div className="figures">
            <h1 className="big" style={{ '--n': low && high ? range(low.value, high.value).length : 10 } as Record<string, number>}><span className="sr">{t('future.range', { year: first + point })} </span>{low && high ? <span className="money">{text}</span> : <Missing reason={start.ok ? 'other' : start.reason} />}</h1>
            <button type="button" className="gainline two" onClick={() => setSheet('how')}>
              <span className="when">{t('future.inYear', { year: first + point })}<span className="sr">, {t('home.how')}</span><Icon name="info" size={18} /></span>
              {low && high && <span className="also">{t('future.real', { amount: range(inTodaysMoney(value(low), inflation, point), inTodaysMoney(value(high), inflation, point)) })}</span>}
            </button>
          </div>
          {low && high && shown ? <>
            <dl className="prices">
              <div><dt><i className="key" />{t('future.perYear', { rate: percent(shown) })}</dt><dd><Money of={about(value(shown))} whole /></dd></div>
              <div><dt><i className="key dots" />{t('future.put')}</dt><dd><Money of={paid(point)} whole /></dd></div>
            </dl>
            <Band id={id} at={at} onAt={setAt} name={t('future.chart')} text={(i) => t('future.point', { year: first + i, range: range(value(low, i), value(high, i)) })}
              low={numbers((i) => value(low, i))} high={numbers((i) => value(high, i))} line={numbers((i) => value(shown, i))} paid={numbers(paid)} />
          </> : <p className="nothing">{t('future.noBar')}</p>}
          <div className="chips">
            <button type="button" className="chip" onClick={() => setSheet('monthly')}>{t('plan.each', { amount: short(data.monthly) })}<Icon name="down" size={18} /></button>
            <button type="button" className="chip" onClick={() => setSheet('years')}>{t('future.inYears', { count: years })}<Icon name="down" size={18} /></button>
          </div>
        </section>
        <section className="list">
          {shown && <Outcome data={data} shown={shown} rate={rate} onRate={setRate} />}
          <ul className="links">
            {shown && <Link name={t('future.compare', { low: percent(low), middle: percent(scenarios[1]), high: percent(high) })} onClick={() => setSheet('compare')} />}
            {shown && <Link name={t('future.income')} onClick={() => setSheet('income')} />}
            <Link name={t('future.assume')} onClick={() => setSheet('assume')} />
            <Link name={t('future.how')} onClick={() => setSheet('how')} />
          </ul>
          <p className="foot">{t('future.warning')}{tax && <> {t('rebuy.note')}</>}</p>
          <Foot data={all} onOpen={() => setSheet('about')} />
        </section>
      </main>
      {sheet === 'about' ? <About data={all} onClose={close} />
        : sheet === 'monthly' ? <Monthly data={data} onClose={close} />
        : sheet === 'years' ? <Years data={data} onClose={close} />
        : sheet === 'assume' ? <Assumptions onClose={close} />
        : sheet === 'compare' ? <Compare data={data} onClose={close} />
        : sheet === 'income' ? <Sheet title={t('future.income')} onClose={close}><p className="lead">{t('future.incomeNote')}</p>
          <Cases data={data} rows={WITHDRAWALS.map((w, i): Row => [t('future.withdraw', { percent: w }), (s) => <Money of={s.income[i] ?? ZERO} whole />])} /></Sheet>
        : sheet === 'how' && <How data={data} onClose={close} />}
    </div>
  );
}

const Link = ({ name, onClick }: { name: string; onClick: () => void }) => <li><button type="button" onClick={onClick}><span>{name}</span><Icon name="right" size={18} /></button></li>;

/** The sum for one return: worth today, what comes in, growth, and what is left after tax. */
function Outcome({ data, shown, rate, onRate }: { data: Projection; shown: Scenario; rate: number; onRate: (rate: number) => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const hidden = useContext(Hidden);
  const percent = (s: Scenario) => f.share(dec(s.percent).div(100));
  return <div className="holdings">
    <header><h2>{t('future.at', { rate: percent(shown) })}</h2>
      <div className="rates" role="group" aria-label={t('future.rates')}>{data.scenarios.map((s, i) => <button key={i} type="button" aria-pressed={i === rate} onClick={() => onRate(i)}><span>{percent(s)}</span></button>)}</div>
    </header>
    <ul className="sums">
      <Item name={t('future.start')}><Money of={data.start} whole /></Item>
      <Item name={t('future.added')}><Money of={data.added} whole sign /></Item>
      <Item name={t('future.growth')}><Money of={shown.growth} whole sign /></Item>
      <Item strong name={t('future.outcome', { year: data.endYear })} note={t('future.real', { amount: hidden ? DOTS : f.wholeEuro(shown.today) })}><Money of={shown.value} whole /></Item>
      {shown.tax && <>
        <Item name={t('future.tax')}>{shown.tax.ok ? <Money of={shown.tax.value.tax.neg()} whole sign /> : <Missing reason={shown.tax.reason} />}</Item>
        <Item strong name={t('future.after')}>{shown.tax.ok ? <Money of={shown.value.minus(shown.tax.value.tax)} whole /> : <Missing reason={shown.tax.reason} />}</Item>
      </>}
    </ul>
  </div>;
}

function useProjection() {
  const { choices, choose } = useApp();
  const mine = choices.projection ?? {};
  return { mine, set: (change: NonNullable<typeof choices.projection>) => choose({ projection: { ...mine, ...change } }) };
}

function Monthly({ data, onClose }: { data: Projection; onClose: () => void }) {
  const { t } = useTranslation();
  const amount = useAmount();
  const { mine, set } = useProjection();
  const { average, plan } = data;
  return <Sheet title={t('future.monthly')} onClose={onClose}>
    <NumberField label={t('plan.perMonth')} value={mine.monthly ?? data.monthly.toFixed()} placeholder={data.usual.toFixed().replace('.', ',')} onSave={(v) => set({ monthly: v ?? undefined })} />
    <p>{data.source === 'typed' ? t('future.typed') : data.source === 'plan' ? <Trans i18nKey="future.fromPlan" components={[<a key="a" href="#/plan" />]} />
      : average ? t(average.full ? 'future.average' : 'future.averageShort', { amount: amount(average.amount), count: average.months }) : t('future.noAverage')}
      {data.change && <> {t('future.changed', { amount: amount(data.change.monthly), count: data.change.after })}</>}</p>
    {data.source === 'typed' && plan.gt(0) && <button type="button" className="link" onClick={() => { set({ monthly: undefined }); onClose(); }}>{t('future.usePlan', { amount: amount(plan) })}</button>}
  </Sheet>;
}

function Years({ data, onClose }: { data: Projection; onClose: () => void }) {
  const { t } = useTranslation();
  const { set } = useProjection();
  return <Sheet title={t('future.years')} onClose={onClose}>
    <ul className="options">{YEARS.map((y) => <li key={y}><button type="button" aria-pressed={data.years === y} onClick={() => { set({ years: y }); onClose(); }}><span>{t('future.inYears', { count: y })}</span>{data.years === y && <Icon name="check" size={20} />}</button></li>)}</ul>
    <NumberField label={t('future.other')} unit={t('future.unit')} range={[1, MAX_YEARS]} value={YEARS.includes(data.years) ? undefined : String(data.years)} onSave={(v) => set({ years: v === null ? DEFAULT_YEARS : Number(v) })} />
  </Sheet>;
}

function Assumptions({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { mine, set } = useProjection();
  return <Sheet title={t('future.assume')} onClose={onClose}>
    <p className="lead">{t('future.assumptionsNote')}</p>
    {RATES.map((r, i) => <NumberField key={r} percent range={[0, 20]} label={t(`future.rate.${i}`)} value={mine.rates?.[i] ?? r} placeholder={r}
      onSave={(v) => set({ rates: RATES.map((_, n) => (n === i ? v ?? undefined : mine.rates?.[n])) })} />)}
    <NumberField percent range={[0, 20]} label={t('future.inflation')} value={mine.inflation ?? INFLATION} placeholder={INFLATION} onSave={(v) => set({ inflation: v ?? undefined })} />
    <p><Trans i18nKey="future.inflationNote" components={[<a key="a" href={INFLATION_SOURCE} rel="noreferrer">ECB</a>]} /></p>
    <h3>{t('future.change')}</h3>
    <p>{t('future.changeNote')}</p>
    <NumberField label={t('future.changeAfter')} unit={t('future.unit')} range={[1, MAX_YEARS - 1]} value={mine.changeAfter} onSave={(v) => set({ changeAfter: v ?? undefined })} />
    <NumberField label={t('future.changeTo')} value={mine.changeTo} onSave={(v) => set({ changeTo: v ?? undefined })} />
  </Sheet>;
}

type TaxPart = 'gain' | 'exemption' | 'taxable' | 'tax';
const taxOf = (pick: (tax: Record<TaxPart, Decimal>, s: Scenario) => Decimal, sign = false) => (s: Scenario) =>
  (s.tax?.ok ? <Money of={pick(s.tax.value, s)} whole sign={sign} /> : <Missing reason={s.tax?.reason ?? 'other'} />);

/** Everything for the three returns next to each other. */
function Compare({ data, onClose }: { data: Projection; onClose: () => void }) {
  const { t } = useTranslation();
  const taxed = data.scenarios.some((s) => s.tax);
  return <Sheet title={t('future.outcome', { year: data.endYear })} onClose={onClose}>
    <ul className="sums">
      <Item name={t('future.start')}><Money of={data.start} whole /></Item>
      <Item name={t('future.added')}><Money of={data.added} whole sign /></Item>
    </ul>
    <Cases data={data} rows={[
      [t('future.growth'), (s) => <Money of={s.growth} whole sign />],
      [t('future.value'), (s) => <Money of={s.value} whole />, true],
      [t('future.today'), (s) => <Money of={s.today} whole />],
      ...(taxed ? [[t('future.tax'), taxOf((x) => x.tax.neg(), true)], [t('future.after'), taxOf((x, s) => s.value.minus(x.tax)), true]] as Row[] : []),
    ]} />
    <p>{t('future.rounded')}</p>
  </Sheet>;
}

function How({ data, onClose }: { data: Projection; onClose: () => void }) {
  const { t } = useTranslation();
  const taxed = data.scenarios.some((s) => s.tax);
  return <Sheet title={t('future.how')} onClose={onClose}>
    <p className="lead">{t('future.howValue')}</p>
    <p>{t('future.chartNote')}</p>
    <p>{t('future.howCosts')} {t('future.monthNote')} {t('future.rounded')}</p>
    {taxed && <>
      <h3>{t('future.howTax')}</h3>
      <p>{t('future.howTaxNote', { year: data.rulesYear })}</p>
      <Cases data={data} rows={[
        [t('future.taxGain'), taxOf((x) => x.gain)], [t('future.taxExemption'), taxOf((x) => x.exemption)],
        [t('future.taxable'), taxOf((x) => x.taxable)], [t('future.taxTen'), taxOf((x) => x.tax), true],
      ]} />
    </>}
  </Sheet>;
}

type Row = [label: string, cell: (s: Scenario) => ReactNode, strong?: boolean];
/** The scenarios next to each other, also on a phone: each label is on a line above its numbers. */
function Cases({ data, rows }: { data: Projection; rows: Row[] }) {
  const { t } = useTranslation();
  const f = useFormats();
  return (
    <table className="cases">
      <thead><tr>{data.scenarios.map((s, i) => <th key={i} scope="col">{t('future.perYear', { rate: f.share(dec(s.percent).div(100)) })}</th>)}</tr></thead>
      {rows.map(([label, cell, strong]) => (
        <tbody key={label} className={strong ? 'strong' : undefined}>
          <tr><th colSpan={data.scenarios.length} scope="rowgroup">{label}</th></tr>
          <tr>{data.scenarios.map((s, i) => <td key={i}>{cell(s)}</td>)}</tr>
        </tbody>
      ))}
    </table>
  );
}
