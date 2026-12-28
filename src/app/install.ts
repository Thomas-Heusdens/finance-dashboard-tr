import { useSyncExternalStore } from 'react';

/** Chrome's own event to install the app. Other browsers use their menu. */
interface InstallEvent extends Event { prompt(): Promise<unknown> }
let waiting: InstallEvent | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallEvent | null) => { waiting = e; listeners.forEach((l) => l()); };
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); set(e as InstallEvent); });
addEventListener('appinstalled', () => set(null));

export function useInstall() {
  const event = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => waiting);
  return {
    installed: matchMedia('(display-mode: standalone)').matches,
    ask: event ? () => { void event.prompt(); set(null); } : null,
  };
}
