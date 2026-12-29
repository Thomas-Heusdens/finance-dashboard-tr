import { useContext, useId, useState, createContext } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Maybe, Tx } from '../../engine/types.ts';
import type { Decimal } from '../../money.ts';
import { NotATradeRepublicExport } from '../../import/parse.ts';
import { yes } from '../data/overview.ts';
import type { HoldingRow, Line } from '../data/overview.ts';
import { useApp } from '../data/store.tsx';
import { formats } from '../format.ts';
import type { Formats, Language } from '../format.ts';

export const Hidden = createContext(false);
export const DOTS = '€ ••••';
export function useFormats(): Formats {
  const { i18n } = useTranslation();
  return formats(i18n.language as Language);
}

/** The words "not available" with the reason. Never a made-up number. */
export function Missing({ reason }: { reason: string }) {
  const { t, i18n } = useTranslation();
  const key = i18n.exists(`reason.${reason}`) ? `reason.${reason}` : 'reason.other';
  return <span className="missing">{t('notAvailable')} <small>({t(key)})</small></span>;
}

const toneOf = (m: Maybe) => (!m.ok || m.value.toDecimalPlaces(2).isZero() ? '' : m.value.gt(0) ? 'gain' : 'loss');

function Dots({ text }: { text: string }) {
  const { t } = useTranslation();
  return <span className="money"><span aria-hidden="true">{text}</span><span className="sr">{t('hidden')}</span></span>;
}

/** An amount in euros. Hidden amounts are never in the page, only dots. */
export function Money({ of, sign = false, tone = false, whole = false }: { of: Maybe | Decimal; sign?: boolean; tone?: boolean; whole?: boolean }) {
  const f = useFormats();
  const hidden = useContext(Hidden);
  const m = 'ok' in of ? of : yes(of);
  if (!m.ok) return <Missing reason={m.reason} />;
  if (hidden) return <Dots text={DOTS} />;
  return <span className={`money ${tone ? toneOf(m) : ''}`}>{whole ? f.wholeEuro(m.value, sign) : sign ? f.signedEuro(m.value) : f.euro(m.value)}</span>;
}
export function Percent({ of, tone = false }: { of: Maybe; tone?: boolean }) {
  const f = useFormats();
  return of.ok ? <span className={`money ${tone ? toneOf(of) : ''}`}>{f.percent(of.value)}</span> : null;
}
/** The number of shares is hidden too: with a public price it would give the amount away. */
export function Quantity({ of }: { of: Decimal }) {
  const f = useFormats();
  return useContext(Hidden) ? <Dots text="••••" /> : <span className="money">{f.quantity(of)}</span>;
}
/** Same as Money, for inside a translated sentence. */
export function useAmount() {
  const f = useFormats();
  const hidden = useContext(Hidden);
  return (d: Decimal, sign = false) => (hidden ? DOTS : sign ? f.signedEuro(d) : f.euro(d));
}

export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}
export const Chevron = () => (
  <svg className="chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="M4 6.5 8 10.5 12 6.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A line of a sum. If it has parts, tapping it shows how it was calculated. */
export function SumLine({ line, sign, extra }: { line: Line; sign: boolean; extra?: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  const content = <><span className="label">{t(line.key)}{line.parts && <Chevron />}</span><Money of={line.value} sign={sign} />{extra}</>;
  if (!line.parts) return <li className={line.within ? 'line within' : 'line'}>{content}</li>;
  return (
    <li>
      <button type="button" className="line" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{content}</button>
      <div id={id} className="parts" hidden={!open}>
        <ul>{line.parts.map((p) => <li key={p.key}><span>{t(p.key)}</span><Money of={p.value} sign /></li>)}</ul>
        {line.note && <p>{t(line.note)}</p>}
      </div>
    </li>
  );
}
export function Result({ label, value, sign = false }: { label: string; value: Maybe; sign?: boolean }) {
  return <p className="line result"><span>{label}</span><Money of={value} sign={sign} tone={sign} /></p>;
}

export function Tags({ holding }: { holding: HoldingRow }) {
  const { t } = useTranslation();
  const { saveback, roundup, gift } = holding.bySource;
  return <>
    {saveback && <span className="tag">{t('tagSaveback')}</span>}
    {roundup && <span className="tag">{t('tagRoundup')}</span>}
    {gift && <span className="tag">{t('tagGift')}</span>}
    {holding.uncertain && <span className="tag">{t('tagCheck')}</span>}
  </>;
}

/** One line that says which transaction this is. */
export function TxName({ tx }: { tx: Tx }) {
  const { t } = useTranslation();
  const f = useFormats();
  const name = 'name' in tx && tx.name ? tx.name : t(`tx.${tx.kind}`);
  return <><b>{name}</b> {f.shortDate(tx.date)}, <Money of={tx.amount} sign /></>;
}

/** Far more than any export. Stops a video from being read as text. */
export const MAX_FILE_BYTES = 20_000_000;

export function OpenFile({ label, primary = false }: { label: string; primary?: boolean }) {
  const { t } = useTranslation();
  const app = useApp();
  const [error, setError] = useState<string | null>(null);
  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      if (file.size > MAX_FILE_BYTES) { setError('import.wrongFile'); return; }
      const text = await file.text();
      if (text.trimStart().startsWith('{')) { setError('import.isBackup'); return; }
      await app.importFile(text);
      location.hash = '#/';
    } catch (e) { setError(e instanceof NotATradeRepublicExport ? 'import.wrongFile' : 'import.failed'); }
  };
  return <>
    <label className={primary ? 'button primary' : 'button'}>
      {label}
      {/* No "accept" filter: Android often does not recognise a CSV file, and then greys it out. */}
      <input type="file" className="sr" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
    {error && <p className="error" role="alert">{t(error)}</p>}
  </>;
}
