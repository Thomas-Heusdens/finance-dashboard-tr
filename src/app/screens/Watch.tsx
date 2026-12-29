import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { highest } from '../../../alerts/src/rules.ts';
import { newsLink } from '../../../alerts/src/message.ts';
import { snapshot } from '../../engine/snapshot.ts';
import { dec } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import type { WatchRules } from '../data/db.ts';
import { NEW_KEY, SendError, isLimitedKey, readRepo, sendWatchlist } from '../data/github.ts';
import type { Connection, SendProblem } from '../data/github.ts';
import { useApp } from '../data/store.tsx';
import { bigDrop, follow, matches, randomTopic, watchlistFile } from '../data/watch.ts';
import type { Followed, Match, SearchData, State } from '../data/watch.ts';
import type { Language } from '../format.ts';
import { More, NumberField } from '../parts/forms.tsx';
import { Missing, Money, Percent, useAmount, useFormats } from '../parts/shared.tsx';
import { PriceSource } from './Overview.tsx';

const GUIDE = 'https://github.com/Thomas-Heusdens/finance-dashboard-tr/tree/main/alerts#readme';
const EXCHANGE = 'Tradegate';

export function useFollowed(): Followed[] {
  const { ledger, prices, today, tax, choices, closesOf } = useApp();
  const holdings = useMemo(() => (ledger ? snapshot(ledger, prices, today, tax).holdings : []), [ledger, prices, today, tax]);
  return useMemo(() => follow(choices, holdings, closesOf, today), [choices, holdings, closesOf, today]);
}

/** One sentence for something that needs a look. Never "buy now": a fall can have a good reason. */
function useStateText() {
  const { t } = useTranslation();
  const f = useFormats();
  return (s: State) => {
    if (s.type === 'reminder') return t('watch.state.reminder', { text: s.text || f.dayMonth(s.date) });
    if (s.type !== 'price') return t(`watch.state.${s.type}`, { date: f.dayMonth(s.date) });
    return t(`watch.state.${s.rule.kind === 'target' ? (s.rule.direction === 'up' ? 'up' : 'down') : s.rule.kind === 'below' ? 'below' : 'drop'}`);
  };
}

const changeFrom = (now: Decimal, before: Decimal) => ({ ok: true as const, value: now.div(before).minus(1) });

export function WatchScreen() {
  const { t } = useTranslation();
  const { sample } = useApp();
  const all = useFollowed();
  const look = all.filter((x) => x.states.length > 0).length;
  const watched = all.filter((x) => x.watched);
  const owned = all.filter((x) => x.holding && !x.watched);
  return (
    <main>
      <h1 className="title">{t('watch.title')}</h1>
      <p className="lead">{look > 0 ? t('watch.look', { count: look }) : t('watch.calm')}</p>
      <section>
        <h2>{t('watch.following')}</h2>
        {watched.length > 0 ? <Rows of={watched} /> : <p className="note above">{t('watch.empty')}</p>}
        <Search all={all} />
      </section>
      {owned.length > 0 && <section>
        <h2>{t('watch.owned')}</h2>
        <Rows of={owned} />
        <p className="note">{t('watch.ownedNote')}</p>
      </section>}
      <Phone all={all} />
      <footer className="foot"><p><PriceSource exchanges={[EXCHANGE]} sample={sample} /> {t('watch.differ')}</p><p>{t('disclaimer')}</p></footer>
    </main>
  );
}

