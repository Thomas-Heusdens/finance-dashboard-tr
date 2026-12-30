import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { planMonths } from '../../engine/plan.ts';
import type { PlanMonth } from '../../engine/plan.ts';
import type { Maybe } from '../../engine/types.ts';
import { ZERO, dec, sum } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { incomeOf } from '../../tax/be/year.ts';
import { PARTS, insights, shares, sides } from '../data/insights.ts';
import type { Insights, Part } from '../data/insights.ts';
import { overview, yes } from '../data/overview.ts';
import type { HoldingRow, Line, Overview } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import { About, Calendar, Code, Foot, HowPercent, Item, Periods, Total, useLength, usePeriod, usePeriodLabel } from '../look/page.tsx';
import type { PeriodState } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top, Views, useCount } from '../look/parts.tsx';
import { Bar, Ring } from '../look/shapes.tsx';
import type { Piece } from '../look/shapes.tsx';
import { pageOf } from '../pages.ts';
import { NumberField } from '../parts/forms.tsx';
import { Money, Percent, useAmount, useFormats } from '../parts/shared.tsx';

/** Conditions of Trade Republic's Belgian customer agreement, annex 9, checked on 29 December 2026. */
const SAVEBACK = { max: '15', minimum: '50' };
const VIEWS = ['gain', 'paid', 'allocation'] as const;
type View = (typeof VIEWS)[number];
/** A line keeps its shade, whatever its size: from white to dark grey. */
const TONES: Record<string, number> = { market: 1, gifts: 2, dividends: 3, interest: 4, taxRefund: 4, minusFees: 5, minusTaxes: 6, manual: 1, plan: 2, roundup: 3, unknown: 4, fees: 5, purchaseTaxes: 6 };
const toneOf = (key: string) => TONES[key] ?? 6;

/** The market can also bring a loss: then the line says so. */
const nameKey = (l: Line) => (l.key === 'market' && l.value.ok && l.value.value.lt(0) ? 'insights.loss' : l.key);

interface Props { data: Overview; detail: Insights; state: PeriodState; views: ReactNode; onOpen: (sheet: string) => void }

