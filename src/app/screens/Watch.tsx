import { useLayoutEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { yes } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import { gaps, matches, moveOf } from '../data/watch.ts';
import type { Followed, Match, SearchData } from '../data/watch.ts';
import { About, Code, Foot, Go, useAllTime } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top } from '../look/parts.tsx';
import { Threads } from '../look/threads.tsx';
import { pageOf } from '../pages.ts';
import { useFollowed, useStateText } from '../parts/followed.ts';
import { useSend } from '../parts/send.tsx';
import { Missing, Money, Percent, useFormats } from '../parts/shared.tsx';
import { WatchItem } from './WatchItem.tsx';

/** Where the list was before something opened, to come back to the same place. */
let place = 0;
const remember = () => { place = scrollY; };

/** Is there something to look at? On a wide screen, one security opens next to the same list. */
export function WatchScreen({ isin }: { isin: string | null }) {
  const { t } = useTranslation();
  const all = useFollowed();
  const data = useAllTime();
  const sending = useSend(all);
  const { connection, status } = sending;
  const [sheet, setSheet] = useState<'search' | 'owned' | 'threads' | 'about' | null>(null);
  useLayoutEffect(() => { if (!isin) { scrollTo(0, place); place = 0; } }, [isin]);
  if (!data) return null;
  const x = all.find((i) => i.isin === isin);
  const look = all.filter((i) => i.states.length > 0);
  const calm = all.filter((i) => i.states.length === 0);
  const [watched, owned] = [calm.filter((i) => i.watched), calm.filter((i) => !i.watched)];
  const close = () => setSheet(null);
  const hanging = gaps([...look, ...watched, ...owned]).map(({ x: { isin: key, name }, gap }) => ({ isin: key, name, gap }));
  return (
    <div className="n page" data-open={isin ? '' : undefined}>
      <Nav at="watch" />
      <main>
        <div className="pane">{x ? <WatchItem key={x.isin} x={x} />
          : isin ? <section className="hero"><Top back="#/watch" to={t('nav.watch')} /><p className="nothing">{t('holding.notFound')}</p></section>
          : <section className="hero">
            <Top />
            {status === 'changed' && !connection && <a className="notes" href="#/watch/phone"><span>{t('watch.resend')}</span><Icon name="right" size={16} /></a>}
            {hanging.length > 0 && <Threads of={hanging} onOpen={remember} />}
            <div className="figures">
              <h1 className="tally"><span className="big" style={{ '--n': 7 } as CSSProperties}>{look.length}</span> <span className="when">{t('watch.today')}{hanging.length > 0 && <button type="button" className="icon ask-why" aria-label={t('home.how')} onClick={() => setSheet('threads')}><Icon name="info" size={18} /></button>}</span></h1>
            </div>
            <div className="chips"><button type="button" className="chip" onClick={() => setSheet('search')}><Icon name="plus" size={18} />{t('watch.search')}</button>
              {/* One tap sends. Before the one-time setup, it opens that setup. Gone when the phone has the newest rules. */}
              {!connection && <a className="chip" href="#/watch/phone" onClick={remember}>{t('watch.send.button')}</a>}
              {connection && status !== 'same' && <button type="button" className="go" disabled={sending.busy} onClick={() => void sending.send(connection)}>{t('watch.send.button')}</button>}</div>
            {sending.message}
          </section>}</div>
        <section className="list">
          <Group title={t('home.notesTitle')} of={look} open={isin} told />
          {all.some((i) => i.watched) ? <Group title={t('watch.following')} of={watched} open={isin} from="added" aside={<span className="quiet">{t('watch.sinceAdded')}</span>} />
            : <div className="holdings"><header><h2>{t('watch.following')}</h2></header><p className="plain">{t('watch.empty')}</p></div>}
          <Group title={t('watch.owned')} of={owned} open={isin} from="high" aside={<button type="button" className="quiet" onClick={() => setSheet('owned')}>{t('watch.fromHigh')}<Icon name="info" size={16} /></button>} />
          <ul className="links"><Go name={t('watch.phone')} count={t(`watch.short.${connection || status !== 'never' ? status : 'none'}`)} href="#/watch/phone" onClick={remember} /></ul>
          <Foot data={data} onOpen={() => setSheet('about')} />
        </section>
      </main>
      {sheet === 'search' ? <Sheet title={t('watch.search')} onClose={close} tall><Search all={all} onDone={close} /></Sheet>
        : sheet === 'owned' ? <Sheet title={t('watch.owned')} onClose={close}><p>{t('watch.ownedNote')}</p></Sheet>
        : sheet === 'threads' ? <Sheet title={t('watch.threads')} onClose={close}><p>{t('watch.threadsNote')}</p></Sheet>
        : sheet === 'about' && <About data={data} more={t('watch.differ')} onClose={close} />}
    </div>
  );
}

