import { useId, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { Maybe } from '../../engine/types.ts';
import { dec } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import type { Advice } from '../../tax/be/advisor.ts';
import { FIRST_YEAR, SOURCES } from '../../tax/be/config.ts';
import type { TobKind } from '../../tax/be/config.ts';
import type { Belgium } from '../../tax/be/index.ts';
import { incomeOf } from '../../tax/be/year.ts';
import { less, line, present, yes } from '../data/overview.ts';
import type { Line } from '../data/overview.ts';
import { readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { ORDER_FEE, taxPage } from '../data/tax.ts';
import type { TaxPage } from '../data/tax.ts';
import { More, NumberField } from '../parts/forms.tsx';
import { Chevron, Missing, Money, Quantity, Result, SumLine, useAmount, useFormats } from '../parts/shared.tsx';
import { pageOf } from '../pages.ts';

const minus = (m: Maybe): Maybe => less(yes(dec(0)), m);

export function TaxScreen() {
  const { t } = useTranslation();
  const { tax, choose } = useApp();
  return tax ? <TaxYearPage tax={tax} /> : (
    <main>
      <h1 className="title">{t('tax.page.title')}</h1>
      <p className="lead">{t('tax.page.off')}</p>
      <div className="buttons"><button type="button" className="button" onClick={() => choose({ taxOff: false })}>{t('tax.page.on')}</button></div>
    </main>
  );
}

function TaxYearPage({ tax }: { tax: Belgium }) {
  const { t } = useTranslation();
  const { ledger, prices, today, choices } = useApp();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [wanted, setWanted] = useState<string | null>(null);
  const page = useMemo(() => (ledger ? taxPage(ledger, prices, today, tax, choices, year, wanted ? dec(wanted) : null) : null), [ledger, prices, today, tax, choices, year, wanted]);
  if (!page) return null;
  const { data } = page;
  const taxed = year >= FIRST_YEAR;
  return (
    <main>
      <h1><Statement page={page} /></h1>
      <div className="period">
        <label>{t('tax.page.year')}
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>{page.years.map((y) => <option key={y}>{y}</option>)}</select>
        </label>
        <p className="note">{t('tax.page.account')}</p>
      </div>
      {page.unexplained && <a className="notice ask" href="#/questions">{t('tax.page.unexplained')}</a>}
      {taxed && <div className="sums">
        <section>
          <h2>{t('tax.page.realised', { year })}</h2>
          <ul>
            <SumLine line={{ key: 'tax.page.gains', value: data.gains }} sign />
            <SumLine line={{ key: 'tax.page.losses', value: data.losses }} sign />
          </ul>
          <Result label={t('tax.page.net')} value={data.net} sign />
          <Exemption page={page} />
        </section>
        <section>
          <h2>{t('tax.page.tax')}</h2>
          <ul>
            <SumLine line={{ key: 'tax.page.due', value: data.due }} sign={false} />
            <SumLine line={line('tax.page.withheld', data.withheld.neg())} sign />
          </ul>
          {data.toPay.ok && data.toPay.value.gt(0) ? <Result label={t('tax.page.toPay')} value={data.toPay} /> : <Result label={t('tax.page.claimBack')} value={data.claimBack} />}
          {data.claimBack.ok && data.claimBack.value.gt(0) && <p className="note">{t('tax.page.claimNote')}</p>}
          {data.toPay.ok && data.toPay.value.gt(0) && <p className="note">{t('tax.page.payNote')}</p>}
          {(data.withheld.gt(0) || page.refund) && <RefundForm key={year} page={page} />}
          <Status page={page} />
        </section>
      </div>}
      {page.rebuys && <section>
        <h2>{t('tax.page.rebuys', { year })}</h2>
        <dl className="facts">
          <div><dt>{t('rebuy.avoided')}</dt><dd><Money of={page.rebuys.avoided} /></dd></div>
          <div><dt>{t('tax.page.rebuyCosts')}</dt><dd><Money of={page.rebuys.costs.neg()} sign /></dd></div>
          <div className="strong"><dt>{t('rebuy.net')}</dt><dd><Money of={page.rebuys.net} sign /></dd></div>
        </dl>
      </section>}
      {page.advice && <Advisor page={page} wanted={wanted} onWanted={setWanted} />}
      <section>
        <h2>{t('summary.title', { year })}</h2>
        <p>{t('summary.about', { sales: data.sales.length, dividends: data.dividends.length, interest: data.interest.length })}</p>
        <IncomeLines page={page} />
        <div className="buttons"><a className="button" href={`#/summary/${year}`}>{t('summary.open')}</a></div>
      </section>
      <section>
        <More title={t('tax.page.words')}>
          <dl className="words">{(['fifo', 'tob', 'exemption', 'carry', 'optIn', 'old'] as const).map((w) => <div key={w}><dt>{t(`tax.word.${w}.name`)}</dt><dd>{t(`tax.word.${w}.text`)}</dd></div>)}</dl>
        </More>
        <More title={t('tax.page.sources')}>
          <ul className="links">
            {Object.entries(SOURCES).map(([key, url]) => <li key={key}><a href={url} target="_blank" rel="noreferrer">{t(`tax.source.${key}`)}</a></li>)}
          </ul>
          <p className="note">{t('tax.page.checked')}</p>
        </More>
      </section>
      <footer className="foot"><p>{t('rebuy.note')}</p><p>{t('disclaimer')}</p></footer>
    </main>
  );
}

function Statement({ page }: { page: TaxPage }) {
  const { t } = useTranslation();
  const { net, due, sales } = page.data;
  const { year } = page;
  if (year < FIRST_YEAR) return <>{t('tax.say.before', { year })}</>;
  if (sales.length === 0) return <>{t(page.year === page.current ? 'tax.say.none' : 'tax.say.nonePast', { year })}</>;
  if (!net.ok) return <>{t('tax.say.unknown', { year })}</>;
  const loss = net.value.lt(0);
  const say = loss ? 'loss' : !due.ok ? 'noRules' : due.value.gt(0) ? 'due' : 'free';
  return <Trans i18nKey={`tax.say.${say}`} values={{ year }} components={[
    <strong key="n" className={loss ? 'loss' : 'gain'}><Money of={net.value.abs()} /></strong>, <strong key="d"><Money of={due} /></strong>]} />;
}

function Exemption({ page }: { page: TaxPage }) {
  const { t } = useTranslation();
  const d = page.data;
  const carried = d.carriedIn.ok && d.carriedIn.value.gt(0);
  const lines: Line[] = [
    ...(carried ? [{ key: 'tax.page.carriedIn', value: d.carriedIn }, ...present([{ key: 'tax.page.usedCarried', value: minus(d.usedCarried) }])] : []),
    { key: 'tax.page.yearly', value: d.exemption }, { key: 'tax.page.usedYearly', value: minus(d.usedYearly) },
  ];
  const lossRoom = d.net.ok && d.net.value.lt(0);
  return <>
    <h2 className="next">{t('tax.page.exemption')}</h2>
    <ul>
      {lines.map((l) => <SumLine key={l.key} line={l} sign={l.key.includes('used')} />)}
      {lossRoom && d.exemption.ok && <SumLine line={{ key: 'tax.page.lossRoom', value: minus(d.net) }} sign />}
    </ul>
    <Result label={t(page.year === page.current ? 'tax.page.room' : 'tax.page.unused')} value={d.room} />
    {d.carriedOut.ok && <p className="note"><CarryNote page={page} amount={d.carriedOut.value} /></p>}
  </>;
}
function CarryNote({ page, amount }: { page: TaxPage; amount: Decimal }) {
  const { t } = useTranslation();
  const show = useAmount();
  return <>{t(page.year === page.current ? 'tax.page.carryNow' : 'tax.page.carryThen', { amount: show(amount), next: page.year + 1 })}</>;
}

function Status({ page }: { page: TaxPage }) {
  const { t } = useTranslation();
  const { choices, choose } = useApp();
  const next = page.year + 1;
  return <>
    <h2 className="next">{t('tax.status.title', { year: page.year })}</h2>
    <label className="choice"><span className="sr">{t('tax.status.title', { year: page.year })}</span>
      <select value={page.status} onChange={(e) => choose({ taxStatus: { ...choices.taxStatus, [page.year]: e.target.value as 'in' } })}>
        <option value="in">{t('tax.status.in')}</option><option value="out">{t('tax.status.out')}</option>
      </select>
    </label>
    <p className="note">{t(`tax.status.${page.status}Note`)} {t('tax.status.only')}</p>
    {page.late && <p className="notice">{t('tax.status.deadline', { next })}</p>}
  </>;
}

/** The refund goes to the user's own bank, so the file never shows it. */
function RefundForm({ page }: { page: TaxPage }) {
  const { t } = useTranslation();
  const f = useFormats();
  const show = useAmount();
  const { today, answer } = useApp();
  const [text, setText] = useState('');
  const [day, setDay] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const { refund, year } = page;
  const save = () => {
    const amount = readPrice(text);
    if (!amount || !day || day > today) { setError('tax.refund.wrong'); return; }
    if (dec(amount).gt(page.data.withheld)) { setError('tax.refund.tooMuch'); return; }
    answer((old) => ({ ...old, refunds: { ...old.refunds, [year]: { amount, date: day } } }));
    setText(''); setError(null);
  };
  if (refund) {
    return <p className="line"><span>{t('tax.refund.done', { amount: show(refund.amount), date: f.date(refund.date) })}</span>
      <button type="button" className="text" onClick={() => answer((old) => ({ ...old, refunds: Object.fromEntries(Object.entries(old.refunds ?? {}).filter(([y]) => y !== String(year))) }))}>{t('typed.remove')}</button></p>;
  }
  return (
    <More title={t('tax.refund.title')}>
      <p className="note above">{t('tax.refund.text')}</p>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label>{t('tax.refund.amount')}<input inputMode="decimal" autoComplete="off" value={text} aria-invalid={error !== null} onChange={(e) => setText(e.target.value)} /></label>
        <label>{t('tax.refund.day')}<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></label>
        <button type="submit" className="button">{t('tax.refund.save')}</button>
      </form>
      {error && <p className="error" role="alert">{t(error, { amount: show(page.data.withheld), year })}</p>}
    </More>
  );
}

function IncomeLines({ page }: { page: TaxPage }) {
  const { t } = useTranslation();
  const rows = [['dividends', page.data.dividends], ['interest', page.data.interest]] as const;
  return <dl className="facts">{rows.map(([key, list]) => {
    const { gross, tax, net } = incomeOf([...list]);
    return list.length > 0 && <div key={key}><dt>{t(key)}<small><Trans i18nKey="summary.grossTax" components={[<Money key="g" of={gross} />, <Money key="t" of={tax} />]} /></small></dt><dd><Money of={net} /></dd></div>;
  })}</dl>;
}

function Advisor({ page, wanted, onWanted }: { page: TaxPage; wanted: string | null; onWanted: (v: string | null) => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const show = useAmount();
  const { choices, choose } = useApp();
  const { advice } = page;
  if (!advice) return null;
  const { room, openGain, fits } = advice;
  const useful = advice.rows.some((r) => r.verdict === 'useful');
  const exemption = page.data.exemption;
  return (
    <section id="advisor">
      <h2>{t('advice.title')}</h2>
      <p>{t('advice.intro')}</p>
      {!room.ok ? <p className="notice">{t(room.reason === 'rules-missing' ? 'advice.noRules' : 'advice.unknown', { year: page.year })}</p> : <>
        {fits && openGain.ok && exemption.ok && <p className="notice">{t('advice.fits', { gain: show(openGain.value, true), exemption: show(exemption.value) })}</p>}
        {!openGain.ok && <p className="notice">{t('advice.partly')}</p>}
        {page.late && useful && <p className="notice"><strong>{t('advice.late', { year: page.year })}</strong></p>}
        <div className="inline">
          <NumberField label={t('advice.gain')} value={wanted ?? undefined} placeholder={f.field(room.value.toFixed(2))} onSave={onWanted} />
          <NumberField label={t('advice.spread')} percent value={choices.spread} placeholder="0" onSave={(v) => choose({ spread: v ?? undefined })} />
          <NumberField label={t('advice.fee')} value={choices.fee ?? ORDER_FEE} onSave={(v) => choose({ fee: v ?? undefined })} />
        </div>
        <p className="note">{t('advice.fieldsNote', { room: show(room.value) })} {!choices.spread && t('advice.noSpread')}</p>
      </>}
      {advice.rows.length > 0 && <ul className="advice">{advice.rows.map((r) => <AdviceRow key={r.isin} row={r} page={page} />)}</ul>}
      <p className="note">{t('advice.alone')}</p>
      <p className="note">{t('advice.legal')} <a href={SOURCES.circular} target="_blank" rel="noreferrer">{t('advice.legalLink')}</a></p>
    </section>
  );
}

function AdviceRow({ row, page }: { row: Advice; page: TaxPage }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { choices, choose } = useApp();
  const [open, setOpen] = useState(false);
  const id = useId();
  const p = row.plan;
  const lines: Line[] = p ? [
    line('rebuy.avoided', p.avoided), line('advice.tob', p.tobCost.neg()), ...present([line('advice.french', p.frenchTax.neg())]),
    ...present([line('advice.fees', p.fees.neg()), line('advice.spreadCost', p.spread.neg()), line('advice.carry', p.carryOverLost.neg())]),
  ] : [];
  return (
    <li>
      <button type="button" className="line" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="label"><span><span className="name">{row.name}</span><small>{row.verdict ? t(`advice.verdict.${row.verdict}`) : <Missing reason={row.reason ?? 'other'} />}</small></span><Chevron /></span>
        {p && <Money of={p.net} sign tone />}
      </button>
      <div id={id} className="parts" hidden={!open}>
        {p && <>
          <p><Trans i18nKey="advice.sell" components={[<Quantity key="s" of={p.shares} />, <Money key="a" of={p.amount} />, <Money key="g" of={p.gain} />]} /></p>
          <ul>{lines.map((l) => <li key={l.key}><span>{t(l.key)}</span><Money of={l.value} sign /></li>)}
            <li className="strong"><span>{t('rebuy.net')}</span><Money of={p.net} sign /></li></ul>
          <p>{t('advice.breakEven', { share: f.share(p.gainShare), needed: f.share(p.needed) })}</p>
          {p.heldBack.gt(0) && <p><Trans i18nKey="advice.heldBack" components={[<Money key="h" of={p.heldBack} />]} /></p>}
        </>}
        {!p && row.openGain.ok && <p><Trans i18nKey="advice.openGain" components={[<Money key="o" of={row.openGain} sign />]} /></p>}
        <label className="field">{t('advice.rate')}
          <select value={row.tob ?? ''} onChange={(e) => choose({ tob: { ...choices.tob, [row.isin]: e.target.value as TobKind } })}>
            {!row.tob && <option value="">{t('advice.rateUnknown')}</option>}
            {([['low', '0.0012'], ['stock', '0.0035'], ['high', '0.0132']] as const).map(([k, r]) => <option key={k} value={k}>{f.rate(dec(r))}</option>)}
          </select>
        </label>
        <p><a href={pageOf('holding', row.isin)}>{t('advice.see', { name: row.name, year: page.year })}</a></p>
      </div>
    </li>
  );
}
