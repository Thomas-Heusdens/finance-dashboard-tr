import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackupError, readBackup, writeBackup } from '../data/backup.ts';
import type { Backup } from '../data/backup.ts';
import { loadBackup } from '../data/db.ts';
import { useApp } from '../data/store.tsx';
import { saveFile } from '../save.ts';
import { MAX_FILE_BYTES, useFormats } from './shared.tsx';

/** For when the rest of the app does not work: reads straight from the storage. */
export function BackupButton({ save, primary = false }: { save?: () => Promise<void>; primary?: boolean }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'saved' | 'failed' | null>(null);
  const run = save ?? (async () => saveFile(writeBackup(await loadBackup(), new Date().toISOString().slice(0, 10)), 'finance-dashboard-backup.json', 'application/json'));
  return <>
    <button type="button" className={primary ? 'button primary' : 'button'} onClick={() => run().then(() => setState('saved'), () => setState('failed'))}>{t('backup.save')}</button>
    {state && <p className={state === 'saved' ? 'note' : 'error'} role={state === 'saved' ? 'status' : 'alert'}>{t(`backup.${state}`)}</p>}
  </>;
}

export function BackupSection() {
  const { t } = useTranslation();
  const f = useFormats();
  const app = useApp();
  const [found, setFound] = useState<Backup | null>(null);
  const [message, setMessage] = useState<{ key: string; good: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const open = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null); setFound(null);
    try {
      if (file.size > MAX_FILE_BYTES) throw new BackupError('other-file');
      setFound(readBackup(await file.text()));
    } catch (e) { setMessage({ key: `backup.problem.${e instanceof BackupError ? e.problem : 'damaged'}`, good: false }); }
  };
  const restore = async (b: Backup) => {
    setBusy(true);
    try { await app.restore(b); setFound(null); setMessage({ key: 'backup.restored', good: true }); } catch { setMessage({ key: 'backup.notRestored', good: false }); }
    setBusy(false);
  };
  const size = (b: Backup) => (b.import ? (JSON.parse(b.import.txs) as unknown[]).length : 0);
  return (
    <section className="setting" id="backup">
      <h2>{t('backup.title')}</h2>
      <p className="note above">{t('backup.text')} {app.backup.made ? t('backup.last', { date: f.date(app.backup.made) }) : app.has.any && t('backup.none')}</p>
      {found ? <div className="notice">
        <p>{t('backup.found', { date: f.date(found.made), count: size(found) })}</p>
        {app.has.any && <p>{t('backup.replaces', { count: app.has.txs })}</p>}
        <p className="buttons">
          <button type="button" className={app.has.any ? 'button danger' : 'button primary'} disabled={busy} onClick={() => void restore(found)}>{t(app.has.any ? 'backup.replace' : 'backup.restoreNow')}</button>
          <button type="button" className="button" disabled={busy} onClick={() => setFound(null)}>{t('options.cancel')}</button>
        </p>
      </div> : <div className="buttons">
        {app.has.any && <BackupButton save={app.saveBackup} primary={app.backup.due} />}
        <label className="button">{t('backup.restore')}<input type="file" className="sr" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>}
      {message && <p className={message.good ? 'note' : 'error'} role={message.good ? 'status' : 'alert'}>{t(message.key)}</p>}
      <p className="note">{t('backup.safe')}</p>
    </section>
  );
}
