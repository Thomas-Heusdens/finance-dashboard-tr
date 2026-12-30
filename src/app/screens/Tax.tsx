import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { Maybe } from '../../engine/types.ts';
import { ZERO, dec } from '../../money.ts';
import { FIRST_YEAR, SOURCES } from '../../tax/be/config.ts';
import type { Belgium } from '../../tax/be/index.ts';
import { less, yes } from '../data/overview.ts';
import { readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { taxPage } from '../data/tax.ts';
import type { TaxPage } from '../data/tax.ts';
import { Item, PlanViews, Total, useLength } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top } from '../look/parts.tsx';
import { Arch } from '../look/shapes.tsx';
import type { Piece } from '../look/shapes.tsx';
import { Money, useAmount, useFormats } from '../parts/shared.tsx';

const minus = (m: Maybe): Maybe => less(yes(ZERO), m);

/** How much gain can still be realised without tax, and what the tax of a year comes to. */
export function TaxScreen({ year }: { year: string }) {
  const { t } = useTranslation();
  const { tax, choose } = useApp();
  if (tax) return <TaxYearPage tax={tax} wanted={Number(year)} />;
  return <div className="n page">
    <Nav at="plan" />
    <main><section className="hero"><Top /><PlanViews at="tax" />
      <div className="empty"><h1 className="saying">{t('tax.page.off')}</h1><button type="button" className="go" onClick={() => choose({ taxOff: false })}>{t('tax.page.on')}</button></div>
    </section></main>
  </div>;
}