function Group({ title, of, open, from, aside, told = false }: {
  title: string; of: Followed[]; open: string | null; /** What the percentages of this group are measured from. */ from?: 'added' | 'high'; aside?: ReactNode;
  /** Says why something needs a look. */ told?: boolean;
}) {
  const { t } = useTranslation();
  const say = useStateText();
  const { closesOf } = useApp();
  if (of.length === 0) return null;
  return <div className="holdings">
    <header><h2>{title}</h2>{aside}</header>
    <ul>{of.map((x) => {
      const move = moveOf(x, closesOf(x.isin));
      return <li key={x.isin}><a className={told ? 'row why' : 'row told'} href={pageOf('watch', x.isin)} aria-current={x.isin === open ? 'true' : undefined} onClick={remember}>
        <Code name={x.name} /><span className="name">{x.name}</span>
        <span className="eur">{x.now ? <Money of={x.now.price} /> : <Missing reason="price-missing" />}</span>
        {told ? <span className="made">{x.states.map((s, i) => <span key={i}>{say(s)}</span>)}{move && <span><Percent of={yes(move.share)} /> {t(move.from === 'added' ? 'watch.sinceAdded' : 'watch.fromHigh')}</span>}</span>
          : move && move.from === from && <span className="made"><Percent of={yes(move.share)} /></span>}
      </a></li>;
    })}</ul>
  </div>;
}

/** Finds a security in the published names. The typed text never leaves the device. */
function Search({ all, onDone }: { all: Followed[]; onDone: () => void }) {
  const { t } = useTranslation();
  const f = useFormats();
  const { choices, choose, loadSearch, watchPrices, today } = useApp();
  const [text, setText] = useState('');
  const [data, setData] = useState<SearchData | 'loading' | 'failed' | null>(null);
  const load = () => {
    if (data && data !== 'failed') return;
    setData('loading');
    loadSearch().then(setData, () => setData('failed'));
  };
  const ready = data !== null && typeof data === 'object';
  const found = useMemo(() => (ready ? matches(data, text) : []), [ready, data, text]);
  const open = (m: Match, known: boolean) => {
    if (!known) {
      choose({ watch: [...(choices.watch ?? []), { isin: m.isin, name: m.name, added: today, price: m.price?.price.toFixed() ?? null }] });
      void watchPrices(m.isin);
    }
    onDone();
    location.hash = pageOf('watch', m.isin);
  };
  return <>
    <label className="sr" htmlFor="find">{t('watch.search')}</label>
    {/* The field, not the close button, gets the keyboard when the sheet opens. */}
    <input id="find" ref={(e) => e?.setAttribute('autofocus', '')} type="search" autoComplete="off" placeholder={t('watch.searchHint')} value={text} onFocus={load} onChange={(e) => { load(); setText(e.target.value); }} />
    {data === 'loading' && <p role="status">{t('loading')}</p>}
    {data === 'failed' && <p className="wrong" role="alert">{t('watch.searchFailed')}</p>}
    {ready && text.trim().length > 1 && found.length === 0 && <p role="status">{t('watch.notFound')}</p>}
    {ready && text.trim().length > 1 && found.length > 0 && <ul className="options found">{found.map((m) => {
      const known = all.some((x) => x.isin === m.isin && x.watched);
      return <li key={m.isin}><button type="button" aria-label={known ? undefined : t('watch.addName', { name: m.name })} onClick={() => open(m, known)}>
        <span>{m.name}<small>{m.isin}{known && <> · {t('watch.known')}</>}</small></span>
        <span className="end">{m.price ? <><Money of={m.price.price} /><small>{f.dayMonth(m.price.day)}</small></> : <Missing reason="price-missing" />}</span>
        <Icon name={known ? 'right' : 'plus'} size={20} />
      </button></li>;
    })}</ul>}
    <p>{t('watch.searchNote')}</p>
  </>;
}
