import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { Tx } from '../../engine/types.ts';
import { holdingDetail } from '../data/holding.ts';
import type { HoldingDetail } from '../data/holding.ts';
import { line } from '../data/overview.ts';
import { readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { PriceChart } from '../parts/Chart.tsx';
import { Money, Percent, Quantity, Result, SumLine, useAmount, useFormats } from '../parts/shared.tsx';
import { pageOf } from '../pages.ts';
import { PriceSource } from './Overview.tsx';

export function HoldingScreen({ isin }: { isin: string }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { ledger, prices, today, sample, tax } = useApp();
  const [day, setDay] = useState<string | null>(null);
  const data = useMemo(() => (ledger ? holdingDetail(ledger, prices, today, tax, isin) : null), [ledger, prices, today, tax, isin]);
  if (!data) return <main><h1>{t('holding.notFound')}</h1></main>;
  const h = data.holding;
  const gain = h.gainAfterCosts;
  const mood = !gain.ok ? null : gain.value.isZero() ? 'even' : gain.value.gt(0) ? 'ahead' : 'behind';
  const sentence = !mood ? null : !h.closed || mood === 'even' ? mood : mood === 'ahead' ? 'closedAhead' : 'closedBehind';
  const exchange = h.exchange === 'typed' ? t('prices.typed') : sample ? t('sample') : h.exchange;

  return (
    <main>
      <h1 className="title">{h.name}</h1>
      <p className="lead">
        {h.closed ? t('holding.closed') : <Trans i18nKey="holding.worth" components={[<strong key="v"><Money of={h.value} /></strong>, <Quantity key="q" of={h.shares} />]} />}{' '}
        {sentence && gain.ok && <Trans i18nKey={`holding.${sentence}`} components={[
          <strong key="g" className={mood === 'behind' ? 'loss' : 'gain'}><Money of={gain.value.abs()} /></strong>]} />}
      </p>
      {!h.closed && <p className="links"><a href={pageOf('watch', h.isin)}>{t('watch.alertsFor')}</a></p>}
      {data.attention.length > 0 && <a className="notice ask" href="#/questions">{t('questions.banner', { count: data.attention.length })}</a>}

      <div className="sums">
        <section>
          <h2>{t('holding.gain')}</h2>
          <ul>{data.gain.map((l) => <SumLine key={l.key} line={l} sign />)}</ul>
          <Result label={t('holding.before')} value={h.gainBeforeCosts} sign />
          {h.gainBeforeCostsPct.ok && <p className="note">{t('holding.onPaid', { percent: f.percent(h.gainBeforeCostsPct.value) })}</p>}
          <ul>{data.costs.map((l) => <SumLine key={l.key} line={l} sign />)}</ul>
          <Result label={t('holding.after')} value={h.gainAfterCosts} sign />
          {h.gainAfterCostsPct.ok && <p className="note">{t('holding.onPaid', { percent: f.percent(h.gainAfterCostsPct.value) })}</p>}
          {!h.dividends.isZero() && <p className="note">{t('holding.dividends', { amount: amount(data.dividends) })}</p>}
        </section>
        <section>
          <h2>{t('holding.facts')}</h2>
          <dl className="facts">
            {!h.closed && <>
              <div><dt>{t('holding.quantity')}</dt><dd><Quantity of={h.shares} /></dd></div>
              <div><dt>{t('holding.average')}</dt><dd><Money of={h.averagePrice} /></dd></div>
              <div><dt>{t('holding.price')}{h.priceDate && <small>{t('holding.priceOn', { exchange, date: h.priceTime ? `${f.shortDate(h.priceDate)}, ${h.priceTime}` : f.shortDate(h.priceDate) })}</small>}</dt><dd><Money of={h.price} /></dd></div>
            </>}
            <div><dt>{t('holding.first')}</dt><dd>{f.date(h.firstPurchase)}</dd></div>
            {data.yearly.ok && <div><dt>{t('holding.yearly')}</dt><dd><Percent of={data.yearly} /></dd></div>}
            <div><dt>{t('holding.isin')}</dt><dd>{h.isin}</dd></div>
          </dl>
          <h2 className="next">{t('holding.sources')}</h2>
          <ul>{data.sources.map((s) => <SumLine key={s.source} line={line(`holding.source.${s.source}`, s.amount)} sign={false} />)}</ul>
        </section>
      </div>

      <section>
        <h2>{t('chart.priceTitle')}</h2>
        <PriceChart data={data} day={day} onDay={setDay} />
        <p className="note"><PriceSource exchanges={h.exchange ? [h.exchange] : []} sample={sample} /></p>
      </section>

      {data.rebuys.length > 0 && <Rebuys data={data} />}

      <section>
        <h2>{t('holding.transactions')}</h2>
        <ul className="rows">{data.transactions.map((tx) => <Transaction key={tx.id} tx={tx} source={ledger?.sources.get(tx.id)} />)}</ul>
      </section>
      {!h.closed && !sample && <TypePrice isin={isin} />}
      <footer className="foot"><p>{t('disclaimer')}</p></footer>
    </main>
  );
}

function Transaction({ tx, source }: { tx: Tx; source: string | undefined }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const trade = tx.kind === 'buy' || tx.kind === 'sell' ? tx : null;
  const costs = [!tx.fee.isZero() && t('tx.fee', { amount: amount(tx.fee.neg()) }), !tx.tax.isZero() && t('tx.tax', { amount: amount(tx.tax.neg()) })].filter(Boolean).join(', ');
  return (
    <li>
      <span className="name">{t(`tx.${tx.kind}`)} {tx.kind === 'buy' && source && source !== 'manual' && <span className="tag">{t(`holding.source.${source}`)}</span>}</span>
      <span className="amount"><Money of={tx.amount} sign /></span>
      <span className="meta">{f.shortDate(tx.date)}{trade && <span><Quantity of={trade.shares} /> × <Money of={trade.price} /></span>}</span>
      <span className="change soft">{costs}</span>
    </li>
  );
}

function Rebuys({ data }: { data: HoldingDetail }) {
  const { t } = useTranslation();
  const f = useFormats();
  return (
    <section>
      <h2>{t('rebuy.title')}</h2>
      <dl className="facts">
        <div><dt>{t('rebuy.realCost')}<small>{t('rebuy.realCostNote')}</small></dt><dd><Money of={data.holding.realCost} /></dd></div>
        <div><dt>{t('rebuy.taxCost')}<small>{t('rebuy.taxCostNote')}</small></dt><dd><Money of={data.holding.taxCost} /></dd></div>
      </dl>
      {data.rebuys.map((r) => (
        <div key={r.rebuy.key} className="rebuy">
          <h3>{t('rebuy.dates', { sold: f.shortDate(r.sell.date), bought: f.shortDate(r.buy.date) })}</h3>
          <dl className="facts">
            <div><dt>{t('rebuy.shares')}</dt><dd><Quantity of={r.rebuy.shares} /></dd></div>
            <div><dt>{t('rebuy.taxable')}</dt><dd><Money of={r.taxableGain} sign /></dd></div>
            <div><dt>{t('rebuy.avoided')}</dt><dd><Money of={r.potentialTaxAvoided} /></dd></div>
            <div><dt>{t('rebuy.costs')}</dt><dd><Money of={r.costs.neg()} sign /></dd></div>
            <div className="strong"><dt>{t('rebuy.net')}</dt><dd><Money of={r.netBenefit} sign /></dd></div>
          </dl>
        </div>
      ))}
      <p className="note">{t('rebuy.note')}</p>
    </section>
  );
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
  return (
    <section>
      <h2>{t('typed.title')}</h2>
      <p className="note above">{t('typed.text')}</p>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label>{t('typed.price')}<input inputMode="decimal" autoComplete="off" value={text} aria-invalid={wrong} onChange={(e) => setText(e.target.value)} /></label>
        <label>{t('typed.day')}<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></label>
        <button type="submit" className="button">{t('typed.save')}</button>
      </form>
      {wrong && <p className="error" role="alert">{t('typed.wrong')}</p>}
      {mine.length > 0 && <>
        <h3>{t('typed.list')}</h3>
        <ul>{mine.map((p) => (
          <li key={p.day} className="line"><span>{f.date(p.day)}: {f.typedPrice(p.price)}</span>
            <button type="button" className="text" onClick={() => removePrice(isin, p.day)}>{t('typed.remove')}</button></li>
        ))}</ul>
      </>}
    </section>
  );
}
