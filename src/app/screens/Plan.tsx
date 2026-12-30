import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { allocation } from '../../engine/plan.ts';
import type { Holding } from '../../engine/snapshot.ts';
import { ZERO, dec, sum } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { yes } from '../data/overview.ts';
import { planOf } from '../data/plan.ts';
import type { Plan } from '../data/plan.ts';
import { isIsin, readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { About, Code, Foot, Item, PlanViews, useAllTime, useLength } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top, useCount } from '../look/parts.tsx';
import { Flow } from '../look/shapes.tsx';
import { pageOf } from '../pages.ts';
import { NumberField } from '../parts/forms.tsx';
import { Missing, Money, useAmount, useFormats } from '../parts/shared.tsx';

type Split = ReturnType<typeof allocation>['rows'][number];

/** Where the next money goes, to get closer to the user's own target. */
export function PlanScreen() {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const { ledger, today, importedOn, choices } = useApp();
  const data = useAllTime();
  const [sheet, setSheet] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const asOf = importedOn ?? today;
  const plan = useMemo(() => (ledger ? planOf(ledger, asOf, choices) : null), [ledger, asOf, choices]);
  const next = choices.next ? dec(choices.next) : plan?.monthly ?? ZERO;
  const moving = useCount(next.toNumber(), 'next');
  const size = useLength(yes(next));
  if (!data || !plan) return null;
  const { targets } = plan;
  const split = allocation(data.holdings, targets, next);
  // The largest target is white, and a fund keeps its shade whatever it gets this time.
  const rows = [...split.rows].sort((a, b) => b.amount.cmp(a.amount)).map((r, i) => ({ ...r, tone: Math.min(i + 1, 6) }));
  const outside = data.holdings.filter((h) => !targets.some((x) => x.isin === h.isin));
  const pours = rows.some((r) => r.add?.gt(0));
  // A fund that gets nothing this time stays there, without a stream.
  const pieces = rows.map((r) => ({ key: r.isin, size: r.add?.toNumber() ?? 0, tone: r.tone, title: r.name, gets: <Money of={r.add ?? ZERO} sign />, text: `${r.name}: ${amount(r.add ?? ZERO, true)}` }));
  const longest = Math.max(...rows.map((r) => amount(r.add ?? ZERO, true).length), 0);
  const fund = rows.find((r) => r.isin === sheet);
  const close = () => setSheet(null);
  return (
    <div className="n page">
      <Nav at="plan" />
      <main>
        <section className="hero">
          <Top />
          <PlanViews at="plan" />
          {targets.length === 0 ? <div className="empty">
            <h1 className="saying">{t('plan.title')}</h1>
            <p>{t('plan.empty')}</p>
            <button type="button" className="go" onClick={() => setSheet('change')}>{t('plan.make')}</button>
          </div> : <>
            <div className="figures">
              <h1><button type="button" className="edit" onClick={() => setSheet('amount')}>
                <span className="big" style={size}><Money of={moving === null ? next : dec(moving)} /></span><span className="when">{t('plan.toDivide')}<Icon name="edit" size={18} /></span>
              </button></h1>
            </div>
            <div className="figure">{pours ? <Flow pieces={pieces} longest={longest} at={at} onAt={setAt} name={t('plan.bar')} />
              : <p className="nothing">{split.missing.length > 0 ? t('prices.missing', { names: split.missing.join(', ') }) : t('plan.nothing')}</p>}</div>
          </>}
        </section>
        <section className="list">
          {rows.length > 0 && <div className="holdings">
            <header><h2>{t('plan.split')}</h2></header>
            <ul>{rows.map((r) => <li key={r.isin}>
              <button type="button" className={`row share tone-${r.tone}`} data-picked={at === r.isin || undefined} onClick={() => setSheet(r.isin)}
                onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAt(r.isin); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null); }}>
                <Code name={r.name} /><span className="name">{r.name}</span>
                <span className="eur">{r.add ? <Money of={r.add} sign /> : <Missing reason="price-missing" />}</span>
                {r.add && r.target && <span className="made">{t('plan.goal', { share: f.share(r.target) })}</span>}
              </button>
            </li>)}</ul>
          </div>}
          <ul className="links">
            {targets.length > 0 && <li><button type="button" onClick={() => setSheet('change')}><span>{t('plan.change')}</span><span className="count">{t('plan.each', { amount: amount(plan.monthly) })}</span><Icon name="right" size={18} /></button></li>}
            {outside.length > 0 && <li><button type="button" onClick={() => setSheet('outside')}><span>{t('plan.outside')}</span><span className="count">{outside.length}</span><Icon name="right" size={18} /></button></li>}
          </ul>
          <Foot data={data} onOpen={() => setSheet('about')} />
        </section>
      </main>
      {sheet === 'amount' ? <Amount plan={plan} onClose={close} />
        : sheet === 'change' ? <Change holdings={data.holdings} plan={plan} onClose={close} />
        : sheet === 'outside' ? <Outside holdings={outside} all={data.holdings} onClose={close} />
        : sheet === 'about' ? <About data={data} onClose={close} />
        : fund && <Fund row={fund} held={data.holdings.some((h) => h.isin === fund.isin)} onClose={close} />}
    </div>
  );
}

