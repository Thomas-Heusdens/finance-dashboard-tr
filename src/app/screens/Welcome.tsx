import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../data/store.tsx';
import { Icon, Mark } from '../look/parts.tsx';
import { OpenFile } from '../parts/shared.tsx';
import { LanguageSheet, languageName } from './Settings.tsx';

/** The first page: open a file, or look at the sample first. */
export function WelcomeScreen() {
  const { t, i18n } = useTranslation();
  const app = useApp();
  const [languages, setLanguages] = useState(false);
  return (
    <div className="n page deep bare intro">
      <main>
        <div className="top"><span className="grow" /><button type="button" className="quiet" aria-label={`${t('language')}: ${languageName(i18n.language)}`} onClick={() => setLanguages(true)}>{languageName(i18n.language)}<Icon name="down" size={16} /></button></div>
        {app.storageFailed && <p className="alert" role="alert">{t('welcome.storage')}</p>}
        <div className="hello">
          <Mark />
          <h1>{t('welcome.title')}</h1>
          <p>{t('welcome.text')}</p>
          <div className="chips">
            <OpenFile label={t('welcome.open')} />
            <button type="button" className="chip" onClick={() => app.showSample(true)}>{t('welcome.try')}</button>
          </div>
          <a className="link" href="#/settings/backup">{t('welcome.restore')}</a>
        </div>
        <p className="foot">{t('welcome.private')} {t('disclaimer')}</p>
      </main>
      {languages && <LanguageSheet onClose={() => setLanguages(false)} />}
    </div>
  );
}
