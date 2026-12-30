import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Maybe, Tx } from '../../engine/types.ts';
import { priceChart } from '../data/home.ts';
import type { ChartPoint } from '../data/home.ts';
import { holdingDetail } from '../data/holding.ts';
import type { HoldingDetail } from '../data/holding.ts';
import type { Line } from '../data/overview.ts';
import { readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { Chart } from '../look/chart.tsx';
import type { Mark } from '../look/chart.tsx';
import { Code, Go, Item, Periods, useLength } from '../look/page.tsx';
import type { PeriodState } from '../look/page.tsx';
import { Icon, Sheet, Top } from '../look/parts.tsx';
import { pageOf } from '../pages.ts';
import { Money, Percent, PriceSource, Quantity, useAmount, useFormats } from '../parts/shared.tsx';

type SheetName = 'gain' | 'transactions' | 'rebuys' | 'details';

/** One investment since it was bought: what it is worth, the gain, and its price next to the average price paid. */
export function Holding({ isin, state, onCalendar }: { isin: string; state: PeriodState; onCalendar: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { ledger, prices, today, tax, sample, settings } = useApp();
  const [at, setAt] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const data = useMemo(() => (ledger ? holdingDetail(ledger, prices, today, tax, isin) : null), [ledger, prices, today, tax, isin]);
  const points = useMemo(() => (data ? priceChart(data, state.period, today) : []), [data, state.period, today]);
  const marks = useMemo((): Mark[] => {
    const [first, last] = [points[0]?.day ?? '', points.at(-1)?.day ?? ''];
    return (data?.trades ?? []).filter((x) => x.date >= first && x.date <= last).map((x) => ({ day: x.date, price: x.price, kind: x.kind }));
  }, [data, points]);
  const h = data?.holding;
  const gross = settings.beforeCosts ?? false;
  const gain: Maybe = !h ? { ok: false, reason: 'other' } : gross ? h.gainBeforeCosts : h.gainAfterCosts;
  const main = h && !h.closed ? h.value : gain;
  const size = useLength(main);
  if (!data || !h) return <section className="hero"><Top back="#/" /><p className="nothing">{t('holding.notFound')}</p></section>;
  const pct = gross ? h.gainBeforeCostsPct : h.gainAfterCostsPct;
  const point = points.find((p) => p.day === at) ?? null;
  const last = points.findLast((p) => p.value !== null);
  const price: Maybe = point ? (point.value ? { ok: true, value: point.value } : { ok: false, reason: 'price-missing' }) : !h.closed ? h.price : last?.value ? { ok: true, value: last.value } : h.price;
  const traded = marks.filter((m) => m.day === point?.day);
  const since = t('home.since', { date: f.shortDate(h.firstPurchase) });
  // A price of a day that is not over always shows its time.
  const time = (day: string) => (day === h.priceDate && h.priceTime ? `, ${h.priceTime}` : '');
  const text = (p: ChartPoint) => `${f.date(p.day)}${time(p.day)}: ${p.value ? amount(p.value) : t('notAvailable')}`;
  const empty = !points.some((p) => p.value);
  return <>
    <section className="hero">
      <Top back="#/" />
      {data.attention.length > 0 && <a className="notes" href="#/questions"><span>{t('questions.banner', { count: data.attention.length })}</span><Icon name="right" size={16} /></a>}
      <div className="figures">
        <h1 className="who"><Code name={h.name} /><span>{h.name}</span></h1>
        <p className="big" style={size}>{h.closed ? <Money of={gain} sign tone /> : <Money of={h.value} />}</p>
        <button type="button" className="gainline" onClick={() => setSheet('gain')}>
          {!h.closed && main.ok && <Money of={gain} sign tone />}{main.ok && <Percent of={pct} tone />}<span className="when">{h.closed ? t('holding.closed') : gross ? t('home.beforeCosts', { since }) : since}<span className="sr">, {t('home.how')}</span><Icon name="info" size={18} /></span>
        </button>
        {!h.closed && !h.price.ok && !sample && <button type="button" className="go small" onClick={() => setSheet('details')}>{t('typed.title')}</button>}
      </div>
      <dl className="prices">
        <div><dt><i className="key" />{point ? `${f.shortDate(point.day)}${time(point.day)}${traded.map((m) => ` · ${t(`tx.${m.kind}`)}`).filter((x, i, all) => all.indexOf(x) === i).join('')}` : h.closed && last ? f.shortDate(last.day) : `${t('home.price')}${h.priceDate ? ` · ${f.dayMonth(h.priceDate)}${time(h.priceDate)}` : ''}`}</dt><dd><Money of={price} /></dd></div>
        {h.averagePrice.ok && <div><dt><i className="key dots" />{t('home.paidAverage')}</dt><dd><Money of={h.averagePrice} /></dd></div>}
      </dl>
      {empty ? <p className="nothing">{t('chart.none')}</p> : <Chart points={points} marks={marks} id={`${state.id}:${points.length}`} at={at} onAt={setAt} name={t('chart.priceTitle')} text={text} />}
      <Periods state={state} onCalendar={onCalendar} />
    </section>
    <section className="list more-of">
      <dl className="facts">
        {!h.closed && <div><dt>{t('holding.quantity')}</dt><dd><Quantity of={h.shares} /></dd></div>}
        <div><dt>{t('holding.first')}</dt><dd>{f.shortDate(h.firstPurchase)}</dd></div>
        {data.yearly.ok && <div><dt>{t('holding.yearly')}</dt><dd><Percent of={data.yearly} /></dd></div>}
      </dl>
      <ul className="links">
        <Go onClick={() => setSheet('transactions')} name={t('holding.transactions')} count={data.transactions.length} />
        {data.rebuys.length > 0 && <Go onClick={() => setSheet('rebuys')} name={t('rebuy.title')} count={data.rebuys.length} />}
        <Go onClick={() => setSheet('details')} name={t('home.details')} />
        {!h.closed && <Go href={pageOf('watch', h.isin)} name={t('watch.alertsFor')} />}
      </ul>
      <p className="foot">{h.exchange === 'typed' ? t('prices.typed') : <PriceSource exchanges={h.exchange ? [h.exchange] : []} sample={sample} />}</p>
    </section>
    {sheet === 'gain' && <Gain data={data} onClose={() => setSheet(null)} />}
    {sheet === 'transactions' && <Sheet title={t('holding.transactions')} onClose={() => setSheet(null)}><ul className="trades">{data.transactions.map((tx) => <Transaction key={tx.id} tx={tx} source={ledger?.sources.get(tx.id)} />)}</ul></Sheet>}
    {sheet === 'rebuys' && <Rebuys data={data} onClose={() => setSheet(null)} />}
    {sheet === 'details' && <Details data={data} onClose={() => setSheet(null)} />}
  </>;
}

/** From today's value to the gain after costs, step by step. */
function Gain({ data, onClose }: { data: HoldingDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const h = data.holding;
  const paid = (m: Maybe) => (m.ok ? t('holding.onPaid', { percent: f.percent(m.value) }) : undefined);
  const lines = (all: Line[]) => all.map((l) => <Item key={l.key} name={t(l.key)}><Money of={l.value} sign /></Item>);
  return <Sheet title={t('home.how')} onClose={onClose}>
    <ul className="sums">
      {lines(data.gain)}
      <Item strong name={t('holding.before')} note={paid(h.gainBeforeCostsPct)}><Money of={h.gainBeforeCosts} sign tone /></Item>
      {lines(data.costs)}
      <Item strong name={t('holding.after')} note={paid(h.gainAfterCostsPct)}><Money of={h.gainAfterCosts} sign tone /></Item>
    </ul>
    {!h.dividends.isZero() && <p>{t('holding.dividends', { amount: amount(data.dividends) })}</p>}
    {h.averagePrice.ok && <p>{t('home.level')}</p>}
  </Sheet>;
}

function Transaction({ tx, source }: { tx: Tx; source: string | undefined }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const trade = tx.kind === 'buy' || tx.kind === 'sell' ? tx : null;
  const costs = [!tx.fee.isZero() && t('tx.fee', { amount: amount(tx.fee.neg()) }), !tx.tax.isZero() && t('tx.tax', { amount: amount(tx.tax.neg()) })].filter(Boolean).join(', ');
  return (
    <li>
      <span>{t(`tx.${tx.kind}`)}{tx.kind === 'buy' && source && source !== 'manual' && <> · {t(`holding.source.${source}`)}</>}</span>
      <Money of={tx.amount} sign />
      <small>{f.shortDate(tx.date)}{trade && <> · <Quantity of={trade.shares} /> × <Money of={trade.price} /></>}</small>
      <small>{costs}</small>
    </li>
  );
}

function Rebuys({ data, onClose }: { data: HoldingDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  return <Sheet title={t('rebuy.title')} onClose={onClose}>
    <ul className="sums">
      <Item name={t('rebuy.realCost')} note={t('rebuy.realCostNote')}><Money of={data.holding.realCost} /></Item>
      <Item name={t('rebuy.taxCost')} note={t('rebuy.taxCostNote')}><Money of={data.holding.taxCost} /></Item>
    </ul>
    {data.rebuys.map((r) => <div key={r.rebuy.key}>
      <h3>{t('rebuy.dates', { sold: f.shortDate(r.sell.date), bought: f.shortDate(r.buy.date) })}</h3>
      <ul className="sums">
        <Item name={t('rebuy.shares')}><Quantity of={r.rebuy.shares} /></Item>
        <Item name={t('rebuy.taxable')}><Money of={r.taxableGain} sign /></Item>
        <Item name={t('rebuy.avoided')}><Money of={r.potentialTaxAvoided} /></Item>
        <Item name={t('rebuy.costs')}><Money of={r.costs.neg()} sign /></Item>
        <Item strong name={t('rebuy.net')}><Money of={r.netBenefit} sign tone /></Item>
      </ul>
    </div>)}
    <p>{t('rebuy.note')}</p>
  </Sheet>;
}

function Details({ data, onClose }: { data: HoldingDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { sample } = useApp();
  const h = data.holding;
  const exchange = h.exchange === 'typed' ? t('prices.typed') : sample ? t('sample') : h.exchange;
  return <Sheet title={t('home.details')} onClose={onClose}>
    <ul className="sums">
      {!h.closed && <Item name={t('holding.price')} note={h.priceDate ? t('holding.priceOn', { exchange, date: h.priceTime ? `${f.shortDate(h.priceDate)}, ${h.priceTime}` : f.shortDate(h.priceDate) }) : undefined}><Money of={h.price} /></Item>}
      <Item name={t('holding.isin')}><span>{h.isin}</span></Item>
    </ul>
    <h3>{t('holding.sources')}</h3>
    <ul className="sums">{data.sources.map((s) => <Item key={s.source} name={t(`holding.source.${s.source}`)}><Money of={s.amount} /></Item>)}</ul>
    {!h.closed && !sample && <TypePrice isin={h.isin} />}
  </Sheet>;
}

function TypePrice({ isin }: { isin: string }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { today, typed, typePrice, removePrice } = useApp();
  const [text, setText] = useState('');
  const [day, setDay] = useState(today);
  const [wrong, setWrong] = useState(false);
  const mine = typed.filter((p) => p.isin === isin).sort((a, b) => b.day.localeCompare(a.day));
  const save = () => {
    const price = readPrice(text);
    setWrong(!price || !day || day > today);
    if (price && day && day <= today) { typePrice({ isin, day, price }); setText(''); }
  };
  return <>
    <h3>{t('typed.title')}</h3>
    <p>{t('typed.text')}</p>
    <form className="dates" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label>{t('typed.price')}<input inputMode="decimal" autoComplete="off" value={text} aria-invalid={wrong} onChange={(e) => setText(e.target.value)} /></label>
      <label>{t('typed.day')}<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></label>
      {wrong && <p role="alert">{t('typed.wrong')}</p>}
      <button type="submit" className="go">{t('typed.save')}</button>
    </form>
    {mine.length > 0 && <>
      <h3>{t('typed.list')}</h3>
      <ul className="sums">{mine.map((p) => <li key={p.day}><span>{f.date(p.day)}: {f.typedPrice(p.price)}</span><button type="button" className="link" onClick={() => removePrice(isin, p.day)}>{t('typed.remove')}</button></li>)}</ul>
    </>}
  </>;
}
