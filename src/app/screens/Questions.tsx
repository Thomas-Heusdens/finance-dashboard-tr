import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { snapshot } from '../../engine/snapshot.ts';
import type { Answers, Attention, RowMeaning, Tx } from '../../engine/types.ts';
import { dec } from '../../money.ts';
import { readPrice } from '../data/prices.ts';
import { useApp } from '../data/store.tsx';
import { Icon, Nav, Sheet, Top } from '../look/parts.tsx';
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

/** The words of a question. For a gift or Saveback, the purchases are the answers, so only the gift itself is shown with it. */
function useWords(byId: Map<string, Tx>) {
  const { t, i18n } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  return (item: Attention) => {
    const d = item.detail;
    const blanks = { ...d, ...(d.amount ? { amount: amount(dec(d.amount)) } : {}), ...(d.date ? { date: f.date(d.date) } : {}) };
    const about = item.code === 'saveback-match' || item.code === 'gift-match' ? item.txIds.slice(0, 1) : item.txIds;
    const help = `questions.help.${item.code}`;
    return { title: t(`questions.code.${item.code}`, blanks), help: i18n.exists(help) ? t(help, blanks) : null, about: about.flatMap((id) => byId.get(id) ?? []) };
  };
}

/** What does the app need to know? One question at a time in a sheet, and the answers that can be taken back. */
export function QuestionsScreen() {
  const { t } = useTranslation();
  const { ledger, prices, today, tax, answers, answer } = useApp();
  const attention = useMemo(() => (ledger ? snapshot(ledger, prices, today, tax).attention : []), [ledger, prices, today, tax]);
  const byId = useMemo(() => new Map((ledger?.txs ?? []).map((tx) => [tx.id, tx])), [ledger]);
  const words = useWords(byId);
  const [open, setOpen] = useState<string | null>(null);
  /** How many were answered since the panel opened, so the count goes on: 2 of 4, not 1 of 3. */
  const [answered, setAnswered] = useState(0);
  const show = (key: string | null) => { setAnswered(0); setOpen(key); };
  const option = (o: string) => t(`questions.option.${o}`);
  const given = [
    ...Object.entries(answers.rows ?? {}).map(([id, a]) => ({ group: 'rows' as const, key: id, id, text: option(a.as) })),
    ...Object.entries(answers.orders ?? {}).map(([id, a]) => ({ group: 'orders' as const, key: id, id, text: option(a) })),
    ...Object.entries(answers.gifts ?? {}).map(([id, a]) => ({ group: 'gifts' as const, key: id, id, text: a ? t('tx.buy') : option('none') })),
    ...Object.entries(answers.rebuys ?? {}).map(([key, a]) => ({ group: 'rebuys' as const, key, id: key.split('|')[0] ?? '', text: option(a ? 'yes' : 'no') })),
  ];
  const [asked, told] = [attention.filter((a) => a.options.length > 0), attention.filter((a) => a.options.length === 0)];
  const item = asked.find((a) => a.key === open);
  /** Saves the answer and goes on with the next question. */
  const reply = (a: Attention, o: string, value?: string) => {
    const i = asked.indexOf(a);
    setOpen((asked[i + 1] ?? asked[0])?.key === a.key ? null : (asked[i + 1] ?? asked[0])?.key ?? null);
    setAnswered((n) => n + 1);
    answer((old) => withAnswer(old, a, o, value));
  };
  return (
    <div className="n page deep">
      <Nav at={null} />
      <main>
        <section className="hero">
          <Top back="#/" />
          <div className="figures">
            {attention.length > 0 ? <h1 className="tally"><span className="big" style={{ '--n': 7 } as CSSProperties}>{attention.length}</span> <span className="when">{t('questions.left', { count: attention.length })}</span></h1>
              : <h1 className="saying">{t('questions.done')}</h1>}
          </div>
          {asked[0] && <div className="chips"><button type="button" className="go" onClick={() => show(asked[0]?.key ?? null)}>{t('questions.start')}</button></div>}
        </section>
        <section className="list">
          {asked.length > 0 && <div className="holdings">
            <header><h2>{t('questions.ask')}</h2></header>
            <ul className="links">{asked.map((a) => { const w = words(a); return <li key={a.key}><button type="button" onClick={() => show(a.key)}><span>{w.title}{w.about.map((tx) => <small key={tx.id}><TxName tx={tx} /></small>)}</span><Icon name="right" size={18} /></button></li>; })}</ul>
          </div>}
          {told.length > 0 && <div className="holdings">
            <header><h2>{t('questions.know')}</h2></header>
            <ul className="links">{told.map((a) => { const w = words(a); return <li key={a.key} className="told"><p>{w.title}{w.help && <small>{w.help}</small>}{w.about.map((tx) => <small key={tx.id}><TxName tx={tx} /></small>)}</p></li>; })}</ul>
          </div>}
          {given.length > 0 && <div className="holdings">
            <header><h2>{t('questions.answers')}</h2></header>
            <ul className="links">{given.map((g) => { const tx = byId.get(g.id); return <li key={`${g.group}:${g.key}`} className="told">
              <p>{g.text}{tx && <small><TxName tx={tx} /></small>}</p>
              <button type="button" className="link" onClick={() => answer((old) => ({ ...old, [g.group]: without(old[g.group], g.key) }))}>{t('questions.undo')}</button>
            </li>; })}</ul>
          </div>}
        </section>
      </main>
      {item && <Sheet title={asked.length + answered > 1 ? t('questions.of', { at: answered + 1, all: asked.length + answered }) : t('questions.ask')} onClose={() => show(null)}>
        <Question key={item.key} item={item} words={words(item)} byId={byId} onAnswer={(o, v) => reply(item, o, v)} />
      </Sheet>}
    </div>
  );
}

function Question({ item, words, byId, onAnswer }: { item: Attention; words: ReturnType<ReturnType<typeof useWords>>; byId: Map<string, Tx>; onAnswer: (option: string, value?: string) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState(false);
  const choose = (option: string) => {
    if (option !== 'gifted-shares') { onAnswer(option); return; }
    const euros = readPrice(value);
    setWrong(!euros);
    if (euros) onAnswer(option, euros);
  };
  return <div aria-live="polite">
    <p className="ask">{words.title}</p>
    {words.about.map((tx) => <p key={tx.id} className="tell"><TxName tx={tx} /></p>)}
    {words.help && <p>{words.help}</p>}
    {/* Shares received for free need their value on that day. */}
    {item.options.includes('gifted-shares') && <label className="field"><span>{t('questions.value')}</span><input inputMode="decimal" autoComplete="off" value={value} aria-invalid={wrong} onChange={(e) => setValue(e.target.value)} />{wrong && <span className="error" role="alert">{t('questions.valueWrong')}</span>}</label>}
    <ul className="options after">{item.options.map((o) => {
      const tx = byId.get(o);
      return <li key={o}><button type="button" onClick={() => choose(o)}><span>{tx ? <TxName tx={tx} /> : t(`questions.option.${o}`)}</span><Icon name="right" size={18} /></button></li>;
    })}</ul>
  </div>;
}
