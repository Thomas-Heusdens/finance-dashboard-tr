import { Decimal } from 'decimal.js';
import type { Alert } from './rules.ts';
import { TEXTS } from './texts.ts';
import type { Language, Texts } from './texts.ts';

export interface Message { title: string; message: string; click?: string; tags: string[] }

export function writer(language: Language) {
  const words = `${language}-BE`;
  // As in the app: English texts with Belgian numbers.
  const numbers = language === 'en' ? 'nl-BE' : words;
  const euro = new Intl.NumberFormat(numbers, { style: 'currency', currency: 'EUR', maximumFractionDigits: 4 });
  const percent = new Intl.NumberFormat(numbers, { style: 'percent', maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(words, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return {
    t: (key: keyof Texts, values: Record<string, string | number> = {}) => TEXTS[language][key].replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? '')),
    euro: (d: Decimal) => euro.format(d.toDecimalPlaces(d.gte(10) ? 2 : 4).toFixed() as `${number}`),
    percent: (d: Decimal) => percent.format(d.toFixed(4) as `${number}`),
    date: (day: string) => date.format(new Date(`${day}T00:00:00Z`)),
  };
}

/** A search for news, opened only when the message is tapped. */
export const newsLink = (name: string, isin: string) => `https://duckduckgo.com/?q=${encodeURIComponent(name || isin)}&ia=news&iar=news`;

/** One message for everything about one security. It never says to buy or sell. */
export function alertMessage({ item, now, findings, suddenly }: Alert, language: Language, today: string): Message {
  const { t, euro, percent, date } = writer(language);
  const { name } = item;
  const lines: string[] = [];
  let title = '';
  const head = (key: keyof Texts) => { title ||= t(key, { name }); };
  let fell = false;
  // The most important finding gives the title: prices first, then dates.
  for (const f of [...findings].sort((a, b) => Number(b.type === 'price') - Number(a.type === 'price'))) {
    if (f.type === 'price' && now) {
      const { rule, checked } = f;
      if (rule.kind === 'target') head(rule.direction === 'up' ? 'upTitle' : 'downTitle');
      else head(rule.kind === 'below' ? 'belowTitle' : 'dropTitle');
      if (rule.kind !== 'target' || rule.direction === 'down') fell = true;
      if (checked.reference) {
        lines.push(t(rule.kind === 'high' ? 'high' : 'sinceAdded', {
          percent: percent(new Decimal(1).minus(now.price.div(checked.reference.price))), reference: euro(checked.reference.price), since: date(checked.reference.day),
        }));
      } else lines.push(t(rule.kind === 'below' ? 'below' : 'target', { trigger: euro(checked.trigger) }));
    } else if (f.type === 'no-price') { head('noPriceTitle'); lines.push(t('noPrice')); }
    else if (f.type === 'reminder') { head('reminderTitle'); lines.push(`${f.text || t('note', { note: '' })} (${date(f.date)})`); }
    else if (f.type === 'results-soon' || f.type === 'results-due') {
      head('resultsTitle');
      lines.push(f.type === 'results-soon' ? t('resultsSoon', { date: date(f.date) }) : f.date === today ? t('resultsToday') : t('resultsPast', { date: date(f.date) }));
    }
  }
  const priced = now !== null && findings.some((f) => f.type === 'price');
  if (priced) lines.unshift(t('close', { price: euro(now.price), date: date(now.day) }));
  if (fell && suddenly) lines.push(t('split'));
  if (fell) lines.push(t('reason'));
  if (item.note) lines.push(t('note', { note: item.note }));
  lines.push(t('tap'));
  if (priced) lines.push(t('source'));
  return { title, message: lines.join('\n'), click: newsLink(name, item.isin), tags: [fell ? 'chart_with_downwards_trend' : 'calendar'] };
}
