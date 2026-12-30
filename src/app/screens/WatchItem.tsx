import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newsLink } from '../../../alerts/src/message.ts';
import { highest } from '../../../alerts/src/rules.ts';
import type { Rule } from '../../../alerts/src/watchlist.ts';
import { dec } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { EXCHANGE } from '../../prices/files.ts';
import type { WatchRules } from '../data/db.ts';
import type { ChartPoint } from '../data/home.ts';
import { yes } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import { bigDrop, moveOf, nextAlert, recentChart } from '../data/watch.ts';
import type { Followed } from '../data/watch.ts';
import { Chart } from '../look/chart.tsx';
import { Code, Go, Item, useLength } from '../look/page.tsx';
import { Icon, Sheet, Top } from '../look/parts.tsx';
import { pageOf } from '../pages.ts';
import { useStateText } from '../parts/followed.ts';
import { NumberField } from '../parts/forms.tsx';
import { Missing, Money, Percent, PriceSource, useAmount, useFormats } from '../parts/shared.tsx';

/** A price of a day that is not over always shows its time. */
function useTime(x: Followed): string | null {
  const { prices, today } = useApp();
  const found = prices(x.isin, today);
  return found.ok && x.now && found.date === x.now.day && found.price.eq(x.now.price) ? found.time ?? null : null;
}

/** One security: its price, how far it is from the next message, why it is followed, and when a message comes. */
export function WatchItem({ x }: { x: Followed }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const say = useStateText();
  const app = useApp();
  const [at, setAt] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'prices' | 'note' | 'rules' | 'details' | null>(null);
  const { rules, watched, holding, now } = x;
  const closes = app.closesOf(x.isin);
  const time = useTime(x);
  const next = nextAlert(x);
  const points = recentChart(closes, now, next?.checked.trigger ?? null);
  const point = points.find((p) => p.day === at) ?? null;
  const price = point?.value ?? now?.price ?? null;
  const size = useLength(price ? yes(price) : { ok: false, reason: 'price-missing' });
  const top = closes && now ? highest(closes, now.day) : null;
  const move = moveOf(x, closes);
  const change = (c: WatchRules) => app.choose({ rules: { ...app.choices.rules, [x.isin]: { ...rules, ...c } } });
  const day = (d: string) => (d === now?.day && time ? t('watch.live', { date: `${f.shortDate(d)}, ${time}` }) : t('watch.closed', { date: f.shortDate(d) }));
  const text = (p: ChartPoint) => `${day(p.day)}: ${p.value ? amount(p.value) : t('notAvailable')}`;
  const noteTitle = t(watched ? 'watch.note' : 'watch.ownNote');
  const note = rules.note?.trim();
  const fell = x.states.some((s) => s.type === 'price' && !(s.rule.kind === 'target' && s.rule.direction === 'up'));
  const news = newsLink(x.name, x.isin);
  const close = () => setSheet(null);
  return <>
    <section className="hero">
      <Top back="#/watch" to={t('nav.watch')} />
      <div className="figures">
        <h1 className="who"><Code name={x.name} /><span>{x.name}</span></h1>
        <p className="big" style={size}>{price ? <Money of={price} /> : <Missing reason="price-missing" />}</p>
        {now && <button type="button" className="gainline" onClick={() => setSheet('prices')}>
          {move && <span className={point ? 'gone' : undefined}><Percent of={yes(move.share)} /> {t(move.from === 'added' ? 'watch.sinceAdded' : 'watch.fromHigh')}</span>}
          <span className="when">{day(point?.day ?? now.day)}<Icon name="info" size={18} /></span>
        </button>}
      </div>
      {top && <dl className="prices">
        <div><dt>{t('watch.high90')} · {f.dayMonth(top.day)}</dt><dd><Money of={top.price} /></dd></div>
        {next && <div><dt>{points[0]?.even && <i className="key dots" />}{t('watch.at')}</dt><dd><Money of={next.checked.trigger} /></dd></div>}
      </dl>}
      {points.length > 0 && <Chart points={points} id={x.isin} at={at} onAt={setAt} name={t('watch.chart')} text={text} />}
    </section>
    <section className="list more-of watching">
      {x.states.length > 0 && <div className="told-you">
        {x.states.map((s, i) => <h2 key={i}>{say(s)}</h2>)}
        {fell && <p>{t('watch.reason')}</p>}
        <a className="chip" href={news} target="_blank" rel="noreferrer">{t('watch.news')}<Icon name="out" size={16} /></a>
      </div>}
      <div className="holdings">
        <header><h2>{noteTitle}</h2><Pencil name={noteTitle} onClick={() => setSheet('note')} /></header>
        <p className={note ? 'words' : 'plain'}>{note || t(watched ? 'watch.noteHint' : 'watch.ownNoteHint')}</p>
      </div>
      <div className="holdings">
        <header><h2>{t('watch.gets')}</h2><Pencil name={t('watch.gets')} onClick={() => setSheet('rules')} /></header>
        {x.item.rules.length > 0 ? <ul className="sums">{x.item.rules.map((r) => <RuleRow key={r.kind} rule={r} x={x} />)}</ul> : <p className="plain">{t('watch.noRules')}</p>}
      </div>
      <ul className="links">
        {x.states.length === 0 && <Go name={t('watch.news')} href={news} out />}
        {holding && <Go name={t('watch.myInvestment')} href={pageOf('holding', x.isin)} />}
        {watched && <Go name={t('home.details')} onClick={() => setSheet('details')} />}
      </ul>
      <p className="foot"><PriceSource exchanges={[EXCHANGE]} sample={app.sample} /> {t('watch.differ')}</p>
    </section>
    {sheet === 'prices' ? <Prices x={x} time={time} onClose={close} />
      : sheet === 'note' ? <Sheet title={noteTitle} onClose={close}>
        <label className="sr" htmlFor="note">{noteTitle}</label>
        <textarea id="note" rows={6} maxLength={1000} placeholder={t(watched ? 'watch.noteHint' : 'watch.ownNoteHint')} value={rules.note ?? ''} onChange={(e) => change({ note: e.target.value })} />
      </Sheet>
      : sheet === 'rules' ? <Rules x={x} change={change} onClose={close} />
      : sheet === 'details' && <Details x={x} onClose={close} />}
  </>;
}

