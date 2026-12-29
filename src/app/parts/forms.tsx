import { useContext, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Decimal } from '../../money.ts';
import { readNumber } from '../data/prices.ts';
import { Chevron, DOTS, Hidden, useFormats } from './shared.tsx';

/** A number that is saved as soon as it is valid. With hidden amounts, euros are not in the page and can't be edited. */
export function NumberField({ label, value, onSave, unit = '€', percent = false, placeholder, range }: {
  label: ReactNode; value: string | undefined; onSave: (value: string | null) => void; unit?: string; percent?: boolean; placeholder?: string | undefined;
  /** Lowest and highest allowed number. A number of years must also be whole. */
  range?: [number, number];
}) {
  const { t } = useTranslation();
  const f = useFormats();
  const hidden = useContext(Hidden) && !percent && unit === '€';
  const [text, setText] = useState(value === undefined ? '' : f.field(value));
  const id = useId();
  const read = (typed: string) => {
    const number = readNumber(typed);
    if (number === null || !range) return number;
    const n = Number(number);
    return n >= range[0] && n <= range[1] && (percent || Number.isInteger(n)) ? number : null;
  };
  const wrong = text.trim() !== '' && read(text) === null;
  const change = (next: string) => {
    setText(next);
    if (next.trim() === '') { onSave(null); return; }
    const number = read(next);
    if (number !== null) onSave(number);
  };
  return (
    <div className="field">
      <label htmlFor={hidden ? undefined : id}>{label}</label>
      {hidden ? <span className="money"><span aria-hidden="true">{DOTS}</span><span className="sr">{t('hidden')}</span></span>
        : <span className="unit"><input id={id} inputMode="decimal" autoComplete="off" value={text} placeholder={placeholder} aria-invalid={wrong}
          aria-describedby={wrong ? `${id}-wrong` : undefined} onChange={(e) => change(e.target.value)} /><span>{percent ? '%' : unit}</span></span>}
      {wrong && <p id={`${id}-wrong`} className="error">{range ? t(percent ? 'numberRange' : 'wholeRange', { from: range[0], to: range[1] }) : t('numberWrong')}</p>}
    </div>
  );
}

/** Extra information that stays closed until it is wanted. */
export function More({ title, children }: { title: string; children: ReactNode }) {
  return <details className="more"><summary>{title}<Chevron /></summary><div>{children}</div></details>;
}

/** A share of a whole, with a mark at the target. The same numbers are always written next to it. */
export function ShareBar({ part, target, scale }: { part: Decimal | null; target: Decimal | null; scale: number }) {
  const x = (d: Decimal) => Math.min((d.toNumber() / scale) * 100, 100);
  return (
    <svg className="step share" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
      {part && <rect width={x(part)} y="0" height="8" className="part" />}
      {target && <line x1={Math.max(Math.min(x(target), 99.7), 0.3)} x2={Math.max(Math.min(x(target), 99.7), 0.3)} y1="0" y2="8" className="mark" />}
    </svg>
  );
}
