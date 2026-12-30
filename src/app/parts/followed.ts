import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { snapshot } from '../../engine/snapshot.ts';
import { useApp } from '../data/store.tsx';
import { follow, watchlistFile } from '../data/watch.ts';
import type { Followed, State } from '../data/watch.ts';
import type { Language } from '../format.ts';
import { useFormats } from './shared.tsx';

/** Everything that is followed or owned, with what needs a look today. */
export function useFollowed(): Followed[] {
  const { ledger, prices, today, tax, choices, closesOf } = useApp();
  const holdings = useMemo(() => (ledger ? snapshot(ledger, prices, today, tax).holdings : []), [ledger, prices, today, tax]);
  return useMemo(() => follow(choices, holdings, closesOf, today), [choices, holdings, closesOf, today]);
}

/** One sentence for something that needs a look. Never "buy now": a fall can have a good reason. */
export function useStateText() {
  const { t } = useTranslation();
  const f = useFormats();
  return (s: State) => {
    if (s.type === 'reminder') return t('watch.state.reminder', { text: s.text || f.dayMonth(s.date) });
    if (s.type !== 'price') return t(`watch.state.${s.type}`, { date: f.dayMonth(s.date) });
    return t(`watch.state.${s.rule.kind === 'target' ? (s.rule.direction === 'up' ? 'up' : 'down') : s.rule.kind === 'below' ? 'below' : 'drop'}`);
  };
}

/** The file for the phone, and whether the rules changed since it was last sent or downloaded. */
export function useWatchFile(all: Followed[]) {
  const { i18n } = useTranslation();
  const { choices, choose, today } = useApp();
  const file = watchlistFile(all, today, i18n.language as Language);
  const content = JSON.stringify([file.language, file.items]);
  const status: 'never' | 'same' | 'changed' = choices.watchFile === undefined ? 'never' : choices.watchFile === content ? 'same' : 'changed';
  return { status, text: () => `${JSON.stringify(file, null, 2)}\n`, taken: () => choose({ watchFile: content }) };
}