function TaxYearPage({ tax, wanted }: { tax: Belgium; wanted: number }) {
  const { t } = useTranslation();
  const { ledger, prices, today, choices } = useApp();
  const [sheet, setSheet] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const current = Number(today.slice(0, 4));
  const page = useMemo(() => {
    if (!ledger) return null;
    const make = (year: number) => taxPage(ledger, prices, today, tax, choices, year);
    const now = make(current);
    return wanted !== current && now.years.includes(wanted) ? make(wanted) : now;
  }, [ledger, prices, today, tax, choices, current, wanted]);
  const amount = useAmount();
  const size = useLength(page?.data.room ?? yes(ZERO));
  if (!page) return null;
  const { data, year, years, advice, rebuys, refund, status } = page;
  const { room, usedCarried, usedYearly, taxable } = data;
  const now = year === current;
  const used: Maybe = usedCarried.ok && usedYearly.ok ? yes(usedCarried.value.plus(usedYearly.value)) : usedYearly;
  const over = taxable.ok && taxable.value.gt(0);
  const first = { key: 'used', name: t('tax.page.usedYearly'), value: used };
  const second = over ? { key: 'above', name: t('tax.view.above'), value: taxable } : { key: 'left', name: t('tax.view.rest'), value: room };
  // What is left is the number at the top. Below the bar stands what it is a part of.
  const whole: Maybe = data.exemption.ok && data.carriedIn.ok ? yes(data.exemption.value.plus(data.carriedIn.value)) : data.exemption;
  const pieces = [first, second].flatMap((p, i): Piece[] => (p.value.ok && p.value.value.gt(0) ? [{ key: p.key, size: p.value.value.toNumber(), tone: i === 0 ? 1 : over ? 3 : 6, text: `${p.name}: ${amount(p.value.value)}` }] : []));
  const close = () => setSheet(null);
  const best = advice?.rows[0];
  return (
    <div className="n page">
      <Nav at="plan" />
      <main>
        <section className="hero">
          <Top />
          <PlanViews at="tax" />
          {page.unexplained && <a className="notes" href="#/questions">{t('tax.page.unexplained')}<Icon name="right" size={16} /></a>}
          {room.ok ? <>
            <Arch pieces={pieces} at={at} onAt={setAt} name={t('tax.view.bar', { year })}>
              <h1 className="big" style={size}><Money of={room} /></h1>
              <button type="button" className="gainline" onClick={() => setSheet('exemption')}><span className="when">{t(now ? 'tax.view.left' : 'tax.view.unused', { year })}<span className="sr">, {t('home.how')}</span><Icon name="info" size={18} /></span></button>
            </Arch>
              <dl className="prices feet">{[first, over ? second : { key: 'all', name: t('tax.view.all'), value: whole }].map((p) => <div key={p.key}><dt>{p.name}</dt><dd><Money of={p.value} /></dd></div>)}</dl>
          </> : <div className="empty">
            <h1 className="saying">{t(year < FIRST_YEAR ? 'tax.say.before' : !data.net.ok ? 'tax.say.unknown' : 'tax.view.noRules', { year })}</h1>
          </div>}
          {years.length > 1 && <div className="chips"><button type="button" className="chip" aria-label={`${t('tax.page.year')}: ${year}`} onClick={() => setSheet('year')}>{year}<Icon name="down" size={18} /></button></div>}
        </section>
        <section className="list">
          {year >= FIRST_YEAR && <div className="holdings">
            <header><h2>{t('tax.view.sales', { year })}</h2></header>
            {data.sales.length === 0 ? <p className="plain">{t(now ? 'tax.say.none' : 'tax.say.nonePast', { year })}</p> : <ul className="sums">
              <Item name={t('tax.page.gains')}><Money of={data.gains} sign /></Item>
              <Item name={t('tax.page.losses')}><Money of={data.losses} sign /></Item>
              <Total name={t('tax.page.net')} of={data.net} sign tone />
              <Item name={t('tax.page.due')}><Money of={data.due} /></Item>
              <Item name={t('tax.page.withheld')}><Money of={yes(data.withheld.neg())} sign /></Item>
              {data.toPay.ok && data.toPay.value.gt(0) ? <Item strong name={t('tax.page.toPay')} note={t('tax.page.payNote')}><Money of={data.toPay} /></Item>
                : <Item strong name={t('tax.page.claimBack')} note={data.claimBack.ok && data.claimBack.value.gt(0) ? t('tax.page.claimNote') : undefined}><Money of={data.claimBack} /></Item>}
            </ul>}
          </div>}
          <ul className="links">
            {(advice || rebuys) && <li><a href={`#/tax/${year}/rebuy`}><span>{t(advice ? 'tax.view.rebuy' : 'rebuy.title')}</span>{best?.verdict && <span className="count">{t(`advice.short.${best.verdict}`)}</span>}<Icon name="right" size={18} /></a></li>}
            <li><a href={`#/summary/${year}`}><span>{t('summary.short')}</span><Icon name="right" size={18} /></a></li>
            {year >= FIRST_YEAR && <li><button type="button" onClick={() => setSheet('status')}><span>{t('tax.view.handled')}</span><span className="count">{t(`tax.view.${status}`)}</span><Icon name="right" size={18} /></button></li>}
            {(data.withheld.gt(0) || refund) && <li><button type="button" onClick={() => setSheet('refund')}><span>{t('tax.refund.title')}</span>{refund && <span className="count">{amount(refund.amount)}</span>}<Icon name="right" size={18} /></button></li>}
            <li><button type="button" onClick={() => setSheet('words')}><span>{t('tax.page.words')}</span><Icon name="right" size={18} /></button></li>
          </ul>
          <p className="foot">{t('rebuy.note')} {t('tax.page.account')}<br />{t('disclaimer')}</p>
        </section>
      </main>
      {sheet === 'exemption' ? <Exemption page={page} onClose={close} />
        : sheet === 'status' ? <Status page={page} onClose={close} />
        : sheet === 'refund' ? <Refund page={page} onClose={close} />
        : sheet === 'year' ? <Sheet title={t('tax.page.year')} onClose={close}><ul className="options">{years.map((y) => <li key={y}><button type="button" aria-pressed={y === year} onClick={() => { location.replace(`#/tax/${y}`); close(); }}><span>{y}</span>{y === year && <Icon name="check" size={20} />}</button></li>)}</ul></Sheet>
        : sheet === 'words' && <Sheet title={t('tax.page.words')} onClose={close}><Words of={['fifo', 'tob', 'exemption', 'carry', 'optIn', 'old']} /></Sheet>}
    </div>
  );
}

const Words = ({ of }: { of: string[] }) => {
  const { t } = useTranslation();
  return <>{of.map((w) => <div key={w}><h3>{t(`tax.word.${w}.name`)}</h3><p>{t(`tax.word.${w}.text`)}</p></div>)}</>;
};

function Statement({ page }: { page: TaxPage }) {
  const { t } = useTranslation();
  const { net, due, sales } = page.data;
  const { year } = page;
  if (sales.length === 0) return <>{t(page.year === page.current ? 'tax.say.none' : 'tax.say.nonePast', { year })}</>;
  if (!net.ok || !due.ok) return null;
  const say = net.value.lt(0) ? 'loss' : due.value.gt(0) ? 'due' : 'free';
  return <Trans i18nKey={`tax.say.${say}`} values={{ year }} components={[<Money key="n" of={net.value.abs()} />, <Money key="d" of={due} />]} />;
}

