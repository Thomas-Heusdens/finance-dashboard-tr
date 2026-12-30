import { useRef } from 'react';
import { initials } from '../data/home.ts';
import { pageOf } from '../pages.ts';
import { useSize } from './line.ts';

/** This far from its message, a quarter of the price, something hangs at the top. Always the same, so a height always means the same. */
const FAR = 0.25;

/** Something that hangs: `gap` is how far its price is from the next message, 0 when it needs a look already. */
export interface Hanging { isin: string; name: string; gap: number }

/**
 * Everything that is followed hangs on a thread. The lower it hangs, the closer its price is to the next message. Below the
 * dotted line it needs a look. The list under it says the same in words, so a screen reader skips this drawing.
 */
export function Threads({ of, onOpen }: { of: Hanging[]; onOpen: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const [size, side] = [height > 260 ? 52 : 44, 20];
  // Only as many as fit next to each other: the ones that are closest. They keep the order of the list.
  const room = Math.max(Math.floor((width - 2 * side) / (size + 5)), 1);
  const near = new Set([...of].sort((a, b) => a.gap - b.gap).slice(0, room));
  const shown = of.filter((x) => near.has(x));
  const line = height - size - 14;
  const [top, low] = [size / 2 + 14, line - size / 2 - 8];
  const step = Math.min((width - 2 * side) / shown.length, size * 2.4);
  const first = (width - step * (shown.length - 1)) / 2;
  const at = shown.map((x, i) => ({ ...x, left: first + step * i, y: x.gap > 0 ? low - (Math.min(x.gap / FAR, 1) * (low - top)) : line + size / 2 + 8 }));
  return <div ref={box} className="threads" aria-hidden="true">
    {width > 0 && <>
      <svg width={width} height={height}>
        <defs><linearGradient id="thread" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={low}><stop className="thread-a" /><stop offset="0.7" className="thread-b" /></linearGradient></defs>
        {at.map((x) => <path key={x.isin} stroke="url(#thread)" d={`M${x.left} 0L${x.left + 0.01} ${x.y - size / 2}`} />)}
        <path className="even" d={`M${side} ${line}H${width - side}`} />
      </svg>
      {at.map((x) => <a key={x.isin} className="code" data-low={x.gap === 0 || undefined} tabIndex={-1} href={pageOf('watch', x.isin)} title={x.name} onClick={onOpen} style={{ left: x.left, top: x.y, width: size, height: size }}>{initials(x.name)}</a>)}
    </>}
  </div>;
}