function Pencil({ name, onClick }: { name: string; onClick: () => void }) {
  const { t } = useTranslation();
  const label = t('watch.edit', { what: name });
  return <button type="button" className="icon pencil" aria-label={label} title={label} onClick={onClick}><Icon name="edit" size={20} /></button>;
}

/** A rule in words, with the price or the day of the message. */
function RuleRow({ rule, x }: { rule: Rule; x: Followed }) {
  const { t } = useTranslation();
  const f = useFormats();
  if (rule.kind === 'results' || rule.kind === 'reminder') {
    return <Item name={t(`watch.when.${rule.kind}`)} note={rule.kind === 'reminder' && rule.text ? rule.text : undefined}><span>{f.shortDate(rule.date)}</span></Item>;
  }
  const found = x.checks.find((c) => c.rule.kind === rule.kind);
  const percent = rule.kind === 'below' ? x.rules.below : rule.kind === 'target' ? null : rule.percent;
  const words = rule.kind === 'target' ? t(`watch.when.${rule.direction}`) : t(`watch.when.${rule.kind}`, { percent: percent ? f.share(dec(percent).div(100)) : '' });
  return <Item name={words}>{found ? <Money of={found.checked.trigger} /> : <Missing reason="price-missing" />}</Item>;
}

/** Every price of this page, with its day. */
function Prices({ x: { now, isin, watched, holding }, time, onClose }: { x: Followed; time: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { closesOf, sample } = useApp();
  const closes = closesOf(isin);
  if (!now || !closes) return null;
  const top = highest(closes, now.day);
  const dated = (day: string, price: Decimal) => `${f.shortDate(day)}${price.eq(now.price) ? '' : ` · ${t('watch.now', { percent: f.percent(now.price.div(price).minus(1)) })}`}`;
  return <Sheet title={t('options.prices')} onClose={onClose}>
    <ul className="sums">
      <Item name={t(time ? 'home.price' : 'watch.lastClose')} note={t('holding.priceOn', { exchange: sample ? t('sample') : EXCHANGE, date: `${f.shortDate(now.day)}${time ? `, ${time}` : ''}` })}><Money of={now.price} /></Item>
      <Item name={t('watch.high')} note={dated(top.day, top.price)}><Money of={top.price} /></Item>
      {watched && <Item name={t('watch.whenAdded')} note={watched.price ? dated(watched.added, dec(watched.price)) : f.shortDate(watched.added)}>{watched.price ? <Money of={dec(watched.price)} /> : <Missing reason="price-missing" />}</Item>}
      {holding && <Item name={t('holding.average')}><Money of={holding.averagePrice} /></Item>}
    </ul>
    <p>{t('watch.chartText')}</p>
  </Sheet>;
}

/** Every kind of message, each with its own field. */
function Rules({ x, change, onClose }: { x: Followed; change: (c: WatchRules) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const amount = useAmount();
  const { rules, watched, holding } = x;
  const trigger = (kind: string) => {
    const found = x.checks.find((c) => c.rule.kind === kind);
    return found ? <p>{t(found.rule.kind === 'target' && found.rule.direction === 'up' ? 'watch.messageUp' : 'watch.message', { price: amount(found.checked.trigger) })}</p> : null;
  };
  return <Sheet title={t('watch.tell')} onClose={onClose}>
    <div className="rules">
      {holding && <div>
        <label className="field"><span>{t('watch.rule.high')}</span><input type="checkbox" role="switch" checked={!rules.highOff} onChange={(e) => change({ highOff: !e.target.checked })} /></label>
        {!rules.highOff && <><NumberField label={t('watch.rule.highBy')} percent range={[1, 90]} value={rules.high} placeholder={bigDrop(holding.assetClass)} onSave={(v) => change({ high: v ?? undefined })} />{trigger('high')}</>}
      </div>}
      {holding && <div><NumberField label={t('watch.rule.below')} percent range={[1, 90]} value={rules.below} onSave={(v) => change({ below: v ?? undefined })} />{trigger('below')}</div>}
      {watched?.price && <div><NumberField label={t('watch.rule.drop')} percent range={[1, 90]} value={rules.drop} onSave={(v) => change({ drop: v ?? undefined })} />{trigger('since-added')}</div>}
      <div>
        <label className="field"><span>{t('watch.rule.target')}</span><select value={rules.targetUp ? 'up' : 'down'} onChange={(e) => change({ targetUp: e.target.value === 'up' })}><option value="down">{t('watch.rule.falls')}</option><option value="up">{t('watch.rule.rises')}</option></select></label>
        <NumberField label={t('watch.rule.price')} value={rules.target} onSave={(v) => change({ target: v ?? undefined })} />
      </div>
      {/* A fund has no results. */}
      {(holding?.assetClass !== 'FUND' || rules.results) && <div>
        <DateField label={t('watch.rule.results')} value={rules.results} onSave={(v) => change({ results: v })} />
        <p>{t('watch.rule.resultsNote')}</p>
      </div>}
      <div>
        <DateField label={t('watch.rule.reminder')} value={rules.remind} onSave={(v) => change({ remind: v })} />
        {rules.remind && <label className="field wide">{t('watch.rule.reminderText')}<input type="text" maxLength={300} value={rules.remindText ?? ''} onChange={(e) => change({ remindText: e.target.value })} /></label>}
      </div>
    </div>
    <p>{t('watch.again')} {t('watch.split')}</p>
  </Sheet>;
}

function DateField({ label, value, onSave }: { label: string; value: string | undefined; onSave: (day: string | undefined) => void }) {
  return <label className="field"><span>{label}</span><input type="date" value={value ?? ''} max="2099-12-31" onChange={(e) => onSave(e.target.value || undefined)} /></label>;
}

/** Only for something that is followed: its name, and a way to stop. */
function Details({ x: { isin, watched, holding }, onClose }: { x: Followed; onClose: () => void }) {
  const { t } = useTranslation();
  const { choices, choose } = useApp();
  if (!watched) return null;
  const remove = () => {
    // Rules of something owned stay, except the one that needs the day it was added.
    const { [isin]: mine, ...others } = choices.rules ?? {};
    const { drop: _, ...kept } = mine ?? {};
    choose({ watch: (choices.watch ?? []).filter((w) => w.isin !== isin), rules: holding ? { ...others, [isin]: kept } : others });
    location.hash = '#/watch';
  };
  return <Sheet title={t('home.details')} onClose={onClose}>
    <ul className="sums"><Item name={t('holding.isin')}><span>{isin}</span></Item></ul>
    <label className="field wide">{t('watch.name')}<input type="text" maxLength={120} value={watched.name} onChange={(e) => choose({ watch: (choices.watch ?? []).map((w) => (w.isin === isin ? { ...w, name: e.target.value } : w)) })} /></label>
    <button type="button" className="chip stop" onClick={remove}>{t('watch.remove')}</button>
  </Sheet>;
}
