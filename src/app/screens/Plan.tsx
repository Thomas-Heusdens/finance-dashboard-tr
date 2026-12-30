import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { allocation, planMonths } from '../../engine/plan.ts';
import type { PlanMonth } from '../../engine/plan.ts';
import { snapshot } from '../../engine/snapshot.ts';
import type { Holding } from '../../engine/snapshot.ts';
import { ZERO, dec, sum } from '../../money.ts';
import { planOf } from '../data/plan.ts';
import type { Plan } from '../data/plan.ts';
import { isIsin, readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { More, NumberField, ShareBar } from '../parts/forms.tsx';
import { Missing, Money, useAmount, useFormats } from '../parts/shared.tsx';
import { pageOf } from '../pages.ts';

/** Conditions of Trade Republic's Belgian customer agreement, annex 9, checked on 29 December 2026. */
const SAVEBACK = { max: '15', minimum: '50' };

export function PlanScreen() {
  const { t } = useTranslation();
  const { ledger, prices, today, tax, importedOn, choices } = useApp();
  const holdings = useMemo(() => (ledger ? snapshot(ledger, prices, today, tax).holdings.filter((h) => !h.closed) : []), [ledger, prices, today, tax]);
  const asOf = importedOn ?? today;
  const months = useMemo(() => (ledger ? planMonths(ledger, asOf) : []), [ledger, asOf]);
  const plan = useMemo(() => (ledger ? planOf(ledger, asOf, choices) : null), [ledger, asOf, choices]);
  return (
    <main>
      {plan && <Allocation holdings={holdings} plan={plan} />}
      <Saveback months={months} asOf={asOf} />
      <footer className="foot"><p>{t('disclaimer')}</p></footer>
    </main>
  );
}

function Allocation({ holdings, plan }: { holdings: Holding[]; plan: Plan }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { choices, choose } = useApp();
  const { targets, monthly } = plan;
  // The fields have to show the numbers of the file again after going back to it.
  const [round, setRound] = useState(0);
  const next = choices.next ? dec(choices.next) : monthly;
  const data = allocation(holdings, targets, next);
  const outside = holdings.filter((h) => !targets.some((x) => x.isin === h.isin));
  const scale = Math.max(0.01, ...data.rows.flatMap((r) => [r.actual?.toNumber() ?? 0, r.target?.toNumber() ?? 0]));
  if (targets.length === 0) {
    return <>
      <h1 className="title">{t('plan.title')}</h1>
      <p className="lead">{t('plan.empty')}</p>
      <section><h2>{t('plan.target')}</h2><Targets holdings={holdings} plan={plan} /></section>
      <Outside holdings={outside} all={holdings} />
    </>;
  }
  return <>
    <h1><Trans i18nKey="plan.next" components={[<strong key="a"><Money of={next} /></strong>]} /></h1>
    <p className="sub">{t('plan.nextNote')}</p>
    <div className="inline"><NumberField label={t('plan.amount')} value={choices.next ?? monthly.toFixed()} onSave={(v) => choose({ next: v ?? undefined })} /></div>
    {data.missing.length > 0 && <p className="notice" role="status">{t('prices.missing', { names: data.missing.join(', ') })}</p>}
    <section>
      <h2>{t('plan.split')}</h2>
      <ul className="rows">{data.rows.map((r) => (
        <li key={r.isin}>
          <span className="name">{r.name}</span>
          <span className="amount">{r.add ? <Money of={r.add} sign={r.add.gt(0)} /> : <Missing reason="price-missing" />}</span>
          <ShareBar part={r.actual} target={r.target} scale={scale} />
          <span className="meta wide">
            {r.actual && r.target ? t('plan.shares', { actual: f.share(r.actual), target: f.share(r.target) }) : r.target && t('plan.targetOnly', { target: f.share(r.target) })}
            {r.after && <>{' '}{t('plan.after', { after: f.share(r.after) })}</>}
          </span>
        </li>
      ))}</ul>
      <p className="note">{t('plan.splitNote')}</p>
      {!plan.typed && plan.found.filter((p) => p.rhythm !== 'monthly').map((p) => <p key={p.isin} className="note">{t(`plan.rhythm.${p.rhythm}`, { name: p.name, amount: amount(p.amount) })}</p>)}
      {!plan.typed && <p className="note">{t('plan.auto')}</p>}
      {plan.other && <>
        <p className="note">{t('plan.differs', { amount: amount(plan.other) })}</p>
        <button type="button" className="text start" onClick={() => { choose({ targets: [] }); setRound(round + 1); }}>{t('plan.follow')}</button>
      </>}
      <More title={t('plan.edit')}>{!plan.typed && <p className="note above">{t('plan.editNote')}</p>}<Targets key={round} holdings={holdings} plan={plan} /></More>
    </section>
    <Outside holdings={outside} all={holdings} />
  </>;
}

/** The monthly amounts, with a way to add something the user does not own yet. */
function Targets({ holdings, plan }: { holdings: Holding[]; plan: Plan }) {
  const { t } = useTranslation();
  const amountOf = useAmount();
  const { choose } = useApp();
  // The first change copies the plans of the file, and from then on the typed numbers count.
  const targets = plan.targets.map((x) => ({ isin: x.isin, name: x.name, amount: x.amount.toFixed() }));
  const options = holdings.filter((h) => !targets.some((x) => x.isin === h.isin));
  const [pick, setPick] = useState('');
  const [isin, setIsin] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const other = pick === 'other' || options.length === 0;
  const add = () => {
    const code = isin.trim().toUpperCase();
    const known = options.find((h) => h.isin === (pick || options[0]?.isin));
    const chosen = other ? { isin: code, name: name.trim() || code } : known && { isin: known.isin, name: known.name };
    const euros = readPrice(amount);
    if (!chosen || (other && (!isIsin(code) || targets.some((x) => x.isin === code)))) { setError('plan.isinWrong'); return; }
    if (!euros) { setError('numberWrong'); return; }
    choose({ targets: [...targets, { ...chosen, amount: euros }] });
    setPick(''); setIsin(''); setName(''); setAmount(''); setError(null);
  };
  return <>
    <ul className="rows">{targets.map((x) => (
      <li key={x.isin}>
        <NumberField label={x.name} value={x.amount} onSave={(v) => choose({ targets: targets.map((y) => (y.isin === x.isin ? { ...y, amount: v ?? '0' } : y)) })} />
        <button type="button" className="text" aria-label={t('plan.removeName', { name: x.name })} onClick={() => choose({ targets: targets.filter((y) => y.isin !== x.isin) })}>{t('typed.remove')}</button>
      </li>
    ))}</ul>
    {targets.length > 0 && <p className="note">{t('plan.monthly', { amount: amountOf(sum(targets.map((x) => dec(x.amount)))) })}</p>}
    <h3>{t('plan.add')}</h3>
    <form className="fields" onSubmit={(e) => { e.preventDefault(); add(); }}>
      {options.length > 0 && <label>{t('plan.fund')}
        <select value={pick || options[0]?.isin} onChange={(e) => setPick(e.target.value)}>
          {options.map((h) => <option key={h.isin} value={h.isin}>{h.name}</option>)}
          <option value="other">{t('plan.other')}</option>
        </select></label>}
      {other && <>
        <label>{t('holding.isin')}<input autoComplete="off" autoCapitalize="characters" value={isin} onChange={(e) => setIsin(e.target.value)} /></label>
        <label>{t('plan.name')}<input autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
      </>}
      <label>{t('plan.perMonth')}<input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <button type="submit" className="button">{t('plan.addButton')}</button>
    </form>
    {error && <p className="error" role="alert">{t(error)}</p>}
  </>;
}

/** What has no target: shown, but not part of the plan. */
function Outside({ holdings, all }: { holdings: Holding[]; all: Holding[] }) {
  const { t } = useTranslation();
  const f = useFormats();
  if (holdings.length === 0) return null;
  const total = all.every((h) => h.value.ok) ? sum(all.map((h) => (h.value.ok ? h.value.value : ZERO))) : null;
  const sorted = [...holdings].sort((a, b) => (b.value.ok ? b.value.value : ZERO).cmp(a.value.ok ? a.value.value : ZERO));
  const group = (title: string, rows: Holding[]) => rows.length > 0 && (
    <section>
      <h2>{t(title)}</h2>
      <ul className="rows">{rows.map((h) => (
        <li key={h.isin}><a href={pageOf('holding', h.isin)}>
          <span className="name">{h.name}</span><span className="amount"><Money of={h.value} /></span>
          {h.value.ok && total?.gt(0) && <span className="meta">{t('plan.ofAll', { share: f.share(h.value.value.div(total)) })}</span>}
        </a></li>
      ))}</ul>
    </section>
  );
  return <>
    {group('plan.stocks', sorted.filter((h) => h.assetClass === 'STOCK'))}
    {group(holdings.length === all.length ? 'plan.funds' : 'plan.others', sorted.filter((h) => h.assetClass !== 'STOCK'))}
  </>;
}

function Saveback({ months, asOf }: { months: PlanMonth[]; asOf: string }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { choices, choose, today } = useApp();
  const [all, setAll] = useState(false);
  const max = dec(choices.saveback?.max ?? SAVEBACK.max);
  const minimum = dec(choices.saveback?.minimum ?? SAVEBACK.minimum);
  const now = months.at(-1);
  const total = sum(months.map((m) => m.saveback));
  const rows = [...months].reverse();
  const shown = all ? rows : rows.slice(0, 6);
  const reached = (m: PlanMonth) => m.total.gte(minimum);
  return (
    <section>
      <h2>{t('saveback.title')}</h2>
      {!now ? <p>{t('saveback.empty')}</p> : <>
        {asOf.slice(0, 7) < today.slice(0, 7) && <p className="note above">{t('saveback.old', { date: f.date(asOf) })}</p>}
        <dl className="facts">
          <div><dt>{t('saveback.received', { month: f.monthYear(now.month) })}<small>{t('saveback.max', { amount: amount(max) })}</small></dt><dd><Money of={now.saveback} /></dd></div>
          <div><dt>{t('saveback.total')}</dt><dd><Money of={total} /></dd></div>
          <div><dt>{t('saveback.plans', { month: f.monthYear(now.month) })}
            <small>{reached(now) ? t('saveback.reached', { amount: amount(minimum) }) : t('saveback.short', { amount: amount(minimum), missing: amount(minimum.minus(now.total)) })}</small></dt>
            <dd><Money of={now.total} /></dd></div>
        </dl>
        {now.missing.length > 0 && <p className="notice">{t('saveback.notRun', { names: now.missing.map((m) => m.name).join(', ') })}</p>}
        <h3>{t('saveback.months')}</h3>
        <ul className="rows">{shown.map((m) => (
          <li key={m.month}>
            <span className="name">{f.monthYear(m.month)}</span><span className="amount"><Money of={m.saveback} /></span>
            <span className="meta wide">{t('saveback.monthPlans', { amount: amount(m.total) })} <span className="tag">{t(reached(m) ? 'saveback.yes' : 'saveback.no')}</span>
              {m.missing.length > 0 && <span>{t('saveback.missing', { names: m.missing.map((x) => x.name).join(', ') })}</span>}</span>
          </li>
        ))}</ul>
        {rows.length > shown.length && <button type="button" className="text" onClick={() => setAll(true)}>{t('saveback.all')}</button>}
        <p className="note">{t('saveback.note')}</p>
      </>}
      <More title={t('saveback.conditions')}>
        <p className="note above">{t('saveback.conditionsNote')}</p>
        <NumberField label={t('saveback.maxField')} value={max.toFixed()} onSave={(v) => choose({ saveback: { ...choices.saveback, max: v ?? SAVEBACK.max } })} />
        <NumberField label={t('saveback.minimumField')} value={minimum.toFixed()} onSave={(v) => choose({ saveback: { ...choices.saveback, minimum: v ?? SAVEBACK.minimum } })} />
      </More>
    </section>
  );
}
