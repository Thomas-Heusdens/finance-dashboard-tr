import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { dec } from '../../money.ts';
import type { Advice } from '../../tax/be/advisor.ts';
import { SOURCES } from '../../tax/be/config.ts';
import type { TobKind } from '../../tax/be/config.ts';
import type { Belgium } from '../../tax/be/index.ts';
import { line, present, yes } from '../data/overview.ts';
import type { Line } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import { ORDER_FEE, taxPage } from '../data/tax.ts';
import type { TaxPage } from '../data/tax.ts';
import { About, Code, Foot, Item, Total, useAllTime, useLength } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top } from '../look/parts.tsx';
import { pageOf } from '../pages.ts';
import { NumberField } from '../parts/forms.tsx';
import { Missing, Money, Quantity, useAmount, useFormats } from '../parts/shared.tsx';

/** Does it pay to sell and buy back? One answer at the top, then every holding as if it were the only one. */
export function RebuyScreen({ tax, year }: { tax: Belgium; year: number }) {
  const { t } = useTranslation();
  const { ledger, prices, today, choices } = useApp();
  const all = useAllTime();
  // The gain to realise is a question of the moment: it is not saved.
  const [wanted, setWanted] = useState<string | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const page = useMemo(() => (ledger ? taxPage(ledger, prices, today, tax, choices, year, wanted ? dec(wanted) : null) : null), [ledger, prices, today, tax, choices, year, wanted]);
  const { advice, rebuys } = page ?? {};
  const best = advice?.rows[0];
  const main = best?.plan ? yes(best.plan.net) : advice ? null : rebuys?.net ?? null;
  const size = useLength(main ?? yes(dec(0)), true);
  if (!page || !all) return null;
  const close = () => setSheet(null);
  const useful = advice?.rows.some((r) => r.verdict === 'useful');
  const row = advice?.rows.find((r) => r.isin === sheet);
  return (
    <div className="n page deep">
      <Nav at="plan" />
      <main>
        <section className="hero">
          <Top back={`#/tax/${year}`} to={t('nav.tax')} />
          <div className="figures">
            <h1 className="who">{t(advice ? 'tax.view.rebuy' : 'rebuy.title')}</h1>
            {main ? <>
              <p className="big" style={size}><Money of={main} sign /></p>
              <button type="button" className="gainline two" onClick={() => setSheet('how')}>
                <span className="when">{advice ? t('advice.best') : t('advice.past', { year })}<span className="sr">, {t('home.how')}</span><Icon name="info" size={18} /></span>
                {best?.verdict && <span className="say">{t(`advice.verdict.${best.verdict}`)}</span>}
              </button>
            </> : <button type="button" className="saying" onClick={() => setSheet('how')}>
              {!advice || !best ? t('advice.none') : !advice.room.ok ? t(advice.room.reason === 'rules-missing' ? 'advice.noRules' : 'advice.unknown', { year }) : best.verdict ? t(`advice.verdict.${best.verdict}`) : best.reason === 'no-room' ? t('advice.noRoom', { year }) : <Missing reason={best.reason ?? 'other'} />} <Icon name="info" size={18} />
            </button>}
          </div>
        </section>
        <section className="list">
          {page.late && useful && <p className="alert">{t('advice.late', { year })}</p>}
          {advice && advice.rows.length > 0 && <div className="holdings">
            <header><h2>{t('insights.each')}</h2></header>
            <ul>{advice.rows.map((r) => <li key={r.isin}><button type="button" className="row told" onClick={() => setSheet(r.isin)}>
              <Code name={r.name} /><span className="name">{r.name}</span>
              {r.plan ? <><span className="eur"><Money of={r.plan.net} sign /></span><span className="made">{r.verdict && t(`advice.short.${r.verdict}`)}</span></>
                : <span className="eur"><span className="missing">{r.verdict ? t(`advice.short.${r.verdict}`) : r.reason === 'no-room' ? t('advice.short.no-room') : <Missing reason={r.reason ?? 'other'} />}</span></span>}
            </button></li>)}</ul>
          </div>}
          {rebuys && <div className="holdings">
            <header><h2>{t('tax.page.rebuys', { year })}</h2></header>
            <ul className="sums">
              <Item name={t('rebuy.avoided')}><Money of={rebuys.avoided} /></Item>
              <Item name={t('tax.page.rebuyCosts')}><Money of={rebuys.costs.neg()} sign /></Item>
              <Total name={t('rebuy.net')} of={rebuys.net} sign />
            </ul>
          </div>}
          <ul className="links">
            {advice?.room.ok && <li><button type="button" onClick={() => setSheet('assume')}><span>{t('advice.assume')}</span><Icon name="right" size={18} /></button></li>}
            <li><button type="button" onClick={() => setSheet('how')}><span>{t('advice.how')}</span><Icon name="right" size={18} /></button></li>
          </ul>
          <p className="foot">{advice?.room.ok && !choices.spread && <>{t('advice.spreadOut')} </>}{t('rebuy.note')}</p>
          <Foot data={all} onOpen={() => setSheet('about')} />
        </section>
      </main>
      {sheet === 'about' ? <About data={all} onClose={close} />
        : sheet === 'how' ? <How page={page} onClose={close} />
        : sheet === 'assume' ? <Assumptions page={page} wanted={wanted} onWanted={setWanted} onClose={close} />
        : row && <One row={row} page={page} onClose={close} />}
    </div>
  );
}

