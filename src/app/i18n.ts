import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { LANGUAGES } from './format.ts';
import type { Language } from './format.ts';
import en from './locales/en.json';
import fr from './locales/fr.json';
import nl from './locales/nl.json';

const wanted = navigator.languages.map((l) => l.slice(0, 2)).find((l): l is Language => (LANGUAGES as readonly string[]).includes(l));

await i18next.use(initReactI18next).init({
  lng: wanted ?? 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en }, fr: { translation: fr }, nl: { translation: nl } },
  interpolation: { escapeValue: false }, // React already escapes.
});
export default i18next;