/** Where the gain and the costs came from, what was paid in, and how the money is spread. */
export function InsightsScreen({ view: wanted }: { view: string }) {
  const { t } = useTranslation();
  const { ledger, prices, today, tax } = useApp();
  const state = usePeriod(today);
  const [sheet, setSheet] = useState<string | null>(null);
  const view: View = VIEWS.find((v) => v === wanted) ?? 'gain';
  const data = useMemo(() => (ledger ? overview(ledger, prices, today, tax, state.period) : null), [ledger, prices, today, tax, state.period]);
  const detail = useMemo(() => (ledger && data ? insights(ledger, data) : null), [ledger, data]);
  if (!data || !detail) return null;
  const to = (v: View) => (v === 'gain' ? 'insights' : `insights/${v}`);
  const views = <Views at={to(view)} of={VIEWS.map((v) => ({ to: to(v), name: t(`insights.${v}`) }))} />;
  const props = { data, detail, state, views, onOpen: setSheet };
  return (
    <div className="n page">
      <Nav at="insights" />
      <main key={view}>{view === 'gain' ? <GainView {...props} /> : view === 'paid' ? <PaidView {...props} /> : <AllocationView {...props} />}</main>
      {sheet === 'calendar' ? <Calendar state={state} since={data.since} onClose={() => setSheet(null)} />
        : sheet === 'about' ? <About data={data} onClose={() => setSheet(null)} />
        : sheet && <Detail sheet={sheet} data={data} detail={detail} state={state} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** The number at the top, the shape under it, two sums, and the periods. */
function Hero({ data, state, views, onOpen, value, sign = false, name, pct, how, children }: Props & { value: Maybe; sign?: boolean; name: string; pct?: Maybe; how: string; children: ReactNode }) {
  const { t } = useTranslation();
  const label = usePeriodLabel(state, data.since ?? data.today);
  const moving = useCount(value.ok ? value.value.toNumber() : 0, state.id);
  return (
    <section className="hero">
      <Top />
      {views}
      <div className="figures">
        <h1 className="big" style={useLength(value, sign)}><span className="sr">{name} </span><Money of={moving !== null && value.ok ? yes(dec(moving)) : value} sign={sign} /></h1>
        {data.since && <button type="button" className="gainline" onClick={() => onOpen(how)}>
          {value.ok && pct && <Percent of={pct} tone />}<span className="when">{label}<span className="sr">, {t('home.how')}</span><Icon name="info" size={18} /></span>
        </button>}
      </div>
      {children}
      {data.since && <Periods state={state} onCalendar={() => onOpen('calendar')} />}
    </section>
  );
}

interface Row { key: string; name: string; value: Maybe }
/** One line of the list, with the shade of its part in the bar. Tapping it shows where the amount comes from. */
function Rows({ title, rows, sign = false, plain = false, at, onAt, onOpen }: {
  title: string; rows: Row[]; sign?: boolean; plain?: boolean; at: string | null; onAt: (key: string | null) => void; onOpen: (sheet: string) => void;
}) {
  return rows.length > 0 && <div className="holdings">
    <header><h2>{title}</h2></header>
    <ul>{rows.map((r) => <li key={r.key}>
      <button type="button" className={plain ? 'row part plain' : `row part tone-${toneOf(r.key)}`} data-picked={at === r.key || undefined} onClick={() => onOpen(r.key)}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !plain) onAt(r.key); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') onAt(null); }}>
        {!plain && <i className="dot" />}<span className="name">{r.name}</span><span className="eur"><Money of={r.value} sign={sign} /></span>
      </button>
    </li>)}</ul>
  </div>;
}

/** Under the bar: the sum of each side, or the part that is picked on that side. */
function Sums({ of, sign = false }: { of: { name: string; value: Maybe; picked: Row | undefined }[]; sign?: boolean }) {
  return <dl className="prices">{of.map((s) => <div key={s.name}><dt>{s.picked?.name ?? s.name}</dt><dd><Money of={s.picked?.value ?? s.value} sign={sign} /></dd></div>)}</dl>;
}

function usePieces() {
  const amount = useAmount();
  return (rows: Row[], sign: boolean): Piece[] => rows.flatMap((r) => (r.value.ok && !r.value.value.isZero()
    ? [{ key: r.key, size: r.value.value.abs().toNumber(), tone: toneOf(r.key), text: `${r.name}: ${amount(r.value.value, sign)}` }] : []));
}

function GainView(props: Props) {
  const { t } = useTranslation();
  const { data, onOpen } = props;
  const pieces = usePieces();
  const [at, setAt] = useState<string | null>(null);
  const { added, cost, addedTotal, costTotal } = useMemo(() => sides(data.earned), [data]);
  const rows = (lines: Line[]): Row[] => lines.map((l) => ({ key: l.key, name: t(nameKey(l)), value: l.value }));
  const [more, down] = [rows(added), rows(cost)];
  // The side that weighs most stands first.
  const lost = addedTotal.ok && costTotal.ok && costTotal.value.abs().gt(addedTotal.value);
  const lists = [{ title: t('insights.brought'), rows: more }, { title: t('insights.cost'), rows: down }];
  const drawn = [...pieces(down, true), ...pieces(more, true)].length > 0 && addedTotal.ok;
  return <>
    <Hero {...props} how="gain" value={data.gain} sign name={t('total')} pct={data.share?.pct ?? data.now.totals.totalGainPct}>
      <div className="figure">{drawn ? <>
        <Bar less={pieces(down, true)} more={pieces(more, true)} at={at} onAt={setAt} name={t('insights.gainBar')} />
        <Sums sign of={[{ name: t('insights.cost'), value: costTotal, picked: down.find((r) => r.key === at) }, { name: t('insights.brought'), value: addedTotal, picked: more.find((r) => r.key === at) }]} />
      </> : <p className="nothing">{t(data.since ? 'insights.noBar' : 'statement.empty')}</p>}</div>
    </Hero>
    <section className="list">
      {(lost ? lists.reverse() : lists).map((l) => <Rows key={l.title} {...l} sign at={at} onAt={setAt} onOpen={onOpen} />)}
      <Foot data={data} onOpen={() => onOpen('about')} />
    </section>
  </>;
}

function PaidView(props: Props) {
  const { t } = useTranslation();
  const { data, detail, onOpen } = props;
  const pieces = usePieces();
  const [at, setAt] = useState<string | null>(null);
  const own: Row[] = detail.own.map((o) => ({ key: o.source, name: t(`holding.source.${o.source}`), value: yes(o.total) }));
  const line = (key: string) => data.went.find((l) => l.key === key)?.value ?? yes(ZERO);
  const costs: Row[] = [{ key: 'fees', name: t('fees'), value: line('fees') }, { key: 'purchaseTaxes', name: t('purchaseTaxes'), value: line('purchaseTaxes') }];
  const held = sum(data.holdings.map((h) => h.realCost));
  const beside: Row[] = [
    { key: 'held', name: t('chart.cost'), value: yes(held) },
    ...(data.back.gt(0) ? [{ key: 'back', name: t('insights.back'), value: yes(data.back) }] : []),
    ...(data.otherCosts.isZero() ? [] : [{ key: 'other', name: t('insights.otherCosts'), value: yes(data.otherCosts) }]),
  ];
  const all = pieces([...own, ...costs], false);
  // Only when something was bought back in this period but first bought before it, the own money of a period can be below zero.
  const below = [...own, ...costs].filter((r) => r.value.ok && r.value.value.lt(0)).map((r) => r.key);
  return <>
    <Hero {...props} how="paid" value={data.paid} name={t('paid')}>
      <div className="figure">{all.length > 0 ? <>
        <Bar less={all.filter((p) => below.includes(p.key))} more={all.filter((p) => !below.includes(p.key))} at={at} onAt={setAt} name={t('insights.paidBar')} />
        <Sums of={[{ name: t('own'), value: line('own'), picked: own.find((r) => r.key === at) }, { name: t('insights.costs'), value: yes(sum(costs.map((c) => (c.value.ok ? c.value.value : ZERO)))), picked: costs.find((r) => r.key === at) }]} />
      </> : <p className="nothing">{t(data.since ? 'insights.nothingPaid' : 'statement.empty')}</p>}</div>
    </Hero>
    <section className="list">
      <Rows title={t('own')} rows={own} at={at} onAt={setAt} onOpen={onOpen} />
      <Rows title={t('insights.costs')} rows={costs} at={at} onAt={setAt} onOpen={onOpen} />
      {data.since && <Rows title={t('insights.beside')} rows={beside} plain at={null} onAt={setAt} onOpen={onOpen} />}
      <Foot data={data} onOpen={() => onOpen('about')} />
    </section>
  </>;
}

function AllocationView({ data, views, onOpen }: Props) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const [at, setAt] = useState<string | null>(null);
  const { rows, parts } = useMemo(() => shares(data.holdings), [data]);
  const holdings = new Map(data.holdings.map((h) => [h.isin, h]));
  const nameOf = (key: string) => (key === 'other' ? t('insights.other') : holdings.get(key)?.name ?? key);
  const valueOf = (of: string[]): Decimal => sum(of.map((isin) => { const v = holdings.get(isin)?.value; return v?.ok ? v.value : ZERO; }));
  const picked = parts.find((p) => p.key === at);
  const value: Maybe = picked ? yes(valueOf(picked.of)) : data.now.totals.portfolioValue;
  const partOf = (isin: string) => { const i = parts.findIndex((p) => p.of.includes(isin)); return { key: parts[i]?.key ?? null, tone: i < 0 ? PARTS : i + 1 }; };
  const size = useLength(value);
  const middle = <>
    <h1 className="big" style={size}><span className="sr">{t('home.value')} </span><Money of={value} /></h1>
    <p>{picked ? <><span className="name">{nameOf(picked.key)}</span> {f.share(picked.share)}</> : t('home.value')}</p>
  </>;
  return <>
    <section className="hero">
      <Top />
      {views}
      {parts.length > 0 ? <Ring at={at} onAt={setAt} name={t('insights.ring')} pieces={parts.map((p, i) => ({ key: p.key, size: p.share.toNumber(), tone: i + 1, text: `${nameOf(p.key)}: ${f.share(p.share)}, ${amount(valueOf(p.of))}` }))}>{middle}</Ring>
        : data.holdings.length > 0 ? <div className="figures unknown">{middle}</div> : <p className="nothing">{t(data.since ? 'insights.nothingHeld' : 'statement.empty')}</p>}
    </section>
    <section className="list">
      {data.holdings.length > 0 && <div className="holdings">
        <header><h2>{t('holdings')}</h2></header>
        <ul>{rows.map((r) => {
          const h = holdings.get(r.isin);
          const { key, tone } = partOf(r.isin);
          return h && <li key={r.isin}><a className={`row share tone-${tone}`} href={pageOf('holding', r.isin)} data-picked={(key !== null && key === at) || undefined}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAt(key); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null); }}>
            <Code name={h.name} /><span className="name">{h.name}</span>
            {r.share ? <><span className="eur">{f.share(r.share)}</span><span className="made"><Money of={h.value} /></span></> : <span className="eur"><Money of={h.value} /></span>}
          </a></li>;
        })}</ul>
      </div>}
      <Foot data={data} onOpen={() => onOpen('about')} />
    </section>
  </>;
}

