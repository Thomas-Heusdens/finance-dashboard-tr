import { Component, useEffect, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StoreProvider, useApp } from './data/store.tsx';
import { deleteEverything } from './data/db.ts';
import i18n from './i18n.ts';
import { forgetPages, isinOf } from './pages.ts';
import { BackupButton } from './parts/backup.tsx';
import { Hidden } from './parts/shared.tsx';
import { FutureScreen } from './screens/Future.tsx';
import { HomeScreen } from './screens/Home.tsx';
import { InsightsScreen } from './screens/Insights.tsx';
import { PhoneScreen } from './screens/Phone.tsx';
import { QuestionsScreen } from './screens/Questions.tsx';
import { PlanScreen } from './screens/Plan.tsx';
import { RebuyScreen } from './screens/Rebuy.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { SummaryScreen } from './screens/Summary.tsx';
import { TaxScreen } from './screens/Tax.tsx';
import { WatchScreen } from './screens/Watch.tsx';
import { WelcomeScreen } from './screens/Welcome.tsx';
import { showTheme } from './theme.ts';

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
    const wipe = () => { if (this.state.sure) void deleteEverything().then(() => { forgetPages(); again(); }); else this.setState({ sure: true }); };
    return <div className="n page deep bare intro"><main>
      <div className="hello">
        <h1>{t('crash.title')}</h1>
        <p>{t('crash.text')}</p>
        <div className="chips"><button type="button" className="go" onClick={again}>{t('crash.again')}</button><BackupButton /></div>
      </div>
      <div className="foot"><p>{t('crash.delete')}</p><button type="button" className={this.state.sure ? 'go final' : 'link'} onClick={wipe}>{t(this.state.sure ? 'options.deleteSure' : 'options.delete')}</button></div>
    </main></div>;
  }
}

function Frame() {
  const { t, i18n } = useTranslation();
  const app = useApp();
  const [, screen = '', id = '', part = ''] = useHash().split('/');
  const isin = isinOf(id);
  const hidden = app.settings.hidden ?? false;
  const { theme } = app.settings;
  useEffect(() => { document.documentElement.lang = i18n.language; }, [i18n.language]);
  const { ready } = app;
  useEffect(() => { if (ready) showTheme(theme); }, [ready, theme]);
  // A new page starts at the top; going back to Home or the watchlist keeps the place.
  useEffect(() => { if (screen && (screen !== 'watch' || id)) scrollTo(0, 0); }, [screen, id, part]);

  if (!app.ready) return <div className="n page deep bare"><main aria-busy="true"><p className="sr">{t('loading')}</p><div className="wait" /></main></div>;
  const { ledger, tax, today } = app;
  const year = /^\d{4}$/.test(id) ? id : today.slice(0, 4);
  return <Hidden value={hidden} key={String(app.sample)}>{
    screen === 'settings' ? <SettingsScreen view={id} />
    : !ledger ? <WelcomeScreen />
    : screen === 'questions' ? <QuestionsScreen />
    : screen === 'insights' ? <InsightsScreen view={id} />
    : screen === 'plan' ? <PlanScreen />
    : screen === 'future' ? <FutureScreen />
    : screen === 'summary' && tax ? <SummaryScreen tax={tax} year={Number(year)} />
    : screen === 'tax' && part === 'rebuy' && tax ? <RebuyScreen tax={tax} year={Number(year)} />
    : screen === 'tax' || screen === 'summary' ? <TaxScreen year={year} />
    : screen === 'watch' ? (id === 'phone' ? <PhoneScreen /> : <WatchScreen isin={isin} />)
    // Every other address is Home, or a holding next to it.
    : <HomeScreen isin={screen === 'holding' ? isin : null} />
  }</Hidden>;
}
