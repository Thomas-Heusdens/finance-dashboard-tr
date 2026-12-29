import { useTranslation } from 'react-i18next';
import { useApp } from '../data/store.tsx';
import { OpenFile } from '../parts/shared.tsx';
import { LanguagePicker } from './Settings.tsx';

export function WelcomeScreen() {
  const { t } = useTranslation();
  const app = useApp();
  return (
    <main className="welcome">
      <h1>{t('welcome.title')}</h1>
      <p className="lead">{t('welcome.text')}</p>
      <div className="buttons">
        <OpenFile label={t('welcome.open')} primary />
        <button type="button" className="button" onClick={() => app.showSample(true)}>{t('welcome.try')}</button>
      </div>
      <p className="note">{t('welcome.private')} <a href="#/settings">{t('welcome.restore')}</a></p>
      <LanguagePicker />
      <footer className="foot"><p>{t('disclaimer')}</p></footer>
    </main>
  );
}