/** How the number at the top is calculated. */
function Exemption({ page, onClose }: { page: TaxPage; onClose: () => void }) {
  const { t } = useTranslation();
  const show = useAmount();
  const d = page.data;
  const now = page.year === page.current;
  const carried = d.carriedIn.ok && d.carriedIn.value.gt(0);
  return <Sheet title={t('tax.view.bar', { year: page.year })} onClose={onClose}>
    <p className="lead"><Statement page={page} /></p>
    <ul className="sums">
      {carried && <Item name={t('tax.page.carriedIn')}><Money of={d.carriedIn} /></Item>}
      {carried && d.usedCarried.ok && d.usedCarried.value.gt(0) && <Item name={t('tax.page.usedCarried')}><Money of={minus(d.usedCarried)} sign /></Item>}
      <Item name={t('tax.page.yearly')}><Money of={d.exemption} /></Item>
      <Item name={t('tax.page.usedYearly')}><Money of={minus(d.usedYearly)} sign /></Item>
      {d.net.ok && d.net.value.lt(0) && <Item name={t('tax.page.lossRoom')}><Money of={minus(d.net)} sign /></Item>}
      <Total name={t(now ? 'tax.page.room' : 'tax.page.unused')} of={d.room} />
    </ul>
    {d.carriedOut.ok && <p>{t(now ? 'tax.page.carryNow' : 'tax.page.carryThen', { amount: show(d.carriedOut.value), next: page.year + 1 })}</p>}
    <Words of={['exemption', 'carry']} />
    <p>{t('tax.page.account')}</p>
  </Sheet>;
}

/** Opt-in or opt-out, and where the rules come from. */
function Status({ page, onClose }: { page: TaxPage; onClose: () => void }) {
  const { t } = useTranslation();
  const { choices, choose } = useApp();
  return <Sheet title={t('tax.status.title', { year: page.year })} onClose={onClose}>
    <ul className="options">{(['in', 'out'] as const).map((s) => <li key={s}><button type="button" aria-pressed={page.status === s} onClick={() => choose({ taxStatus: { ...choices.taxStatus, [page.year]: s } })}><span>{t(`tax.status.${s}`)}</span>{page.status === s && <Icon name="check" size={20} />}</button></li>)}</ul>
    <p>{t(`tax.status.${page.status}Note`)} {t('tax.status.only')}</p>
    {page.late && <p className="tell">{t('tax.status.deadline', { next: page.year + 1 })}</p>}
    <h3>{t('tax.page.sources')}</h3>
    <ul className="options">{Object.entries(SOURCES).map(([key, url]) => <li key={key}><a href={url} target="_blank" rel="noreferrer"><span>{t(`tax.source.${key}`)}</span><Icon name="right" size={18} /></a></li>)}</ul>
    <p>{t('tax.page.checked')}</p>
  </Sheet>;
}

/** The refund goes to the user's own bank, so the file never shows it. */
function Refund({ page, onClose }: { page: TaxPage; onClose: () => void }) {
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
  const open = (children: ReactNode) => <Sheet title={t('tax.refund.title')} onClose={onClose}>{children}</Sheet>;
  if (refund) return open(<>
    <ul className="sums"><Item name={f.date(refund.date)} note={t('insights.refundYear', { year })}><Money of={refund.amount} /></Item></ul>
    <p>{t('tax.refund.done', { amount: show(refund.amount), date: f.date(refund.date) })}</p>
    <button type="button" className="link" onClick={() => answer((old) => ({ ...old, refunds: Object.fromEntries(Object.entries(old.refunds ?? {}).filter(([y]) => y !== String(year))) }))}>{t('typed.remove')}</button>
  </>);
  return open(<>
    <p className="lead">{t('tax.refund.text')}</p>
    <form className="dates" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label>{t('tax.refund.amount')}<input inputMode="decimal" autoComplete="off" value={text} aria-invalid={error !== null} onChange={(e) => setText(e.target.value)} /></label>
      <label>{t('tax.refund.day')}<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></label>
      {error && <p role="alert">{t(error, { amount: show(page.data.withheld), year })}</p>}
      <button type="submit" className="go">{t('tax.refund.save')}</button>
    </form>
  </>);
}
