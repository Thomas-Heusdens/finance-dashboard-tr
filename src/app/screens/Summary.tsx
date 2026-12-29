import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { incomeOf } from '../../tax/be/year.ts';
import { sum } from '../../money.ts';
import { useApp } from '../data/store.tsx';
import { summaryCsv, taxPage } from '../data/tax.ts';
import { Money, Quantity, useFormats } from '../parts/shared.tsx';

/** One year for the tax return, on screen, on paper and as a CSV file. */
export function SummaryScreen({ year }: { year: number }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { ledger, prices, today, tax, choices, sample } = useApp();
  const page = useMemo(() => (ledger && tax ? taxPage(ledger, prices, today, tax, choices, year) : null), [ledger, prices, today, tax, choices, year]);
  if (!page) return <main><h1 className="title">{t('summary.title', { year })}</h1><p className="lead">{t('tax.page.off')}</p></main>;
  const { data } = page;
  const download = () => {
    const url = URL.createObjectURL(new Blob([summaryCsv(data, t)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `summary-${year}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const lots = data.sales.flatMap((x) => (x.lots ?? []).map((lot, i) => ({ ...lot, key: `${x.sale.sell.id}:${i}`, sale: x.sale.sell })));
  const income = [...data.dividends, ...data.interest].sort((a, b) => a.at.localeCompare(b.at));
  const all = incomeOf(income);
  return (
    <main className="paper">
      <h1 className="title">{t('summary.title', { year })}</h1>
      <p className="note above">{sample && <>{t('sample')}. </>}{t('summary.made', { date: f.date(today) })}</p>
      <div className="buttons screen">
        <button type="button" className="button primary" onClick={() => print()}>{t('summary.print')}</button>
        <button type="button" className="button" onClick={download}>{t('summary.download')}</button>
      </div>
      <p className="note screen">{t('summary.where')}</p>

      <section>
        <h2>{t('summary.sales')}</h2>
        {data.sales.length === 0 ? <p>{t('summary.noSales', { year })}</p> : <Table
          heads={['date', 'name', 'shares', 'proceeds', 'cost', 'gain', 'taxHeld']}
          rows={data.sales.map(({ sale: { sell }, cost, gain, withheld }) => ({
            key: sell.id, cells: [f.shortDate(sell.date), <>{sell.name}<small>{sell.isin}</small></>, <Quantity of={sell.shares} />,
              <Money of={sell.amount} />, <Money of={cost} />, <Money of={gain} sign />, <Money of={withheld} />],
          }))}
          total={['', '', '', <Money of={sum(data.sales.map((x) => x.sale.sell.amount))} />, '', <Money of={data.net} sign />, <Money of={data.withheld} />]} />}
        <p className="note">{t('summary.salesNote')}</p>
      </section>

      {lots.length > 0 && <section>
        <h2>{t('summary.lots')}</h2>
        <Table heads={['sold', 'name', 'bought', 'shares', 'cost', 'proceeds', 'gain']} rows={lots.map((l) => ({
          key: l.key, cells: [f.shortDate(l.sale.date), l.sale.name, f.shortDate(l.date), <Quantity of={l.shares} />,
            <><Money of={l.cost} />{l.basis !== 'purchase' && <small>{t(`summary.basis.${l.basis}`)}</small>}</>, <Money of={l.proceeds} />, <Money of={l.gain} sign />],
        }))} />
      </section>}

      <section>
        <h2>{t('summary.income')}</h2>
        {income.length === 0 ? <p>{t('summary.noIncome', { year })}</p> : <Table
          heads={['date', 'name', 'gross', 'tax', 'net']}
          rows={income.map((r) => {
            const one = incomeOf([r]);
            return { key: r.id, cells: [f.shortDate(r.date), r.kind === 'dividend' ? <>{r.name}<small>{t('tx.dividend')}</small></> : t('tx.interest'),
              <Money of={one.gross} />, <Money of={one.tax} />, <Money of={one.net} />] };
          })}
          total={['', '', <Money of={all.gross} />, <Money of={all.tax} />, <Money of={all.net} />]} />}
        <p className="note">{t('summary.incomeNote')}</p>
      </section>
      <footer className="foot"><p>{t('rebuy.note')}</p><p>{t('disclaimer')}</p></footer>
    </main>
  );
}

const WORDS = ['date', 'name', 'sold', 'bought'];
/** A table on paper and on a wide screen. On a phone every row becomes a short list with its own labels. */
function Table({ heads, rows, total }: { heads: string[]; rows: { key: string; cells: ReactNode[] }[]; total?: ReactNode[] }) {
  const { t } = useTranslation();
  const label = (i: number) => t(`summary.csv.${heads[i]}`);
  const kind = (i: number) => (WORDS.includes(heads[i] ?? '') ? undefined : 'number');
  return (
    <table className="list">
      <thead><tr>{heads.map((h, i) => <th key={h} scope="col" className={kind(i)}>{label(i)}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={heads[i]} data-label={label(i)} className={kind(i)}><div>{c}</div></td>)}</tr>)}</tbody>
      {total && <tfoot><tr>{total.map((c, i) => (i === 0 ? <th key={heads[i]} scope="row">{t('summary.total')}</th>
        : <td key={heads[i]} data-label={label(i)} className={kind(i)}>{c !== '' && <div>{c}</div>}</td>))}</tr></tfoot>}
    </table>
  );
}
