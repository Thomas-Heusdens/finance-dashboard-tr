import { useContext, useState, createContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { Maybe, Tx } from '../../engine/types.ts';
import type { Decimal } from '../../money.ts';
import { NotATradeRepublicExport } from '../../import/parse.ts';
import { yes } from '../data/overview.ts';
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

const toneOf = (m: Maybe, digits = 2) => (!m.ok || m.value.toDecimalPlaces(digits).isZero() ? '' : m.value.gt(0) ? 'gain' : 'loss');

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
  return of.ok ? <span className={`money ${tone ? toneOf(of, 3) : ''}`}>{f.percent(of.value)}</span> : null;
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

/** Where the prices come from: the exchange and Sparcero, or the invented sample. */
export function PriceSource({ exchanges, sample }: { exchanges: string[]; sample: boolean }) {
  const { t } = useTranslation();
  if (sample) return <>{t('prices.sample')}</>;
  const published = exchanges.filter((e) => e !== 'typed');
  return published.length > 0 ? <>{t('prices.source', { exchange: published.join(', ') })}</> : null;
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

export function OpenFile({ label }: { label: string }) {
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
    <label className="go">
      {label}
      {/* No "accept" filter: Android often does not recognise a CSV file, and then greys it out. */}
      <input type="file" className="sr" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
    {error && <p className="happened wrong" role="alert">{t(error)}</p>}
  </>;
}
