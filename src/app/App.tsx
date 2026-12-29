import { Component, useEffect, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StoreProvider, useApp } from './data/store.tsx';
import { deleteEverything } from './data/db.ts';
import i18n from './i18n.ts';
import { forgetPages, isinOf } from './pages.ts';
import { BackupButton } from './parts/backup.tsx';
import { Hidden, Icon, useFormats } from './parts/shared.tsx';
import { FutureScreen } from './screens/Future.tsx';
import { HoldingScreen } from './screens/Holding.tsx';
import { OverviewScreen } from './screens/Overview.tsx';
import { QuestionsScreen } from './screens/Questions.tsx';
import { PlanScreen } from './screens/Plan.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { SummaryScreen } from './screens/Summary.tsx';
import { TaxScreen } from './screens/Tax.tsx';
import { WatchItemScreen, WatchScreen } from './screens/Watch.tsx';
import { WelcomeScreen } from './screens/Welcome.tsx';

const useHash = () => useSyncExternalStore((l) => { addEventListener('hashchange', l); return () => removeEventListener('hashchange', l); }, () => location.hash);

export const App = () => <Safety><StoreProvider><Frame /></StoreProvider></Safety>;

/** Instead of an empty page when something goes wrong: the data can still be saved. */
class Safety extends Component<{ children: ReactNode }, { failed: boolean; sure: boolean }> {
  override state = { failed: false, sure: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    if (!this.state.failed) return this.props.children;
    const t = i18n.t.bind(i18n);
    const again = () => { location.hash = '#/'; location.reload(); };
    return <main className="welcome">
      <h1>{t('crash.title')}</h1>
      <p className="lead">{t('crash.text')}</p>
      <div className="buttons"><button type="button" className="button primary" onClick={again}>{t('crash.again')}</button><BackupButton /></div>
      <p className="note">{t('crash.delete')}</p>
      <div className="buttons"><button type="button" className={this.state.sure ? 'button danger' : 'button'} onClick={() => { if (this.state.sure) void deleteEverything().then(() => { forgetPages(); again(); }); else this.setState({ sure: true }); }}>{t(this.state.sure ? 'options.deleteSure' : 'options.delete')}</button></div>
    </main>;
  }
}

function Frame() {
  const { t, i18n } = useTranslation();
  const app = useApp();
  const [, screen = '', id = ''] = useHash().split('/');
  const isin = isinOf(id);
  const hidden = app.settings.hidden ?? false;
  const { theme } = app.settings;
  useEffect(() => { document.documentElement.lang = i18n.language; }, [i18n.language]);
  useEffect(() => { if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme; }, [theme]);
  // A new page starts at the top; going back to the overview keeps the place.
  useEffect(() => { if (screen) scrollTo(0, 0); }, [screen, id]);

  if (!app.ready) return <main aria-busy="true"><p className="sr">{t('loading')}</p><div className="skeleton" /><div className="skeleton short" /></main>;
  const home = screen === '';
  /** The pages of the bar at the bottom. Every other page has a way back. */
  const main = ['', 'watch', 'plan', 'future', 'tax'].includes(screen) && !(screen === 'watch' && isin);
  const back = screen === 'summary' ? { to: '#/tax', name: t('nav.tax') } : screen === 'watch' ? { to: '#/watch', name: t('nav.watch') } : { to: '#/', name: t('back') };
  const content = screen === 'settings' ? <SettingsScreen />
    : !app.ledger ? <WelcomeScreen />
    : screen === 'holding' && isin ? <HoldingScreen key={id} isin={isin} />
    : screen === 'watch' ? (isin ? <WatchItemScreen key={id} isin={isin} /> : <WatchScreen key={String(app.sample)} />)
    : screen === 'plan' ? <PlanScreen key={String(app.sample)} />
    : screen === 'future' ? <FutureScreen key={String(app.sample)} />
    : screen === 'tax' ? <TaxScreen key={String(app.sample)} />
    : screen === 'summary' ? <SummaryScreen year={Number(id)} />
    : screen === 'questions' ? <QuestionsScreen /> : <OverviewScreen />;
  return (
    <Hidden value={hidden}>
      {(app.ledger || !home) && <header className="topbar">
        {main ? <span className="grow">{app.sample && t('sample')}</span>
          : <a className="back grow" href={back.to}><Icon><path d="M14.5 5.5 8 12l6.5 6.5" /></Icon>{back.name}</a>}
        {app.sample && main && <button type="button" className="text" onClick={() => app.showSample(false)}>{t('leaveSample')}</button>}
        <button type="button" className="icon" aria-pressed={hidden} aria-label={t('hide')} title={t(hidden ? 'show' : 'hide')} onClick={() => app.updateSettings({ hidden: !hidden })}>
          <Icon><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" />{hidden && <path d="M4 4 20 20" />}</Icon>
        </button>
        {screen !== 'settings' && <a className="icon" href="#/settings" aria-label={t('settings')} title={t('settings')}>
          <Icon><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Icon>
        </a>}
      </header>}
      <Notices />
      {content}
      {app.ledger && main && <Tabs screen={screen} tax={app.tax !== null} />}
    </Hidden>
  );
}

function Tabs({ screen, tax }: { screen: string; tax: boolean }) {
  const { t } = useTranslation();
  const tab = (to: string, name: string, icon: ReactNode) => (
    <a href={`#/${to}`} aria-current={screen === to ? 'page' : undefined}><Icon>{icon}</Icon>{t(name)}</a>
  );
  return (
    <nav className="tabs" aria-label={t('nav.label')}>
      {tab('', 'back', <path d="M4 19.5h16M4.5 15l4.5-5 4 3 6.5-7.5" />)}
      {tab('watch', 'nav.watch', <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15Z" /><path d="M10 20.5h4" /></>)}
      {tab('plan', 'nav.plan', <><path d="M12 4a8 8 0 1 0 8 8h-8Z" /><path d="M15.5 4.3a8 8 0 0 1 4.2 4.2h-4.2Z" /></>)}
      {tab('future', 'nav.future', <><path d="M4 19.5c7 0 12-4 16-14" /><path d="M4 19.5c7 0 12-2 16-6" /></>)}
      {tax && tab('tax', 'nav.tax', <><path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2Z" /><path d="M9 8.5h6M9 12.5h6" /></>)}
    </nav>
  );
}

function Notices() {
  const { t } = useTranslation();
  const f = useFormats();
  const app = useApp();
  const old = !app.sample && app.ledger && app.updated && (Date.parse(app.today) - Date.parse(app.updated.slice(0, 10))) / 86_400_000 > 6;
  return <>
    {app.storageFailed && <p className="notice wide" role="alert">{t('welcome.storage')}</p>}
    {app.priceState === 'failed' && !app.sample && <p className="notice wide" role="status">{t('prices.failed')}</p>}
    {old && app.updated && <p className="notice wide" role="status">{t('prices.old', { date: f.date(app.updated.slice(0, 10)) })}</p>}
  </>;
}
