import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackupError, readBackup, writeBackup } from '../data/backup.ts';
import type { Backup } from '../data/backup.ts';
import { loadBackup } from '../data/db.ts';
import { useApp } from '../data/store.tsx';
import { Sheet } from '../look/parts.tsx';
import { saveFile } from '../save.ts';
import { MAX_FILE_BYTES, useFormats } from './shared.tsx';

/** For when the rest of the app does not work: reads straight from the storage. */
export function BackupButton({ save, main = false }: { save?: () => Promise<void>; main?: boolean }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'saved' | 'failed' | null>(null);
  const run = save ?? (async () => saveFile(writeBackup(await loadBackup(), new Date().toISOString().slice(0, 10)), 'finance-dashboard-backup.json', 'application/json'));
  return <>
    <button type="button" className={main ? 'go' : 'chip'} onClick={() => run().then(() => setState('saved'), () => setState('failed'))}>{t('backup.save')}</button>
    {state && <p className={state === 'saved' ? 'happened' : 'happened wrong'} role={state === 'saved' ? 'status' : 'alert'}>{t(`backup.${state}`)}</p>}
  </>;
}

/** Save everything on this device in one file, or put it back. */
export function BackupSheet({ onClose }: { onClose: () => void }) {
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
    <Sheet title={t('backup.title')} onClose={onClose}>
      <p>{t('backup.text')} {app.backup.made ? t('backup.last', { date: f.date(app.backup.made) }) : app.has.any && t('backup.none')}</p>
      {found ? <>
        <p className="tell">{t('backup.found', { date: f.date(found.made), count: size(found) })} {app.has.any && t('backup.replaces', { count: app.has.txs })}</p>
        <div className="chips">
          <button type="button" className={app.has.any ? 'go final' : 'go'} disabled={busy} onClick={() => void restore(found)}>{t(app.has.any ? 'backup.replace' : 'backup.restoreNow')}</button>
          <button type="button" className="chip" disabled={busy} onClick={() => setFound(null)}>{t('options.cancel')}</button>
        </div>
      </> : <div className="chips">
        {app.has.any && <BackupButton save={app.saveBackup} main />}
        <label className={app.has.any ? 'chip' : 'go'}>{t('backup.restore')}<input type="file" className="sr" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>}
      {message && <p className={message.good ? 'happened' : 'happened wrong'} role={message.good ? 'status' : 'alert'}>{t(message.key)}</p>}
      <p>{t('backup.safe')}</p>
    </Sheet>
  );
}