function Amount({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const { t } = useTranslation();
  const amount = useAmount();
  const { choices, choose } = useApp();
  return <Sheet title={t('plan.amount')} onClose={onClose}>
    <NumberField label={t('tax.refund.amount')} value={choices.next ?? plan.monthly.toFixed()} onSave={(v) => choose({ next: v ?? undefined })} />
    <p>{t('plan.nextNote')}</p>
    {choices.next !== undefined && !plan.monthly.eq(choices.next) && <button type="button" className="link" onClick={() => { choose({ next: undefined }); onClose(); }}>{t('plan.ownAmount', { amount: amount(plan.monthly) })}</button>}
  </Sheet>;
}

/** One fund: what it gets, and how that moves it towards its target. */
function Fund({ row, held, onClose }: { row: Split; held: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const share = (of: Decimal | null): ReactNode => (of ? <span>{f.share(of)}</span> : <Missing reason="price-missing" />);
  return <Sheet title={row.name} onClose={onClose}>
    <ul className="sums">
      <Item name={t('plan.shareNow')} note={row.value ? amount(row.value) : undefined}>{share(row.actual)}</Item>
      <Item name={t('plan.shareGoal')} note={t('plan.each', { amount: amount(row.amount) })}>{share(row.target)}</Item>
      <Item strong name={t('plan.part')}>{row.add ? <Money of={row.add} sign /> : <Missing reason="price-missing" />}</Item>
      <Item name={t('plan.shareAfter')}>{share(row.after)}</Item>
    </ul>
    <p>{t('plan.splitNote')} {t('plan.nextNote')}</p>
    {held && <ul className="options after"><li><a href={pageOf('holding', row.isin)}><span>{t('advice.see', { name: row.name })}</span><Icon name="right" size={18} /></a></li></ul>}
  </Sheet>;
}

/** The monthly amounts, with a way to add something the user does not own yet. */
function Change({ holdings, plan, onClose }: { holdings: Holding[]; plan: Plan; onClose: () => void }) {
  const { t } = useTranslation();
  const amount = useAmount();
  const { choose } = useApp();
  // The fields have to show the numbers of the file again after going back to it.
  const [round, setRound] = useState(0);
  // The first change copies the plans of the file, and from then on the typed numbers count.
  const targets = plan.targets.map((x) => ({ isin: x.isin, name: x.name, amount: x.amount.toFixed() }));
  return <Sheet title={t(targets.length > 0 ? 'plan.change' : 'plan.make')} onClose={onClose}>
    {targets.length > 0 && <>
      {!plan.typed && <p className="lead">{t('plan.auto')} {t('plan.editNote')}</p>}
      {plan.other && <><p className="lead">{t('plan.differs', { amount: amount(plan.other) })}</p>
        <button type="button" className="link" onClick={() => { choose({ targets: [] }); setRound(round + 1); }}>{t('plan.follow')}</button></>}
      <h3>{t('plan.target')}</h3>
      <ul className="keep" key={round}>{targets.map((x) => (
        <li key={x.isin}>
          <NumberField label={x.name} value={x.amount} onSave={(v) => choose({ targets: targets.map((y) => (y.isin === x.isin ? { ...y, amount: v ?? '0' } : y)) })} />
          <button type="button" className="icon" aria-label={t('plan.removeName', { name: x.name })} title={t('typed.remove')} onClick={() => choose({ targets: targets.filter((y) => y.isin !== x.isin) })}><Icon name="close" size={20} /></button>
        </li>
      ))}</ul>
      <p>{t('plan.monthly', { amount: amount(plan.monthly) })}</p>
      {!plan.typed && plan.found.filter((p) => p.rhythm !== 'monthly').map((p) => <p key={p.isin}>{t(`plan.rhythm.${p.rhythm}`, { name: p.name, amount: amount(p.amount) })}</p>)}
    </>}
    <Add holdings={holdings} targets={targets} />
  </Sheet>;
}

function Add({ holdings, targets }: { holdings: Holding[]; targets: { isin: string; name: string; amount: string }[] }) {
  const { t } = useTranslation();
  const { choose } = useApp();
  const options = holdings.filter((h) => !targets.some((x) => x.isin === h.isin));
  const [pick, setPick] = useState('');
  const [isin, setIsin] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const chosenIsin = options.some((h) => h.isin === pick) ? pick : options[0]?.isin;
  const other = pick === 'other' || options.length === 0;
  const add = () => {
    const code = isin.trim().toUpperCase();
    const known = options.find((h) => h.isin === chosenIsin);
    const chosen = other ? { isin: code, name: name.trim() || code } : known && { isin: known.isin, name: known.name };
    const euros = readPrice(amount);
    if (!chosen || (other && (!isIsin(code) || targets.some((x) => x.isin === code)))) { setError('plan.isinWrong'); return; }
    if (!euros) { setError('numberWrong'); return; }
    choose({ targets: [...targets, { ...chosen, amount: euros }] });
    setPick(''); setIsin(''); setName(''); setAmount(''); setError(null);
  };
  return <>
    <h3>{t('plan.add')}</h3>
    <form className="dates" onSubmit={(e) => { e.preventDefault(); add(); }}>
      {options.length > 0 && <label className="wide">{t('plan.fund')}
        <select value={other ? 'other' : chosenIsin} onChange={(e) => setPick(e.target.value)}>
          {options.map((h) => <option key={h.isin} value={h.isin}>{h.name}</option>)}
          <option value="other">{t('plan.other')}</option>
        </select></label>}
      {other && <>
        <label className="wide">{t('holding.isin')}<input autoComplete="off" autoCapitalize="characters" value={isin} onChange={(e) => setIsin(e.target.value)} /></label>
        <label className="wide">{t('plan.name')}<input autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
      </>}
      <label className="wide">{t('plan.perMonth')}<input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      {error && <p role="alert">{t(error)}</p>}
      <button type="submit" className="go">{t('plan.addButton')}</button>
    </form>
  </>;
}

/** What has no target: shown, but not part of the plan. */
function Outside({ holdings, all, onClose }: { holdings: Holding[]; all: Holding[]; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const total = all.every((h) => h.value.ok) ? sum(all.map((h) => (h.value.ok ? h.value.value : ZERO))) : null;
  const group = (title: string, rows: Holding[]) => rows.length > 0 && <>
    <h3>{t(title)}</h3>
    <ul className="options">{rows.map((h) => <li key={h.isin}><a href={pageOf('holding', h.isin)}>
      <span>{h.name}{h.value.ok && total?.gt(0) && <small>{t('plan.ofAll', { share: f.share(h.value.value.div(total)) })}</small>}</span><span className="end"><Money of={h.value} /></span>
    </a></li>)}</ul>
  </>;
  return <Sheet title={t('plan.outside')} onClose={onClose}>
    {group('plan.stocks', holdings.filter((h) => h.assetClass === 'STOCK'))}
    {group('plan.funds', holdings.filter((h) => h.assetClass !== 'STOCK'))}
  </Sheet>;
}
