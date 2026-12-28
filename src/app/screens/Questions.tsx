import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { snapshot } from '../../engine/snapshot.ts';
import type { Answers, Attention, RowMeaning, Tx } from '../../engine/types.ts';
import { dec } from '../../money.ts';
import { belgium } from '../../tax/be/index.ts';
import { readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { TxName, useAmount, useFormats } from '../parts/shared.tsx';

const without = (group: object | undefined, key: string) => Object.fromEntries(Object.entries(group ?? {}).filter(([k]) => k !== key));

/** Saves one answer. It is used again after every import. */
function withAnswer(old: Answers, a: Attention, option: string, value?: string): Answers {
  const id = a.txIds[0] ?? '';
  switch (a.code) {
    case 'unknown-row': return { ...old, rows: { ...old.rows, [id]: { as: option as RowMeaning, ...(value ? { value } : {}) } } };
    case 'order-source': return { ...old, orders: { ...old.orders, [id]: option as 'manual' } };
    case 'saveback-match': case 'gift-match': return { ...old, gifts: { ...old.gifts, [id]: option === 'none' ? null : option } };
    case 'rebuy': return { ...old, rebuys: { ...old.rebuys, [a.key]: option === 'yes' } };
    default: return old;
  }
}

export function QuestionsScreen() {
  const { t } = useTranslation();
  const { ledger, prices, today, answers, answer } = useApp();
  const attention = useMemo(() => (ledger ? snapshot(ledger, prices, today, belgium(prices)).attention : []), [ledger, prices, today]);
  const byId = useMemo(() => new Map((ledger?.txs ?? []).map((tx) => [tx.id, tx])), [ledger]);
  const option = (o: string) => t(`questions.option.${o}`);
  const given = [
    ...Object.entries(answers.rows ?? {}).map(([id, a]) => ({ group: 'rows' as const, key: id, id, text: option(a.as) })),
    ...Object.entries(answers.orders ?? {}).map(([id, a]) => ({ group: 'orders' as const, key: id, id, text: option(a) })),
    ...Object.entries(answers.gifts ?? {}).map(([id, a]) => ({ group: 'gifts' as const, key: id, id, text: a ? t('tx.buy') : option('none') })),
    ...Object.entries(answers.rebuys ?? {}).map(([key, a]) => ({ group: 'rebuys' as const, key, id: key.split('|')[0] ?? '', text: option(a ? 'yes' : 'no') })),
  ];
  return (
    <main>
      <h1 className="title">{t('questions.title')}</h1>
      {attention.length === 0 && <p className="lead">{t('questions.done')}</p>}
      {attention.map((a) => <Question key={a.key} item={a} byId={byId} onAnswer={(o, v) => answer((old) => withAnswer(old, a, o, v))} />)}
      {given.length > 0 && <section>
        <h2>{t('questions.answers')}</h2>
        <ul className="rows">{given.map((g) => {
          const tx = byId.get(g.id);
          return (
            <li key={`${g.group}:${g.key}`}>
              <span>{tx && <><TxName tx={tx} /><br /></>}{g.text}</span>
              <button type="button" className="text" onClick={() => answer((old) => ({ ...old, [g.group]: without(old[g.group], g.key) }))}>{t('questions.undo')}</button>
            </li>
          );
        })}</ul>
      </section>}
    </main>
  );
}

function Question({ item, byId, onAnswer }: { item: Attention; byId: Map<string, Tx>; onAnswer: (option: string, value?: string) => void }) {
  const { t, i18n } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState(false);
  const d = item.detail;
  const blanks = { ...d, ...(d.amount ? { amount: amount(dec(d.amount)) } : {}), ...(d.date ? { date: f.date(d.date) } : {}) };
  // For a gift or Saveback, the purchases are the answers, so only the gift itself is shown on top.
  const about = item.code === 'saveback-match' || item.code === 'gift-match' ? item.txIds.slice(0, 1) : item.txIds;
  const choose = (option: string) => {
    if (option !== 'gifted-shares') { onAnswer(option); return; }
    const euros = readPrice(value);
    setWrong(!euros);
    if (euros) onAnswer(option, euros);
  };
  return (
    <section className="question">
      <h2>{t(`questions.code.${item.code}`, blanks)}</h2>
      {about.length > 0 && <ul>{about.map((id) => { const tx = byId.get(id); return tx && <li key={id}><TxName tx={tx} /></li>; })}</ul>}
      {i18n.exists(`questions.help.${item.code}`) && <p className="note">{t(`questions.help.${item.code}`, blanks)}</p>}
      {item.options.includes('gifted-shares') && <p className="fields">
        <label>{t('questions.value')}<input inputMode="decimal" autoComplete="off" value={value} aria-invalid={wrong} onChange={(e) => setValue(e.target.value)} /></label></p>}
      {wrong && <p className="error" role="alert">{t('questions.valueWrong')}</p>}
      {item.options.length > 0 && <div className="buttons">
        {item.options.map((o) => {
          const tx = byId.get(o);
          return <button key={o} type="button" className="button" onClick={() => choose(o)}>{tx ? <span><TxName tx={tx} /></span> : t(`questions.option.${o}`)}</button>;
        })}
      </div>}
    </section>
  );
}
