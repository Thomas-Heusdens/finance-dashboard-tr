import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SendError, sendWatchlist } from '../data/github.ts';
import type { Connection, SendProblem } from '../data/github.ts';
import { useApp } from '../data/store.tsx';
import type { Followed } from '../data/watch.ts';
import { useWatchFile } from './followed.ts';

/** Sends the rules to the user's own private repo, only after a tap, and says in plain words what happened. */
export function useSend(all: Followed[]) {
  const { t } = useTranslation();
  const { sample, github } = useApp();
  const file = useWatchFile(all);
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | SendProblem>('idle');
  const send = async (to: Connection): Promise<boolean> => {
    setState('busy');
    try { await sendWatchlist(to, file.text()); file.taken(); setState('sent'); return true; } catch (e) { setState(e instanceof SendError ? e.problem : 'other'); return false; }
  };
  const message = state === 'idle' ? null : state === 'busy' || state === 'sent' ? <p className="happened" role="status">{t(`watch.send.${state}`)}</p>
    : <p className="happened wrong" role="alert">{t(`watch.send.problem.${state}`)}</p>;
  return {
    ...file, send, busy: state === 'busy', message,
    /** Null until it is set up. The invented sample never goes to a real repo. */
    connection: sample ? null : github,
  };
}
export type Sending = ReturnType<typeof useSend>;