function How({ page, onClose }: { page: TaxPage; onClose: () => void }) {
  const { t } = useTranslation();
  const show = useAmount();
  const { advice, year } = page;
  const { exemption } = page.data;
  return <Sheet title={t('advice.how')} onClose={onClose}>
    {advice?.fits && advice.openGain.ok && exemption.ok && <p className="tell">{t('advice.fits', { gain: show(advice.openGain.value, true), exemption: show(exemption.value) })}</p>}
    {advice?.room.ok && !advice.openGain.ok && <p className="tell">{t('advice.partly')}</p>}
    {advice && !advice.room.ok && <p className="tell">{t(advice.room.reason === 'rules-missing' ? 'advice.noRules' : 'advice.unknown', { year })}</p>}
    <p>{t('advice.intro')}</p>
    {advice && <p>{t('advice.alone')}</p>}
    <p>{t('advice.legal')}</p>
    <ul className="options after"><li><a href={SOURCES.circular} target="_blank" rel="noreferrer"><span>{t('advice.legalLink')}</span><Icon name="right" size={18} /></a></li></ul>
  </Sheet>;
}

function Assumptions({ page, wanted, onWanted, onClose }: { page: TaxPage; wanted: string | null; onWanted: (v: string | null) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const show = useAmount();
  const { choices, choose } = useApp();
  const room = page.advice?.room;
  if (!room?.ok) return null;
  return <Sheet title={t('advice.assume')} onClose={onClose}>
    <NumberField label={t('advice.gain')} value={wanted ?? undefined} placeholder={f.field(room.value.toFixed(2))} onSave={onWanted} />
    <NumberField label={t('advice.spread')} percent value={choices.spread} placeholder="0" onSave={(v) => choose({ spread: v ?? undefined })} />
    <NumberField label={t('advice.fee')} value={choices.fee ?? ORDER_FEE} onSave={(v) => choose({ fee: v ?? undefined })} />
    <p>{t('advice.fieldsNote', { room: show(room.value) })} {!choices.spread && t('advice.noSpread')}</p>
  </Sheet>;
}

/** One holding: what to sell, what it avoids, and what it costs. */
function One({ row, page, onClose }: { row: Advice; page: TaxPage; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { choices, choose } = useApp();
  const p = row.plan;
  const lines: Line[] = p ? [
    line('rebuy.avoided', p.avoided), line('advice.tob', p.tobCost.neg()), ...present([line('advice.french', p.frenchTax.neg())]),
    ...present([line('advice.fees', p.fees.neg()), line('advice.spreadCost', p.spread.neg()), line('advice.carry', p.carryOverLost.neg())]),
  ] : [];
  return <Sheet title={row.name} onClose={onClose}>
    <p className="lead">{row.verdict ? t(`advice.verdict.${row.verdict}`) : <Missing reason={row.reason ?? 'other'} />}</p>
    {p && <>
      <ul className="sums">{lines.map((l) => <Item key={l.key} name={t(l.key)}><Money of={l.value} sign /></Item>)}<Total name={t('rebuy.net')} of={yes(p.net)} sign /></ul>
      <p><Trans i18nKey="advice.sell" components={[<Quantity key="s" of={p.shares} />, <Money key="a" of={p.amount} />, <Money key="g" of={p.gain} />]} /></p>
      <p>{t('advice.breakEven', { share: f.share(p.gainShare), needed: f.share(p.needed) })}</p>
      {p.heldBack.gt(0) && <p><Trans i18nKey="advice.heldBack" components={[<Money key="h" of={p.heldBack} />]} /></p>}
    </>}
    {!p && row.openGain.ok && <p><Trans i18nKey="advice.openGain" components={[<Money key="o" of={row.openGain} sign />]} /></p>}
    <label className="field"><span>{t('advice.rate')}</span>
      <select value={row.tob ?? ''} onChange={(e) => choose({ tob: { ...choices.tob, [row.isin]: e.target.value as TobKind } })}>
        {!row.tob && <option value="">{t('advice.rateUnknown')}</option>}
        {([['low', '0.0012'], ['stock', '0.0035'], ['high', '0.0132']] as const).map(([k, r]) => <option key={k} value={k}>{f.rate(dec(r))}</option>)}
      </select>
    </label>
    <ul className="options after"><li><a href={pageOf('holding', row.isin)}><span>{t('advice.see', { name: row.name, year: page.year })}</span><Icon name="right" size={18} /></a></li></ul>
  </Sheet>;
}