function Rows({ of }: { of: Followed[] }) {
  const { t } = useTranslation();
  const say = useStateText();
  const { closesOf } = useApp();
  return (
    <ul className="rows">{of.map((x) => {
      const closes = closesOf(x.isin);
      const top = !x.watched && x.now && closes ? highest(closes, x.now.day) : null;
      const from = x.watched?.price ? dec(x.watched.price) : top?.price;
      return (
        <li key={x.isin}><a href={`#/watch/${x.isin}`}>
          <span className="name">{x.name}</span>
          <span className="amount">{x.now ? <Money of={x.now.price} /> : <Missing reason="price-missing" />}</span>
          <span className="meta wide">{x.now && from && <span><Percent of={changeFrom(x.now.price, from)} /> {t(x.watched ? 'watch.sinceAdded' : 'watch.fromHigh')}</span>}</span>
          <span className="meta wide">
            {x.states.map((s, i) => <span key={i} className="tag look">{say(s)}</span>)}
            {x.states.length === 0 && (x.rules.note?.trim() ? <span className="clip">{x.rules.note.trim()}</span> : t('watch.rules', { count: x.item.rules.length }))}
          </span>
        </a></li>
      );
    })}</ul>
  );
}

function Search({ all }: { all: Followed[] }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { choices, choose, loadSearch, watchPrices, today, sample } = useApp();
  const [text, setText] = useState('');
  const [data, setData] = useState<SearchData | 'loading' | 'failed' | null>(null);
  const load = () => {
    if (data && data !== 'failed') return;
    setData('loading');
    loadSearch().then(setData, () => setData('failed'));
  };
  const ready = data !== null && typeof data === 'object';
  const found = useMemo(() => (ready ? matches(data, text) : []), [ready, data, text]);
  const add = (m: Match) => {
    choose({ watch: [...(choices.watch ?? []), { isin: m.isin, name: m.name, added: today, price: m.price?.price.toFixed() ?? null }] });
    void watchPrices(m.isin);
    location.hash = `#/watch/${m.isin}`;
  };
  return (
    <div className="search">
      <label htmlFor="find">{t('watch.search')}</label>
      <input id="find" type="search" autoComplete="off" placeholder={t('watch.searchHint')} value={text} onFocus={load} onChange={(e) => { load(); setText(e.target.value); }} />
      {data === 'loading' && <p className="note" role="status">{t('loading')}</p>}
      {data === 'failed' && <p className="error" role="alert">{t('watch.searchFailed')}</p>}
      {ready && text.trim().length > 1 && (found.length === 0 ? <p className="note" role="status">{t('watch.notFound')}</p> : <>
        <ul className="rows">{found.map((m) => {
          const known = all.find((x) => x.isin === m.isin)?.watched;
          return (
            <li key={m.isin}>
              <span className="name">{m.name}</span>
              <span className="amount">{m.price ? <Money of={m.price.price} /> : <Missing reason="price-missing" />}</span>
              <span className="meta">{m.isin}{m.price && <span>{t('holding.priceOn', { exchange: sample ? t('sample') : EXCHANGE, date: f.shortDate(m.price.day) })}</span>}</span>
              {known ? <a className="change" href={`#/watch/${m.isin}`}>{t('watch.known')}</a>
                : <button type="button" className="button" aria-label={t('watch.addName', { name: m.name })} onClick={() => add(m)}>{t('watch.add')}</button>}
            </li>
          );
        })}</ul>
        <p className="note">{t('watch.searchNote')}</p>
      </>)}
    </div>
  );
}

/** Copies text, and says so. */
function Copy({ text, label, after }: { text: () => string; label: string; after?: () => void }) {
  const { t } = useTranslation();
  const [done, setDone] = useState<boolean | null>(null);
  const copy = () => navigator.clipboard.writeText(text()).then(() => { setDone(true); after?.(); }, () => setDone(false));
  return <><button type="button" className="button" onClick={() => void copy()}>{label}</button>{done !== null && <span role="status" className={done ? 'soft' : 'error'}>{t(done ? 'watch.copied' : 'watch.notCopied')}</span>}</>;
}