/** What stands behind one line. The result at the end of a sum is always the amount that was tapped. */
function Detail({ sheet, data, detail, state, onClose }: { sheet: string; data: Overview; detail: Insights; state: PeriodState; onClose: () => void }) {
  const { t } = useTranslation();
  const amount = useAmount();
  const { tax } = useApp();
  const line = data.earned.find((l) => l.key === sheet);
  const lines = (all: Line[], sign = true) => all.map((l) => <Item key={l.key} name={t(l.key)}><Money of={l.value} sign={sign} /></Item>);
  const period = usePeriodLabel(state, data.since ?? data.today);
  const open = (title: string, children: ReactNode) => <Sheet title={title} onClose={onClose}><p className="lead">{period}</p>{children}</Sheet>;
  const toTax = tax && <ul className="options after"><li><a href="#/tax"><span>{t('insights.toTax')}</span><Icon name="right" size={18} /></a></li></ul>;

  if (sheet === 'gain') return open(t('home.how'), <>
    <ul className="sums">{lines(data.earned)}<Total name={t('total')} of={data.gain} sign tone /></ul>
    <HowPercent data={data} />
  </>);
  if (sheet === 'paid') {
    const own = data.went.find((l) => l.key === 'own');
    return open(t('home.how'), <>
      <ul className="sums">
        {lines(own?.parts ?? [])}
        {own && <Total name={t('own')} of={own.value} />}
        {lines(data.went.filter((l) => l.key === 'fees' || l.key === 'purchaseTaxes'))}
        <Total name={t('paid')} of={data.paid} />
      </ul>
      <p>{t('explain.ownNote')}</p>
    </>);
  }
  if (sheet === 'market' && line) return open(t(nameKey(line)), <>
    <ul className="sums">{lines(line.parts ?? [])}<Total name={t(nameKey(line))} of={line.value} sign tone /></ul>
    <p>{t('explain.marketNote')}</p>
    {detail.market.length > 0 && <><h3>{t('insights.each')}</h3><ul className="sums">{detail.market.map((h) => <Item key={h.isin} name={h.name}><Money of={h.gain} sign tone /></Item>)}</ul></>}
  </>);
  if (sheet === 'gifts' && line) return open(t('gifts'), <Gifts line={line} />);
  if ((sheet === 'dividends' || sheet === 'interest') && line) return open(t(sheet), <Payments of={detail[sheet]} named={sheet === 'dividends'} />);
  if (sheet === 'minusFees' || sheet === 'fees') return open(t('fees'), <Each parts={detail.fees} total={t('fees')} cost={sheet === 'minusFees'} note={t('insights.feesNote')} />);
  if (sheet === 'purchaseTaxes') return open(t('purchaseTaxes'), <Each parts={detail.purchaseTaxes} total={t('purchaseTaxes')} note={t('insights.purchaseTaxesNote')} />);
  if (sheet === 'minusTaxes' && line) return open(t('minusTaxes'), <>
    <ul className="sums">{lines(line.parts ?? [])}<Total name={t('minusTaxes')} of={line.value} sign /></ul>
    <p>{t('explain.taxNote')}</p>
    {toTax}
  </>);
  if (sheet === 'taxRefund' && line) return open(t('taxRefund'), <>
    <ul className="sums">{detail.refunds.map((r) => <Refund key={r.date} date={r.date} year={r.year} amount={r.amount} />)}<Total name={t('taxRefund')} of={line.value} sign /></ul>
    <p>{t('insights.refundNote')}</p>
    {toTax}
  </>);
  const own = detail.own.find((o) => o.source === sheet);
  if (own) return open(t(`holding.source.${own.source}`), <ul className="sums">
    {own.bought.map((p) => <Item key={p.isin} name={p.name}><Money of={p.amount} /></Item>)}
    {!own.back.isZero() && <Item name={t('explain.reused')}><Money of={own.back} sign /></Item>}
    <Total name={t(`holding.source.${own.source}`)} of={yes(own.total)} />
  </ul>);
  if (sheet === 'held') return open(t('chart.cost'), <>
    <ul className="sums">{data.holdings.map((h: HoldingRow) => <Item key={h.isin} name={h.name}><Money of={h.realCost} /></Item>)}<Total name={t('chart.cost')} of={yes(sum(data.holdings.map((h) => h.realCost)))} /></ul>
    <p>{t('insights.heldNote')}</p>
  </>);
  if (sheet === 'back') return open(t('insights.back'), <p>{t('salesBack', { amount: amount(data.back) })}</p>);
  return open(t('insights.otherCosts'), <p>{t('otherCosts', { amount: amount(data.otherCosts) })}</p>);
}

