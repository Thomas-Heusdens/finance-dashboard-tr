import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../data/store.tsx';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One icon set: thin lines of one weight on a grid of 24. */
const PATHS = {
  home: <path d="M4 10.8 12 4l8 6.8V20h-5.2v-5.4H9.2V20H4Z" />,
  insights: <path d="M12 3.5v17M15 7.5h5M15 12h2.5M9 12H4M9 16.5H6.5" />,
  plan: <path d="M12 3.5V20M12 6c0 7-7 4.5-7 14M12 6c0 7 7 4.5 7 14" />,
  watch: <path d="M6.5 16.5V10.8a5.5 5.5 0 0 1 11 0v5.7l1.5 1.7H5ZM10 21h4" />,
  settings: <path d="M4 7.5h8.5M17 7.5h3M4 16.5h3M11.5 16.5H20M17 7.5a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0ZM11.5 16.5a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" />,
  eye: <path d="M2.8 12S6.2 6 12 6s9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6ZM14.6 12a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0Z" />,
  eyeOff: <path d="M2.8 12S6.2 6 12 6s9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6ZM14.6 12a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0ZM5 4.5l14 15" />,
  calendar: <path d="M4.5 6.5h15V20h-15ZM4.5 10.5h15M8.5 4v4M15.5 4v4" />,
  right: <path d="m9.5 6 6 6-6 6" />,
  left: <path d="m14.5 6-6 6 6 6" />,
  down: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  info: <path d="M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0ZM12 11v5M12 8v.1" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  out: <path d="M8 16 16.5 7.5M9.5 7h7.5v7.5" />,
  edit: <path d="m5 19 .9-3.9 9.7-9.7a1.9 1.9 0 0 1 2.7 0l.3.3a1.9 1.9 0 0 1 0 2.7l-9.7 9.7ZM13.8 7.2l3 3" />,
};
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg className="i" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
}

/** The drawing of the app icon: the line leaves break-even, the dotted line. The gap is the gain. */
export const Mark = () => (
  <svg className="sign" viewBox="3 6 26 18" fill="none" strokeLinecap="round" aria-hidden="true">
    <path className="base" d="M16.4 22h10.4" strokeDasharray=".01 3.45" /><path className="glow" d="M5.4 22c8.1 0 14.1-3.4 18.8-11.2" /><path className="rise" d="M5.4 22c8.1 0 14.1-3.4 18.8-11.2" /><circle className="halo" cx="24.4" cy="10.6" r="2.7" /><circle className="end-dot" cx="24.4" cy="10.6" r="1.3" />
  </svg>
);

/** Slides up from the bottom of a phone, and opens in the middle of a wide screen. */
export function Sheet({ title, onClose, tall = false, children }: { title: string; onClose: () => void; /** Always the same height, for a list that changes while typing. */ tall?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  // Closing the dialog itself gives the keyboard back to what opened it.
  const close = () => { setLeaving(true); setTimeout(() => { ref.current?.close(); onClose(); }, calm() ? 0 : 180); };
  return (
    <dialog ref={ref} className={tall ? 'sheet tall' : 'sheet'} data-leaving={leaving || undefined} aria-label={title}
      onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet-in">
        <header><h2>{title}</h2><button type="button" className="icon" aria-label={t('home.close')} onClick={close}><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

/** Counts from the old number to the new one when the period changes. The last step is always the exact number. */
export function useCount(target: number, id: string): number | null {
  const from = useRef(target);
  const [step, setStep] = useState<{ id: string; at: number | null }>({ id, at: null });
  useEffect(() => {
    if (from.current === target || calm()) { from.current = target; setStep({ id, at: null }); return; }
    const [start, begin] = [from.current, performance.now()];
    let frame = 0;
    const next = (now: number) => {
      const p = Math.min(Math.max((now - begin) / 240, 0), 1);
      from.current = p === 1 ? target : start + (target - start) * (1 - (1 - p) ** 3);
      setStep({ id, at: p === 1 ? null : from.current });
      if (p < 1) frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
  }, [target, id]);
  return step.id === id ? step.at : from.current;
}

const PAGES = [['home', ''], ['insights', 'insights'], ['plan', 'plan'], ['watch', 'watch']] as const;
export type PageName = (typeof PAGES)[number][0];

/** The four pages: a floating bar on a phone, on the left of a wide screen. */
export function Nav({ at }: { at: PageName | null }) {
  const { t } = useTranslation();
  return (
    <nav className="nav" aria-label={t('nav.label')}>
      {PAGES.map(([name, to]) => <a key={name} href={`#/${to}`} aria-current={at === name ? 'page' : undefined} title={t(`home.nav.${name}`)}><Icon name={name} /><span>{t(`home.nav.${name}`)}</span></a>)}
    </nav>
  );
}

/** Two or three views of one page. */
export function Views({ at, of }: { at: string; of: { to: string; name: string }[] }) {
  const { t } = useTranslation();
  return <nav className="views" aria-label={t('home.views')}>{of.map((v) => <a key={v.to} href={`#/${v.to}`} aria-current={v.to === at ? 'page' : undefined}>{v.name}</a>)}</nav>;
}

/** The two icons at the top right, and the way back on the left. */
export function Top({ back, to, here = false }: { back?: string; /** The name of the page behind the arrow. Home when it is not given. */ to?: string; /** On the settings page itself. */ here?: boolean }) {
  const { t } = useTranslation();
  const { settings, sample, updateSettings, showSample } = useApp();
  const hidden = settings.hidden ?? false;
  return (
    <div className="top">
      {back && <a className="icon up" href={back} aria-label={to ?? t('home.nav.home')} title={to ?? t('home.nav.home')}><Icon name="left" /></a>}
      <span className="grow">{sample && !back && <>{t('home.sample')}<button type="button" onClick={() => showSample(false)}>{t('leaveSample')}</button></>}</span>
      <span className="tools">
        <button type="button" className="icon" aria-pressed={hidden} aria-label={t('hide')} title={t(hidden ? 'show' : 'hide')} onClick={() => updateSettings({ hidden: !hidden })}><Icon name={hidden ? 'eyeOff' : 'eye'} /></button>
        {!here && <a className="icon" href="#/settings" aria-label={t('settings')} title={t('settings')}><Icon name="settings" /></a>}
      </span>
    </div>
  );
}