function Phone({ all }: { all: Followed[] }) {
  const { t, i18n } = useTranslation();
  const { choices, choose, today, sample, github } = useApp();
  const [topic, setTopic] = useState<string | null>(null);
  const file = watchlistFile(all, today, i18n.language as Language);
  const content = JSON.stringify([file.language, file.items]);
  const taken = () => choose({ watchFile: content });
  const status = choices.watchFile === undefined ? 'never' : choices.watchFile === content ? 'same' : 'changed';
  const text = () => `${JSON.stringify(file, null, 2)}\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'watchlist.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    taken();
  };
  const byHand = (main: boolean) => <div className="buttons">
    <button type="button" className={`button ${main && status !== 'same' ? 'primary' : ''}`} onClick={download}>{t('watch.download')}</button>
    <Copy text={text} label={t('watch.copy')} after={taken} />
  </div>;
  const sending = useSend(text, taken);
  // The invented sample never goes to a real repo.
  const canSend = !sample && github !== null;
  return (
    <section>
      <h2>{t('watch.phone')}</h2>
      <p className="note above">{t('watch.phoneText')}</p>
      <p className={status === 'changed' ? 'notice' : 'note above'} role="status">{t(`watch.file.${status}`)}</p>
      {canSend ? <><Send connection={github} sending={sending} main={status !== 'same'} /><More title={t('watch.send.byHand')}>{byHand(false)}</More></> : byHand(true)}
      {!sample && !github && <More title={t('watch.send.setup')}><Connect sending={sending} /></More>}
      <More title={t('watch.setup')}>
        <ol className="steps">
          <li>{t('watch.step.app')}</li>
          <li>{t('watch.step.topic')}
            {topic ? <>
              <code className="topic">{topic}</code>
              <span className="buttons"><Copy text={() => topic} label={t('watch.copyTopic')} /><a className="button" href={`ntfy://ntfy.sh/${topic}`}>{t('watch.openNtfy')}</a></span>
              <span className="note">{t('watch.topicNote')}</span>
            </> : <span className="buttons"><button type="button" className="button" onClick={() => setTopic(randomTopic())}>{t('watch.makeTopic')}</button></span>}
          </li>
          <li>{t('watch.step.repo')} <a href={GUIDE} target="_blank" rel="noreferrer">{t('watch.guide')}</a></li>
          <li>{t('watch.step.file')}</li>
        </ol>
      </More>
      <More title={t('watch.inside')}><p>{t('watch.insideText')}</p><p className="note">{t('watch.ntfyText')}</p></More>
    </section>
  );
}

/** Sends the file, and says in plain words what happened. */
function useSend(text: () => string, done: () => void) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | SendProblem>('idle');
  const send = async (connection: Connection): Promise<boolean> => {
    setState('busy');
    try { await sendWatchlist(connection, text()); done(); setState('sent'); return true; } catch (e) { setState(e instanceof SendError ? e.problem : 'other'); return false; }
  };
  const message = state === 'idle' ? null : state === 'busy' || state === 'sent' ? <p className="note" role="status">{t(`watch.send.${state}`)}</p>
    : <p className="error" role="alert">{t(`watch.send.problem.${state}`)}</p>;
  return { send, busy: state === 'busy', message };
}

type Sending = ReturnType<typeof useSend>;
function Send({ connection, sending: { send, busy, message }, main }: { connection: Connection; sending: Sending; main: boolean }) {
  const { t } = useTranslation();
  const { connect } = useApp();
  return <>
    <div className="buttons"><button type="button" className={`button ${main ? 'primary' : ''}`} disabled={busy} onClick={() => void send(connection)}>{t('watch.send.button')}</button></div>
    {message}
    <p className="note">{t('watch.send.to', { repo: connection.repo })} <button type="button" className="text" onClick={() => connect(null)}>{t('watch.send.forget')}</button></p>
  </>;
}

