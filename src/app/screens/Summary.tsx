import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { incomeOf } from '../../tax/be/year.ts';
import type { Belgium } from '../../tax/be/index.ts';
import { sum } from '../../money.ts';
import { useApp } from '../data/store.tsx';
import { summaryCsv, taxPage } from '../data/tax.ts';
import { useLength } from '../look/page.tsx';
import { Nav, Top } from '../look/parts.tsx';
import { Money, Quantity, useFormats } from '../parts/shared.tsx';
import { saveFile } from '../save.ts';

/** One year for the tax return, on screen, on paper and as a CSV file. */
export function SummaryScreen({ tax, year }: { tax: Belgium; year: number }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { ledger, prices, today, choices, sample } = useApp();
  const page = useMemo(() => (ledger ? taxPage(ledger, prices, today, tax, choices, year) : null), [ledger, prices, today, tax, choices, year]);
  const size = useLength(page?.data.net ?? { ok: false, reason: 'other' }, true);
  if (!page) return null;
  const { data } = page;
  const download = () => saveFile(summaryCsv(data, t), `summary-${year}.csv`, 'text/csv;charset=utf-8');
  const lots = data.sales.flatMap((x) => (x.lots ?? []).map((lot, i) => ({ ...lot, key: `${x.sale.sell.id}:${i}`, sale: x.sale.sell })));
  const income = [...data.dividends, ...data.interest].sort((a, b) => a.at.localeCompare(b.at));
  const all = incomeOf(income);
  return (
    <div className="n page deep summary">
      <Nav at="plan" />
      <main>
        <section className="hero">
          <Top back={`#/tax/${year}`} to={t('nav.tax')} />
          <div className="figures">
            <h1 className="who">{t('summary.title', { year })}</h1>
            <p className="big" style={size}><Money of={data.net} sign tone /></p>
            <p className="gainline two"><span className="when">{t('summary.net', { year })}</span></p>
          </div>
          <div className="chips">
            <button type="button" className="go" onClick={() => print()}>{t('summary.print')}</button>
            <button type="button" className="chip" onClick={download}>{t('summary.download')}</button>
          </div>
        </section>
        <section className="list">
          <div className="holdings">
            <header><h2>{t('summary.sales')}</h2></header>
            {data.sales.length === 0 ? <p className="plain">{t('summary.noSales', { year })}</p> : <Table
              heads={['date', 'name', 'shares', 'proceeds', 'cost', 'gain', 'taxHeld']}
              rows={data.sales.map(({ sale: { sell }, cost, gain, withheld }) => ({
                key: sell.id, cells: [f.shortDate(sell.date), <>{sell.name}<small>{sell.isin}</small></>, <Quantity of={sell.shares} />,
                  <Money of={sell.amount} />, <Money of={cost} />, <Money of={gain} sign />, <Money of={withheld} />],
              }))}
              total={['', '', '', <Money of={sum(data.sales.map((x) => x.sale.sell.amount))} />, '', <Money of={data.net} sign />, <Money of={data.withheld} />]} />}
            <p className="remark">{t('summary.salesNote')}</p>
          </div>
          {lots.length > 0 && <div className="holdings">
            <header><h2>{t('summary.lots')}</h2></header>
            <Table heads={['sold', 'name', 'bought', 'shares', 'cost', 'proceeds', 'gain']} rows={lots.map((l) => ({
              key: l.key, cells: [f.shortDate(l.sale.date), l.sale.name, f.shortDate(l.date), <Quantity of={l.shares} />,
                <><Money of={l.cost} />{l.basis !== 'purchase' && <small>{t(`summary.basis.${l.basis}`)}</small>}</>, <Money of={l.proceeds} />, <Money of={l.gain} sign />],
            }))} />
          </div>}
          <div className="holdings">
            <header><h2>{t('summary.income')}</h2></header>
            {income.length === 0 ? <p className="plain">{t('summary.noIncome', { year })}</p> : <Table
              heads={['date', 'name', 'gross', 'tax', 'net']}
              rows={income.map((r) => {
                const one = incomeOf([r]);
                return { key: r.id, cells: [f.shortDate(r.date), r.kind === 'dividend' ? <>{r.name}<small>{t('tx.dividend')}</small></> : t('tx.interest'),
                  <Money of={one.gross} />, <Money of={one.tax} />, <Money of={one.net} />] };
              })}
              total={['', '', <Money of={all.gross} />, <Money of={all.tax} />, <Money of={all.net} />]} />}
            <p className="remark">{t('summary.incomeNote')}</p>
          </div>
          <p className="foot">{sample && <>{t('sample')}. </>}{t('summary.made', { date: f.date(today) })} <span className="screen">{t('summary.where')}</span><br />{t('rebuy.note')} {t('disclaimer')}</p>
        </section>
      </main>
    </div>
  );
}

const WORDS = ['date', 'name', 'sold', 'bought'];
/** A table on paper and on a wide screen. On a phone every row becomes a short list with its own labels. */
function Table({ heads, rows, total }: { heads: string[]; rows: { key: string; cells: ReactNode[] }[]; total?: ReactNode[] }) {
  const { t } = useTranslation();
  const label = (i: number) => t(`summary.csv.${heads[i]}`);
  const kind = (i: number) => (heads[i] === 'name' ? 'title' : WORDS.includes(heads[i] ?? '') ? undefined : 'number');
  return (
    <table className="records">
      <thead><tr>{heads.map((h, i) => <th key={h} scope="col" className={kind(i)}>{label(i)}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={heads[i]} data-label={label(i)} className={kind(i)}><div>{c}</div></td>)}</tr>)}</tbody>
      {total && <tfoot><tr>{total.map((c, i) => (i === 0 ? <th key={heads[i]} scope="row" className="title">{t('summary.total')}</th>
        : <td key={heads[i]} data-label={label(i)} className={kind(i)}>{c !== '' && <div>{c}</div>}</td>))}</tr></tfoot>}
    </table>
  );
}