/** An amount per investment, with the number of orders. */
function Each({ parts, total, note, cost = false }: { parts: Part[]; total: string; note: string; cost?: boolean }) {
  const { t } = useTranslation();
  const as = (d: Decimal) => (cost ? d.neg() : d);
  return <>
    <ul className="sums">{parts.map((p) => <Item key={p.isin} name={p.name} note={t('insights.orders', { count: p.count })}><Money of={as(p.amount)} sign={cost} /></Item>)}
      <Item strong name={total}><Money of={as(sum(parts.map((p) => p.amount)))} sign={cost} /></Item></ul>
    <p>{note}</p>
  </>;
}

function Refund({ date, year, amount }: { date: string; year: number; amount: Decimal }) {
  const { t } = useTranslation();
  const f = useFormats();
  return <Item name={f.date(date)} note={t('insights.refundYear', { year })}><Money of={amount} sign /></Item>;
}

/** Dividends or interest: before tax, tax, after tax, and every payment. */
function Payments({ of, named }: { of: Insights['dividends'] | Insights['interest']; named: boolean }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const all = incomeOf([...of]);
  if (of.length === 0) return <p>{t('insights.noPayments')}</p>;
  return <>
    <ul className="sums">
      <Item name={t('insights.gross')}><Money of={all.gross} sign /></Item>
      <Item name={t('insights.tax')}><Money of={all.tax.neg()} sign /></Item>
      <Total name={t('insights.net')} of={yes(all.net)} sign />
    </ul>
    <p>{t('insights.taxApart')}</p>
    <h3>{t('insights.payments')}</h3>
    <ul className="sums">{[...of].reverse().map((p) => {
      const { gross, tax, net } = incomeOf([p]);
      const detail = tax.isZero() ? '' : t('insights.fromTo', { gross: amount(gross), tax: amount(tax) });
      const name = named && 'name' in p ? p.name : '';
      return <Item key={p.id} name={name || f.date(p.date)} note={[name && f.date(p.date), detail].filter(Boolean).join(' · ') || undefined}><Money of={net} sign /></Item>;
    })}</ul>
  </>;
}

