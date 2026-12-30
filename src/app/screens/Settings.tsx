import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { snapshot } from '../../engine/snapshot.ts';
import { useApp } from '../data/store.tsx';
import { LANGUAGES } from '../format.ts';
import type { Language } from '../format.ts';
import { useInstall } from '../install.ts';
import { Go } from '../look/page.tsx';
import { Icon, Nav, Sheet, Top } from '../look/parts.tsx';
import { BackupSheet } from '../parts/backup.tsx';
import { useFollowed, useWatchFile } from '../parts/followed.ts';
import { OpenFile, useFormats } from '../parts/shared.tsx';

const NAMES: Record<Language, string> = { en: 'English', fr: 'Français', nl: 'Nederlands' };
export const languageName = (l: string) => NAMES[l as Language];
const THEMES = [['dark', 'options.themeDark'], ['light', 'options.themeLight'], ['auto', 'options.themeAuto']] as const;
const SHEETS = ['backup', 'language', 'theme', 'prices', 'install', 'delete'] as const;
type SheetName = (typeof SHEETS)[number];

/** Is my data up to date and safe? Below it, every setting as one row. An address such as #/settings/backup opens that sheet. */
export function SettingsScreen({ view }: { view: string }) {
  const { t, i18n } = useTranslation();
  const f = useFormats();
  const app = useApp();
  const install = useInstall();
  const { status } = useWatchFile(useFollowed());
  const [sheet, setSheet] = useState<SheetName | null>(() => SHEETS.find((s) => s === view) ?? null);
  const [checked, setChecked] = useState(false);
  const { ledger, prices, today, tax, answers, sample } = app;
  const open = useMemo(() => (ledger ? snapshot(ledger, prices, today, tax).attention.length : 0), [ledger, prices, today, tax]);
  const given = [answers.rows, answers.orders, answers.gifts, answers.rebuys].reduce((n, group) => n + Object.keys(group ?? {}).length, 0);
  const theme = app.settings.theme ?? 'dark';
  const own = !sample && app.importedOn;
  // Closing also takes the sheet out of the address, so the page does not open with it again.
  const close = () => { setSheet(null); setChecked(false); if (view) history.replaceState(null, '', '#/settings'); };
  return (
    <div className={ledger ? 'n page deep' : 'n page deep bare'}>
      {ledger && <Nav at={null} />}
      <main>
        <section className="hero">
          <Top back="#/" here />
          {app.storageFailed && <p className="alert" role="alert">{t('welcome.storage')}</p>}
          <div className="figures state">
            <h1 className="who">{t('options.title')}</h1>
            <p className="saying">{sample ? t('sample') : app.importedOn ? t('importDate', { date: f.date(app.importedOn) }) : t('options.nothing')}</p>
            {own && <p>{t('options.importNote')}</p>}
          </div>
          <div className="chips">
            <OpenFile label={t(own ? 'options.import' : 'welcome.open')} />
            {sample && <button type="button" className="chip" onClick={() => { app.showSample(false); location.hash = '#/'; }}>{t('options.leave')}</button>}
          </div>
        </section>
        <section className="list">
          <div className="holdings">
            <header><h2>{t('options.data')}</h2></header>
            <ul className="links">
              {!sample && <Go name={t('backup.title')} count={app.backup.made ? f.shortDate(app.backup.made) : t('options.never')} onClick={() => setSheet('backup')} />}
              {own && <Go name={t('options.prices')} count={app.priceState === 'failed' ? t('options.notUpdated') : app.updated ? f.shortDate(app.updated.slice(0, 10)) : undefined} onClick={() => setSheet('prices')} />}
              {open + given > 0 && <Go name={t('options.answers')} count={open > 0 ? t('options.open', { count: open }) : given} href="#/questions" />}
              {ledger && <Go name={t('watch.phone')} count={t(`watch.short.${(app.github && !sample) || status !== 'never' ? status : 'none'}`)} href="#/watch/phone" />}
              {!sample && <Go name={t('options.sample')} onClick={() => { app.showSample(true); location.hash = '#/'; }} />}
            </ul>
          </div>
          <div className="holdings">
            <header><h2>{t('options.app')}</h2></header>
            <ul className="links">
              <Go name={t('language')} count={languageName(i18n.language)} onClick={() => setSheet('language')} />
              <Go name={t('options.theme')} count={t(THEMES.find(([k]) => k === theme)?.[1] ?? 'options.themeDark')} onClick={() => setSheet('theme')} />
              <li><label className="toggle"><span>{t('options.tax')}<small>{t('options.taxNote')}</small></span>
                <input type="checkbox" role="switch" checked={!app.choices.taxOff} onChange={(e) => app.choose({ taxOff: !e.target.checked })} /></label></li>
              {!install.installed && <Go name={t('options.installNow')} onClick={() => setSheet('install')} />}
              <Go name={t('options.code')} href="https://github.com/Thomas-Heusdens/finance-dashboard-tr" out />
              <Go name={t('options.licences')} href="./licences/code.txt" out />
              <Go name={t('options.delete')} onClick={() => setSheet('delete')} />
            </ul>
          </div>
          <p className="foot">{t('disclaimer')} Market data by Sparcero.</p>
        </section>
      </main>
      {sheet === 'backup' ? <BackupSheet onClose={close} />
        : sheet === 'language' ? <LanguageSheet onClose={close} />
        : sheet === 'theme' ? <Sheet title={t('options.theme')} onClose={close}>
          <ul className="options">{THEMES.map(([k, name]) => <li key={k}><button type="button" aria-pressed={theme === k} onClick={() => { app.updateSettings({ theme: k }); close(); }}><span>{t(name)}</span>{theme === k && <Icon name="check" size={20} />}</button></li>)}</ul>
        </Sheet>
        : sheet === 'prices' ? <Sheet title={t('options.prices')} onClose={close}>
          <p>{app.updated && `${t('prices.date', { date: f.date(app.updated.slice(0, 10)) })}. `}{t('prices.hourly')}</p>
          <div className="chips"><button type="button" className="go" disabled={app.priceState === 'loading'} onClick={() => void app.refreshPrices().then(() => setChecked(true))}>{t('prices.refresh')}</button></div>
          <p className={app.priceState === 'failed' ? 'wrong' : undefined} role="status">{app.priceState !== 'idle' ? t(`prices.${app.priceState}`) : checked && app.updated && t('prices.checked')}</p>
        </Sheet>
        : sheet === 'install' ? <Sheet title={t('options.installNow')} onClose={close}>
          <p>{t('options.installNote')}</p>
          {install.ask && <div className="chips"><button type="button" className="go" onClick={install.ask}>{t('options.install')}</button></div>}
        </Sheet>
        : sheet === 'delete' && <Sheet title={t('options.delete')} onClose={close}>
          <p>{t('options.deleteNote')}</p>
          <div className="chips"><button type="button" className="go final" onClick={() => void app.deleteEverything()}>{t('options.deleteSure')}</button><button type="button" className="chip" onClick={close}>{t('options.cancel')}</button></div>
        </Sheet>}
    </div>
  );
}

export function LanguageSheet({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { updateSettings } = useApp();
  return <Sheet title={t('language')} onClose={onClose}>
    <ul className="options">{LANGUAGES.map((l) => <li key={l}><button type="button" lang={l} aria-pressed={i18n.language === l} onClick={() => { updateSettings({ language: l }); onClose(); }}><span>{NAMES[l]}</span>{i18n.language === l && <Icon name="check" size={20} />}</button></li>)}</ul>
  </Sheet>;
}