function Connect({ sending: { send, busy, message } }: { sending: Sending }) {
  const { t } = useTranslation();
  const { connect } = useApp();
  const [repo, setRepo] = useState('');
  const [key, setKey] = useState('');
  const [wrong, setWrong] = useState<'repo' | 'key' | null>(null);
  const save = async () => {
    const name = readRepo(repo);
    const problem = !name ? 'repo' : !isLimitedKey(key) ? 'key' : null;
    setWrong(problem);
    if (!name || problem) return;
    const connection = { repo: name, token: key.trim() };
    // Kept only after it has worked once.
    if (await send(connection)) connect(connection);
  };
  return <>
    <p>{t('watch.send.what')}</p>
    <ol className="steps">
      <li><a href={NEW_KEY} target="_blank" rel="noreferrer">{t('watch.send.step.open')}</a> {t('watch.send.step.filled')}</li>
      <li>{t('watch.send.step.repo')}</li>
      <li>{t('watch.send.step.make')}</li>
      <li>{t('watch.send.step.paste')}</li>
    </ol>
    <form className="connect" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="field wide">{t('watch.send.repo')}<input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="name/my-alerts" aria-invalid={wrong === 'repo'} value={repo} onChange={(e) => setRepo(e.target.value)} /></label>
      <label className="field wide">{t('watch.send.key')}<input type="password" autoComplete="off" placeholder="github_pat_…" aria-invalid={wrong === 'key'} value={key} onChange={(e) => setKey(e.target.value)} /></label>
      {wrong && <p className="error" role="alert">{t(`watch.send.wrong.${wrong}`)}</p>}
      <div className="buttons"><button type="submit" className="button primary" disabled={busy}>{t('watch.send.connect')}</button></div>
    </form>
    {message}
    <p className="note">{t('watch.send.safety')}</p>
  </>;
}

function DateField({ label, value, onSave }: { label: ReactNode; value: string | undefined; onSave: (day: string | undefined) => void }) {
  return <label className="field">{label}<input type="date" value={value ?? ''} max="2099-12-31" onChange={(e) => onSave(e.target.value || undefined)} /></label>;
}

