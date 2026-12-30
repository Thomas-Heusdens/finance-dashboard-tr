import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NEW_KEY, isLimitedKey, readRepo } from '../data/github.ts';
import { useApp } from '../data/store.tsx';
import { randomTopic } from '../data/watch.ts';
import { Go } from '../look/page.tsx';
import { Nav, Sheet, Top } from '../look/parts.tsx';
import { useFollowed } from '../parts/followed.ts';
import { useSend } from '../parts/send.tsx';
import type { Sending } from '../parts/send.tsx';
import { saveFile } from '../save.ts';

const GUIDE = 'https://github.com/Thomas-Heusdens/finance-dashboard-tr/tree/main/alerts#readme';

/** Does the phone have the newest rules? After a one-time setup, one tap sends them to the user's own private repo. */
export function PhoneScreen() {
  const { t } = useTranslation();
  const { connect } = useApp();
  const sending = useSend(useFollowed());
  const [sheet, setSheet] = useState<'connect' | 'repo' | 'hand' | 'setup' | 'inside' | null>(null);
  const { connection, status, text, taken } = sending;
  const close = () => setSheet(null);
  const download = () => { saveFile(text(), 'watchlist.json', 'application/json'); taken(); };
  return (
    <div className="n page deep">
      <Nav at="watch" />
      <main>
        <section className="hero">
          <Top back="#/watch" to={t('nav.watch')} />
          <div className="figures state">
            <h1 className="who">{t('watch.phone')}</h1>
            <p className="saying" role="status">{t(`watch.short.${connection || status !== 'never' ? status : 'none'}`)}</p>
            <p>{t(!connection ? 'watch.send.once' : status === 'same' ? 'watch.file.same' : 'watch.resend')}</p>
          </div>
          <div className="chips">{connection
            ? <button type="button" className={status === 'same' ? 'chip' : 'go'} disabled={sending.busy} onClick={() => void sending.send(connection)}>{t('watch.send.button')}</button>
            : <button type="button" className="go" onClick={() => setSheet('connect')}>{t('watch.send.setup')}</button>}</div>
          {sheet !== 'connect' && sending.message}
        </section>
        <section className="list">
          <ul className="links">
            {connection && <Go name={t('watch.send.repo')} count={connection.repo} onClick={() => setSheet('repo')} />}
            <Go name={t('watch.setup')} onClick={() => setSheet('setup')} />
            <Go name={t('watch.send.byHand')} onClick={() => setSheet('hand')} />
            <Go name={t('watch.inside')} onClick={() => setSheet('inside')} />
          </ul>
        </section>
      </main>
      {sheet === 'connect' ? <Sheet title={t('watch.send.setup')} onClose={close}><Connect sending={sending} onDone={close} /></Sheet>
        : sheet === 'repo' && connection ? <Sheet title={t('watch.send.repo')} onClose={close}>
          <p>{t('watch.send.to', { repo: connection.repo })} {t('watch.send.safety')}</p>
          <button type="button" className="chip stop" onClick={() => { connect(null); close(); }}>{t('watch.send.forget')}</button>
        </Sheet>
        : sheet === 'hand' ? <Sheet title={t('watch.send.byHand')} onClose={close}>
          <p>{t('watch.byHand')} {status === 'changed' && t('watch.file.changed')}</p>
          <div className="chips"><button type="button" className="chip" onClick={download}>{t('watch.download')}</button><Copy text={text} label={t('watch.copy')} after={taken} /></div>
        </Sheet>
        : sheet === 'setup' ? <Sheet title={t('watch.setup')} onClose={close}><Setup /></Sheet>
        : sheet === 'inside' && <Sheet title={t('watch.inside')} onClose={close}><p>{t('watch.insideText')}</p><p>{t('watch.ntfyText')}</p></Sheet>}
    </div>
  );
}

/** Copies text, and says so. */
function Copy({ text, label, after }: { text: () => string; label: string; after?: () => void }) {
  const { t } = useTranslation();
  const [done, setDone] = useState<boolean | null>(null);
  const copy = () => navigator.clipboard.writeText(text()).then(() => { setDone(true); after?.(); }, () => setDone(false));
  return <><button type="button" className="chip" onClick={() => void copy()}>{label}</button>{done !== null && <span role="status" className={done ? 'happened' : 'happened wrong'}>{t(done ? 'watch.copied' : 'watch.notCopied')}</span>}</>;
}

/** What has to be done once, on the phone and on GitHub. */
function Setup() {
  const { t } = useTranslation();
  const [topic, setTopic] = useState<string | null>(null);
  return <>
    <p>{t('watch.phoneText')}</p>
    <ol className="steps">
      <li>{t('watch.step.app')}</li>
      <li>{t('watch.step.topic')}
        {topic ? <>
          <code>{topic}</code>
          <div className="chips"><Copy text={() => topic} label={t('watch.copyTopic')} /><a className="chip" href={`ntfy://ntfy.sh/${topic}`}>{t('watch.openNtfy')}</a></div>
          <p>{t('watch.topicNote')}</p>
        </> : <div className="chips"><button type="button" className="chip" onClick={() => setTopic(randomTopic())}>{t('watch.makeTopic')}</button></div>}
      </li>
      <li>{t('watch.step.repo')}<div className="chips"><a className="chip" href={GUIDE} target="_blank" rel="noreferrer">{t('watch.guide')}</a></div></li>
      <li>{t('watch.step.file')}</li>
    </ol>
  </>;
}

/** The one-time setup. The sample shows the steps, but has nothing to fill in: it never goes to a real repo. */
function Connect({ sending: { send, busy, message }, onDone }: { sending: Sending; onDone: () => void }) {
  const { t } = useTranslation();
  const { connect, sample } = useApp();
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
    if (await send(connection)) { connect(connection); onDone(); }
  };
  return <>
    <p>{t('watch.send.what')}</p>
    <ol className="steps">
      <li><a className="away" href={NEW_KEY} target="_blank" rel="noreferrer">{t('watch.send.step.open')}</a> {t('watch.send.step.filled')}</li>
      <li>{t('watch.send.step.repo')}</li>
      <li>{t('watch.send.step.make')}</li>
      <li>{t('watch.send.step.paste')}</li>
    </ol>
    {sample ? <p className="tell">{t('watch.send.sample')}</p> : <form className="dates" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="wide">{t('watch.send.repo')}<input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="name/my-alerts" aria-invalid={wrong === 'repo'} value={repo} onChange={(e) => setRepo(e.target.value)} /></label>
      <label className="wide">{t('watch.send.key')}<input type="password" autoComplete="off" placeholder="github_pat_…" aria-invalid={wrong === 'key'} value={key} onChange={(e) => setKey(e.target.value)} /></label>
      {wrong && <p role="alert">{t(`watch.send.wrong.${wrong}`)}</p>}
      <button type="submit" className="go" disabled={busy}>{t('watch.send.connect')}</button>
    </form>}
    {message}
    <p>{t('watch.send.safety')}</p>
  </>;
}