/** Saveback and gifts in the period, and the Saveback conditions of Trade Republic month by month. */
function Gifts({ line }: { line: Line }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { ledger, importedOn, today, choices, choose } = useApp();
  const [all, setAll] = useState(false);
  const [change, setChange] = useState(false);
  const asOf = importedOn ?? today;
  const months = useMemo(() => (ledger ? planMonths(ledger, asOf) : []), [ledger, asOf]);
  const max = dec(choices.saveback?.max ?? SAVEBACK.max);
  const minimum = dec(choices.saveback?.minimum ?? SAVEBACK.minimum);
  const now = months.at(-1);
  const rows = [...months].reverse();
  const shown = all ? rows : rows.slice(0, 6);
  const reached = (m: PlanMonth) => m.total.gte(minimum);
  return <>
    <ul className="sums">{(line.parts ?? []).map((l) => <Item key={l.key} name={t(l.key)}><Money of={l.value} sign /></Item>)}<Total name={t('gifts')} of={line.value} sign /></ul>
    <h3>{t('saveback.title')}</h3>
    {!now ? <p>{t('saveback.empty')}</p> : <>
      {asOf.slice(0, 7) < today.slice(0, 7) && <p>{t('saveback.old', { date: f.date(asOf) })}</p>}
      <ul className="sums">
        <Item name={t('saveback.received', { month: f.monthYear(now.month) })} note={t('saveback.max', { amount: amount(max) })}><Money of={now.saveback} /></Item>
        <Item name={t('saveback.total')}><Money of={sum(months.map((m) => m.saveback))} /></Item>
        <Item name={t('saveback.plans', { month: f.monthYear(now.month) })} note={reached(now) ? t('saveback.reached', { amount: amount(minimum) }) : t('saveback.short', { amount: amount(minimum), missing: amount(minimum.minus(now.total)) })}><Money of={now.total} /></Item>
      </ul>
      {now.missing.length > 0 && <p className="tell">{t('saveback.notRun', { names: now.missing.map((m) => m.name).join(', ') })}</p>}
      <h3>{t('saveback.months')}</h3>
      <ul className="sums">{shown.map((m) => <Item key={m.month} name={f.monthYear(m.month)}
        note={[`${t('saveback.monthPlans', { amount: amount(m.total) })}, ${t(reached(m) ? 'saveback.yes' : 'saveback.no')}`, m.missing.length > 0 && t('saveback.missing', { names: m.missing.map((x) => x.name).join(', ') })].filter(Boolean).join('. ')}><Money of={m.saveback} /></Item>)}</ul>
      {rows.length > shown.length && <button type="button" className="link" onClick={() => setAll(true)}>{t('saveback.all')}</button>}
      <p>{t('saveback.note')}</p>
    </>}
    {!change ? <button type="button" className="link" onClick={() => setChange(true)}>{t('saveback.conditions')}</button> : <>
      <h3>{t('saveback.conditions')}</h3>
      <NumberField label={t('saveback.maxField')} value={max.toFixed()} onSave={(v) => choose({ saveback: { ...choices.saveback, max: v ?? SAVEBACK.max } })} />
      <NumberField label={t('saveback.minimumField')} value={minimum.toFixed()} onSave={(v) => choose({ saveback: { ...choices.saveback, minimum: v ?? SAVEBACK.minimum } })} />
      <p>{t('saveback.conditionsNote')}</p>
    </>}
  </>;
}