export function WatchItemScreen({ isin }: { isin: string }) {
  const { t } = useTranslation();
  const f = useFormats();
  const amount = useAmount();
  const say = useStateText();
  const app = useApp();
  const x = useFollowed().find((i) => i.isin === isin);
  if (!x) return <main><h1>{t('holding.notFound')}</h1></main>;
  const { rules, watched, holding, now } = x;
  const change = (c: WatchRules) => app.choose({ rules: { ...app.choices.rules, [isin]: { ...rules, ...c } } });
  const closes = app.closesOf(isin);
  const top = now && closes ? highest(closes, now.day) : null;
  const trigger = (kind: string) => {
    const found = x.checks.find((c) => c.rule.kind === kind);
    return found ? <p className="note">{t(found.rule.kind === 'target' && found.rule.direction === 'up' ? 'watch.messageUp' : 'watch.message', { price: amount(found.checked.trigger) })}</p> : null;
  };
  const noteTitle = t(watched ? 'watch.note' : 'watch.ownNote');
  const remove = () => {
    // Rules of something owned stay, except the one that needs the day it was added.
    const { [isin]: mine, ...others } = app.choices.rules ?? {};
    const { drop: _, ...kept } = mine ?? {};
    app.choose({ watch: (app.choices.watch ?? []).filter((w) => w.isin !== isin), rules: holding ? { ...others, [isin]: kept } : others });
    location.hash = '#/watch';
  };
  return (
    <main>
      <h1 className="title">{x.name}</h1>
      {x.states.length > 0 && <div className="notice looks">
        {x.states.map((s, i) => <p key={i}><strong>{say(s)}</strong></p>)}
        {x.states.some((s) => s.type === 'price' && !(s.rule.kind === 'target' && s.rule.direction === 'up')) && <p>{t('watch.reason')}</p>}
      </div>}
      <section>
        <dl className="facts">
          <div><dt>{t('watch.lastClose')}{now && <small>{t('holding.priceOn', { exchange: app.sample ? t('sample') : EXCHANGE, date: f.shortDate(now.day) })}</small>}</dt><dd>{now ? <Money of={now.price} /> : <Missing reason="price-missing" />}</dd></div>
          {top && now && <div><dt>{t('watch.high')}<small>{f.shortDate(top.day)}</small></dt><dd><Money of={top.price} />{!top.price.eq(now.price) && <small><Percent of={changeFrom(now.price, top.price)} /></small>}</dd></div>}
          {watched && <div><dt>{t('watch.whenAdded')}<small>{f.shortDate(watched.added)}</small></dt><dd>{watched.price ? <><Money of={dec(watched.price)} />{now && <small><Percent of={changeFrom(now.price, dec(watched.price))} /></small>}</> : <Missing reason="price-missing" />}</dd></div>}
          {holding && <div><dt>{t('holding.average')}</dt><dd><Money of={holding.averagePrice} /></dd></div>}
        </dl>
        <p className="links"><a href={newsLink(x.name, isin)} target="_blank" rel="noreferrer">{t('watch.news')}</a>{holding && <a href={`#/holding/${isin}`}>{t('watch.myInvestment')}</a>}</p>
      </section>
      <section>
        <h2>{noteTitle}</h2>
        <label className="sr" htmlFor="note">{noteTitle}</label>
        <textarea id="note" rows={4} maxLength={1000} placeholder={t(watched ? 'watch.noteHint' : 'watch.ownNoteHint')} value={rules.note ?? ''} onChange={(e) => change({ note: e.target.value })} />
      </section>
      <section className="rules">
        <h2>{t('watch.tell')}</h2>
        {holding && <div>
          <label className="check"><input type="checkbox" checked={!rules.highOff} onChange={(e) => change({ highOff: !e.target.checked })} />{t('watch.rule.high')}</label>
          {!rules.highOff && <><NumberField label={t('watch.rule.highBy')} percent range={[1, 90]} value={rules.high} placeholder={bigDrop(holding.assetClass)} onSave={(v) => change({ high: v ?? undefined })} />{trigger('high')}</>}
        </div>}
        {holding && <div><NumberField label={t('watch.rule.below')} percent range={[1, 90]} value={rules.below} onSave={(v) => change({ below: v ?? undefined })} />{trigger('below')}</div>}
        {watched?.price && <div><NumberField label={t('watch.rule.drop')} percent range={[1, 90]} value={rules.drop} onSave={(v) => change({ drop: v ?? undefined })} />{trigger('since-added')}</div>}
        <div>
          <label className="field">{t('watch.rule.target')}<select value={rules.targetUp ? 'up' : 'down'} onChange={(e) => change({ targetUp: e.target.value === 'up' })}><option value="down">{t('watch.rule.falls')}</option><option value="up">{t('watch.rule.rises')}</option></select></label>
          <NumberField label={t('watch.rule.price')} value={rules.target} onSave={(v) => change({ target: v ?? undefined })} />
        </div>
        {/* A fund has no results. */}
        {(holding?.assetClass !== 'FUND' || rules.results) && <div>
          <DateField label={t('watch.rule.results')} value={rules.results} onSave={(v) => change({ results: v })} />
          <p className="note">{t('watch.rule.resultsNote')}</p>
        </div>}
        <div>
          <DateField label={t('watch.rule.reminder')} value={rules.remind} onSave={(v) => change({ remind: v })} />
          {rules.remind && <label className="field wide">{t('watch.rule.reminderText')}<input type="text" maxLength={300} value={rules.remindText ?? ''} onChange={(e) => change({ remindText: e.target.value })} /></label>}
        </div>
        <p className="note">{t('watch.again')} {t('watch.split')}</p>
      </section>
      {watched && <section>
        <label className="field wide">{t('watch.name')}<input type="text" maxLength={120} value={watched.name} onChange={(e) => app.choose({ watch: (app.choices.watch ?? []).map((w) => (w.isin === isin ? { ...w, name: e.target.value } : w)) })} /></label>
        <div className="buttons"><button type="button" className="button danger" onClick={remove}>{t('watch.remove')}</button></div>
      </section>}
      <footer className="foot"><p><PriceSource exchanges={[EXCHANGE]} sample={app.sample} /> {t('watch.differ')}</p><p>{t('disclaimer')}</p></footer>
    </main>
  );
}

/** On the overview: something needs a look. */
export function WatchBanner() {
  const { t } = useTranslation();
  const count = useFollowed().filter((x) => x.states.length > 0).length;
  return count > 0 ? <a className="notice ask" href="#/watch">{t('watch.look', { count })}</a> : null;
}
