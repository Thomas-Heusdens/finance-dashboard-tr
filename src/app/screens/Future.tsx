import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { dec } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { DEFAULT_YEARS, INFLATION, INFLATION_SOURCE, MAX_YEARS, RATES, WITHDRAWALS, YEARS, projection } from '../data/projection.ts';
import type { Projection, Scenario } from '../data/projection.ts';
import { useApp } from '../data/store.tsx';
import { ProjectionChart } from '../parts/Chart.tsx';
import { More, NumberField } from '../parts/forms.tsx';
import { Missing, Money, useAmount, useFormats } from '../parts/shared.tsx';

/** Three digits are enough for something this uncertain: about 123.000, not 123.457. */
const about = (d: Decimal) => (d.gte(1000) ? d.toSignificantDigits(3) : d.round());

export function FutureScreen() {
  const { t } = useTranslation();
  const { ledger, prices, today, tax, choices, importedOn } = useApp();
  const data = useMemo(() => (ledger ? projection(ledger, prices, today, importedOn ?? today, tax, choices) : null), [ledger, prices, today, importedOn, tax, choices]);
  const [low, high] = [data?.scenarios[0], data?.scenarios.at(-1)];
  if (!data) return null;
  return (
    <main>
      {low && high ? <>
        <h1><Trans i18nKey="future.range" values={{ year: data.endYear }} components={[<strong key="a"><Money of={about(low.value)} whole /></strong>, <strong key="b"><Money of={about(high.value)} whole /></strong>]} /></h1>
        <p className="sub"><Trans i18nKey="future.real" components={[<Money key="a" of={about(low.today)} whole />, <Money key="b" of={about(high.today)} whole />]} /></p>
      </> : <>
        <h1 className="title">{t('future.title')}</h1>
        <p className="lead">{t('future.noStart')} {!data.start.ok && <Missing reason={data.start.reason} />}</p>
      </>}
      <Inputs data={data} />
      {low && high && <>
        <section><h2>{t('future.chart', { year: data.endYear })}</h2><ProjectionChart data={data} /></section>
        <Outcome data={data} />
      </>}
      <footer className="foot"><p>{t('future.warning')}</p>{tax && <p>{t('rebuy.note')}</p>}<p>{t('disclaimer')}</p></footer>
    </main>
  );
}

function Inputs({ data }: { data: Projection }) {
  const { t } = useTranslation();
  const amount = useAmount();
  const { choices, choose } = useApp();
  const mine = choices.projection ?? {};
  const set = (change: NonNullable<typeof choices.projection>) => choose({ projection: { ...mine, ...change } });
  const [custom, setCustom] = useState(!YEARS.includes(data.years));
  // A new number from a button has to appear in the field as well.
  const [round, setRound] = useState(0);
  const { average, plan } = data;
  return <>
    <div className="inline">
      <NumberField key={round} label={t('future.monthly')} value={mine.monthly ?? data.monthly.toFixed()} placeholder={data.usual.toFixed().replace('.', ',')} onSave={(v) => set({ monthly: v ?? undefined })} />
      <div className="field"><label htmlFor="years">{t('future.years')}</label>
        <select id="years" value={custom ? 'other' : data.years} onChange={(e) => { const own = e.target.value === 'other'; setCustom(own); if (!own) set({ years: Number(e.target.value) }); }}>
          {YEARS.map((y) => <option key={y} value={y}>{t('future.inYears', { years: y })}</option>)}
          <option value="other">{t('future.other')}</option>
        </select></div>
      {custom && <NumberField label={t('future.ownYears')} unit={t('future.unit')} range={[1, MAX_YEARS]} value={String(data.years)} onSave={(v) => set({ years: v === null ? DEFAULT_YEARS : Number(v) })} />}
    </div>
    <p className="note">
      {data.source === 'typed' ? t('future.typed') : data.source === 'plan' ? <Trans i18nKey="future.fromPlan" components={[<a key="a" href="#/plan" />]} />
        : average ? t(average.full ? 'future.average' : 'future.averageShort', { amount: amount(average.amount), count: average.months }) : t('future.noAverage')}
      {data.change && <> {t('future.changed', { amount: amount(data.change.monthly), years: data.change.after })}</>}
    </p>
    {data.source === 'typed' && plan.gt(0) && <button type="button" className="text start" onClick={() => { set({ monthly: undefined }); setRound(round + 1); }}>{t('future.usePlan', { amount: amount(plan) })}</button>}
    <More title={t('future.change')}>
      <p className="note above">{t('future.changeNote')}</p>
      <NumberField label={t('future.changeAfter')} unit={t('future.unit')} range={[1, MAX_YEARS - 1]} value={mine.changeAfter} onSave={(v) => set({ changeAfter: v ?? undefined })} />
      <NumberField label={t('future.changeTo')} value={mine.changeTo} onSave={(v) => set({ changeTo: v ?? undefined })} />
    </More>
    <More title={t('future.assumptions')}>
      <p className="note above">{t('future.assumptionsNote')}</p>
      {RATES.map((r, i) => <NumberField key={r} percent range={[0, 20]} label={t(`future.rate.${i}`)} value={mine.rates?.[i] ?? r} placeholder={r}
        onSave={(v) => set({ rates: RATES.map((_, n) => (n === i ? v ?? undefined : mine.rates?.[n])) })} />)}
      <NumberField percent range={[0, 20]} label={t('future.inflation')} value={mine.inflation ?? INFLATION} placeholder={INFLATION} onSave={(v) => set({ inflation: v ?? undefined })} />
      <p className="note"><Trans i18nKey="future.inflationNote" components={[<a key="a" href={INFLATION_SOURCE} rel="noreferrer">ECB</a>]} /></p>
    </More>
  </>;
}

