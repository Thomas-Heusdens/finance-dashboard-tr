import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../data/store.tsx';
import { LANGUAGES } from '../format.ts';
import { useInstall } from '../install.ts';
import { BackupSection } from '../parts/backup.tsx';
import { OpenFile, useFormats } from '../parts/shared.tsx';

const NAMES = { en: 'English', fr: 'Français', nl: 'Nederlands' };

export function LanguagePicker() {
  const { t, i18n } = useTranslation();
  const { updateSettings } = useApp();
  return (
    <label className="field">{t('language')}
      <select value={i18n.language} onChange={(e) => updateSettings({ language: e.target.value })}>
        {LANGUAGES.map((l) => <option key={l} value={l} lang={l}>{NAMES[l]}</option>)}
      </select>
    </label>
  );
}

export function SettingsScreen() {
  const { t } = useTranslation();
  const f = useFormats();
  const app = useApp();
  const install = useInstall();
  const [sure, setSure] = useState(false);
  const theme = app.settings.theme ?? 'auto';
  return (
    <main>
      <h1 className="title">{t('options.title')}</h1>
      <section className="setting">
        <h2>{t('options.data')}</h2>
        {app.importedOn && !app.sample && <p className="note above">{t('importDate', { date: f.date(app.importedOn) })}</p>}
        <OpenFile label={t(app.importedOn && !app.sample ? 'options.import' : 'welcome.open')} primary />
        <p className="note">{t('options.importNote')}</p>
        <button type="button" className="button" onClick={() => { app.showSample(!app.sample); location.hash = '#/'; }}>{t(app.sample ? 'leaveSample' : 'options.sample')}</button>
      </section>
      {!app.sample && <BackupSection />}
      <section className="setting">
        <LanguagePicker />
        <label className="field">{t('options.theme')}
          <select value={theme} onChange={(e) => { const v = e.target.value; const { theme: _, ...rest } = app.settings; app.replaceSettings(v === 'auto' ? rest : { ...rest, theme: v as 'light' }); }}>
            <option value="auto">{t('options.themeAuto')}</option><option value="light">{t('options.themeLight')}</option><option value="dark">{t('options.themeDark')}</option>
          </select>
        </label>
      </section>
      {!app.sample && app.importedOn && <section className="setting">
        <h2>{t('options.prices')}</h2>
        {app.updated && <p className="note above">{t('prices.date', { date: f.date(app.updated.slice(0, 10)) })}</p>}
        <button type="button" className="button" disabled={app.priceState === 'loading'} onClick={() => void app.refreshPrices()}>{t('prices.refresh')}</button>
        <p className="note">{t('prices.hourly')}</p>
        {app.priceState !== 'idle' && <p className="note" role="status">{t(`prices.${app.priceState}`)}</p>}
      </section>}
      <section className="setting">
        <h2>{t('nav.tax')}</h2>
        <label className="check"><input type="checkbox" checked={!app.choices.taxOff} onChange={(e) => app.choose({ taxOff: !e.target.checked })} />{t('options.tax')}</label>
        <p className="note">{t('options.taxNote')}</p>
      </section>
      {!install.installed && <section className="setting">
        <h2>{t('options.install')}</h2>
        <p className="note above">{t('options.installNote')}</p>
        {install.ask && <button type="button" className="button" onClick={install.ask}>{t('options.installNow')}</button>}
      </section>}
      <section className="setting">
        <h2>{t('options.delete')}</h2>
        <p className="note above">{t('options.deleteNote')}</p>
        {sure
          ? <div className="buttons"><button type="button" className="button danger" onClick={() => void app.deleteEverything()}>{t('options.deleteSure')}</button>
            <button type="button" className="button" onClick={() => setSure(false)}>{t('options.cancel')}</button></div>
          : <button type="button" className="button" onClick={() => setSure(true)}>{t('options.delete')}</button>}
      </section>
      <footer className="foot">
        <p>{t('disclaimer')}</p>
        <p>Market data by Sparcero. <a href="https://github.com/Thomas-Heusdens/finance-dashboard-tr" rel="noreferrer">{t('options.code')}</a></p>
        <p><a href="./licences/code.txt">{t('options.licences')}</a></p>
      </footer>
    </main>
  );
}