function Outcome({ data }: { data: Projection }) {
  const { t } = useTranslation();
  const taxed = data.scenarios.some((s) => s.tax);
  const taxOf = (pick: (x: { gain: Decimal; exemption: Decimal; taxable: Decimal; tax: Decimal }, s: Scenario) => Decimal) => (s: Scenario) =>
    (s.tax?.ok ? <Money of={pick(s.tax.value, s)} whole /> : <Missing reason={s.tax?.reason ?? 'other'} />);
  return (
    <section>
      <h2>{t('future.outcome', { year: data.endYear })}</h2>
      <dl className="facts">
        <div><dt>{t('future.start')}</dt><dd><Money of={data.start} /></dd></div>
        <div><dt>{t('future.added')}</dt><dd><Money of={data.added} /></dd></div>
      </dl>
      <Cases data={data} rows={[
        ['future.growth', (s) => <Money of={s.growth} whole sign />],
        ['future.value', (s) => <Money of={s.value} whole />, true],
        ['future.today', (s) => <Money of={s.today} whole />],
        ...(taxed ? [['future.tax', taxOf((x) => x.tax)], ['future.after', taxOf((x, s) => s.value.minus(x.tax))]] as Row[] : []),
      ]} />
      <h3>{t('future.income')}</h3>
      <p className="note above">{t('future.incomeNote')}</p>
      <Cases data={data} rows={WITHDRAWALS.map((w, i): Row => [t('future.withdraw', { percent: w }), (s) => <Money of={s.income[i] ?? dec(0)} whole />])} />
      <More title={t('future.how')}>
        <p>{t('future.howValue')}</p>
        <p className="note">{t('future.howCosts')}</p>
        {taxed && <>
          <h3>{t('future.howTax')}</h3>
          <p className="note above">{t('future.howTaxNote', { year: data.rulesYear })}</p>
          <Cases data={data} rows={[
            ['future.taxGain', taxOf((x) => x.gain)], ['future.taxExemption', taxOf((x) => x.exemption)],
            ['future.taxable', taxOf((x) => x.taxable)], ['future.taxTen', taxOf((x) => x.tax), true],
          ]} />
        </>}
        <p className="note">{t('future.monthNote')}</p>
      </More>
    </section>
  );
}

type Row = [label: string, cell: (s: Scenario) => ReactNode, strong?: boolean];
/** The scenarios next to each other, also on a phone: each label is on a line above its numbers. */
function Cases({ data, rows }: { data: Projection; rows: Row[] }) {
  const { t, i18n } = useTranslation();
  const f = useFormats();
  return (
    <table className="cases">
      <thead><tr>{data.scenarios.map((s, i) => <th key={i} scope="col">{t('future.perYear', { rate: f.share(dec(s.percent).div(100)) })}</th>)}</tr></thead>
      {rows.map(([label, cell, strong]) => (
        <tbody key={label} className={strong ? 'strong' : undefined}>
          <tr><th colSpan={data.scenarios.length} scope="rowgroup">{i18n.exists(label) ? t(label) : label}</th></tr>
          <tr>{data.scenarios.map((s, i) => <td key={i}>{cell(s)}</td>)}</tr>
        </tbody>
      ))}
    </table>
  );
}
