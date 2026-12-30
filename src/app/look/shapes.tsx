import { useId, useRef } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { initials } from '../data/home.ts';
import { arc, spread } from './arc.ts';
import { streams } from './flow.ts';
import { useSize } from './line.ts';

/** One part of a bar or a ring. `tone` 1 to 6 is its shade, from white to dark grey. */
export interface Piece { key: string; size: number; tone: number; /** For a screen reader: its name and amount. */ text: string }
interface Shape { pieces: Piece[]; at: string | null; onAt: (key: string | null) => void; name: string }

/**
 * A mouse picks the part under it. A tap keeps a part until the next tap. The arrow keys walk along the parts.
 * `find` gives the part at a place, also when the finger is a little beside it.
 */
function usePick({ pieces, at, onAt, name }: Shape, find: (x: number, y: number) => string | null) {
  const finger = useRef(false);
  const now = pieces.findIndex((p) => p.key === at);
  return {
    role: 'slider', tabIndex: 0, 'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': Math.max(pieces.length - 1, 0), 'aria-valuenow': Math.max(now, 0),
    'aria-valuetext': pieces[Math.max(now, 0)]?.text,
    onPointerDown: (e: PointerEvent) => { finger.current = e.pointerType !== 'mouse'; },
    onPointerMove: (e: PointerEvent) => { if (e.pointerType === 'mouse') onAt(find(e.clientX, e.clientY)); },
    onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse') onAt(null); },
    onClick: (e: { clientX: number; clientY: number }) => { if (!finger.current) return; const key = find(e.clientX, e.clientY); onAt(key === at ? null : key); },
    onBlur: () => onAt(null),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') onAt(null);
      const last = pieces.length - 1;
      const to = { ArrowRight: now + 1, ArrowDown: now + 1, ArrowLeft: now < 0 ? last : now - 1, ArrowUp: now < 0 ? last : now - 1, Home: 0, End: last }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      onAt(pieces[Math.min(Math.max(to, 0), last)]?.key ?? null);
    },
  } as const;
}

/** One bar. What added stands right of the mark at zero, what cost left of it. Without costs there is no mark. */
export function Bar({ less, more, ...rest }: Omit<Shape, 'pieces'> & { less: Piece[]; more: Piece[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [left, all] = [[...less].reverse(), [...less, ...more].reduce((a, p) => a + p.size, 0)];
  const pieces = [...left, ...more];
  const pick = usePick({ ...rest, pieces }, (x) => {
    const far = (el: Element) => { const b = el.getBoundingClientRect(); return Math.max(b.left - x, x - b.right, 0); };
    const near = [...(box.current?.querySelectorAll('[data-key]') ?? [])].sort((a, b) => far(a) - far(b))[0];
    return near?.getAttribute('data-key') ?? null;
  });
  const draw = (p: Piece) => <i key={p.key} className={`tone-${p.tone}`} data-key={p.key} data-picked={rest.at === p.key || undefined} style={{ flexGrow: all > 0 ? (p.size / all) * 100 : 1 }} />;
  return <div className="bar" {...pick}><div ref={box}>{left.map(draw)}{left.length > 0 && <b />}{more.map(draw)}</div></div>;
}

/** A thin ring with round ends, and the main number inside it. */
export function Ring({ children, ...shape }: Shape & { children: ReactNode }) {
  const { pieces, at } = shape;
  const box = useRef<HTMLDivElement>(null);
  const glow = useId();
  const { width } = useSize(box);
  const [thick, gap] = [width > 320 ? 18 : 14, 5];
  const r = Math.max(width / 2 - thick / 2 - 3, 1);
  const turn = 2 * Math.PI * r;
  const sizes = spread(pieces.map((p) => p.size), Math.min((thick + gap + 1) / turn, 1 / Math.max(pieces.length, 1)));
  const starts = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
  const pick = usePick(shape, (x, y) => {
    const b = box.current?.getBoundingClientRect();
    if (!b) return null;
    const [dx, dy] = [x - b.left - b.width / 2, y - b.top - b.height / 2];
    // The middle belongs to the number.
    if (Math.hypot(dx, dy) < r - 44) return null;
    const place = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1;
    return pieces[starts.findLastIndex((s) => s <= place)]?.key ?? null;
  });
  const inset = (thick + gap) / 2 / turn;
  const path = (i: number) => arc(width / 2, r, (starts[i] ?? 0) + inset, Math.max((starts[i] ?? 0) + (sizes[i] ?? 0) - inset, (starts[i] ?? 0) + inset + 0.0001));
  const found = pieces.findIndex((p) => p.key === at);
  const draw = (i: number, className: string, filter?: string) => (pieces.length === 1
    ? <circle key={className} className={className} cx={width / 2} cy={width / 2} r={r} strokeWidth={thick} filter={filter} />
    : <path key={`${className}${i}`} className={className} d={path(i)} strokeWidth={thick} filter={filter} />);
  return (
    <div ref={box} className="ring" {...pick}>
      {width > 0 && <svg width={width} height={width} aria-hidden="true">
        <defs><filter id={glow} filterUnits="userSpaceOnUse" x="-40" y="-40" width={width + 80} height={width + 80}><feGaussianBlur stdDeviation="12" /></filter></defs>
        {found >= 0 && draw(found, 'arc-glow', `url(#${glow})`)}
        {pieces.map((p, i) => draw(i, `arc tone-${p.tone}${p.key === at ? ' picked' : ''}`))}
      </svg>}
      <div className="middle">{children}</div>
    </div>
  );
}

/** The amount that is divided pours down into the funds: the wider the stream, the more a fund gets. */
export function Flow({ longest, ...shape }: Omit<Shape, 'pieces'> & { pieces: (Piece & { title: string; gets: ReactNode })[]; /** Characters of the longest amount: without room for it, the list has the amounts. */ longest: number }) {
  const { pieces, at } = shape;
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const { width, height } = useSize(box);
  const column = width / Math.max(pieces.length, 1);
  const size = Math.min(height > 260 ? 56 : 44, Math.max(column - 6, 14));
  const told = column >= longest * (height > 260 ? 9.5 : 8);
  const drop = height - size - (told ? 32 : 4);
  const lines = streams(pieces.map((p) => p.size), width, drop, Math.min(size * 1.7, width / 3), size, size / 2);
  const pick = usePick(shape, (x) => {
    const b = box.current?.getBoundingClientRect();
    return b ? pieces[Math.min(Math.max(Math.floor((x - b.left) / column), 0), pieces.length - 1)]?.key ?? null : null;
  });
  return <div ref={box} className="flow" {...pick}>
    {width > 0 && <>
      <svg width={width} height={height} aria-hidden="true">
        <defs>
          <filter id={`${id}g`} filterUnits="userSpaceOnUse" x="-40" y="-40" width={width + 80} height={height + 80}><feGaussianBlur stdDeviation="14" /></filter>
          {pieces.map((p) => <linearGradient key={p.key} id={id + p.key} className={`tone-${p.tone}`} data-picked={p.key === at || undefined} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={drop}><stop className="pour-a" /><stop offset="0.4" className="pour-b" /><stop offset="1" className="pour-c" /></linearGradient>)}
        </defs>
        <g className="pour-glow" filter={`url(#${id}g)`}>{lines.map((l, i) => l.path && <path key={pieces[i]?.key} d={l.path} />)}</g>
        {lines.map((l, i) => l.path && <path key={pieces[i]?.key} d={l.path} fill={`url(#${id}${pieces[i]?.key})`} />)}
      </svg>
      {pieces.map((p, i) => <span key={p.key} className={p.size > 0 ? `end-of tone-${p.tone}` : 'end-of none'} data-picked={p.key === at || undefined} aria-hidden="true" style={{ left: lines[i]?.x, top: drop, width: column }}>
        <span className="code" style={{ width: size, height: size }}>{size >= 28 && initials(p.title)}</span>{told && <span>{p.gets}</span>}
      </span>)}
    </>}
  </div>;
}

/** Half a ring that fills from the left. The main number stands under it. */
export function Arch({ children, ...shape }: Shape & { children: ReactNode }) {
  const { pieces, at } = shape;
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [thick, gap] = [width > 400 ? 24 : 18, 5];
  const r = Math.max(width / 2 - thick / 2, 1);
  const half = Math.PI * r;
  const sizes = spread(pieces.map((p) => p.size), Math.min((thick + gap + 1) / half, 1 / Math.max(pieces.length, 1)));
  const starts = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
  const pick = usePick(shape, (x, y) => {
    const b = box.current?.getBoundingClientRect();
    if (!b) return null;
    const [dx, dy] = [x - b.left - width / 2, b.top + width / 2 - y];
    // The middle belongs to the number.
    if (Math.hypot(dx, dy) < r - 40) return null;
    const place = 1 - Math.atan2(Math.max(dy, 0), dx) / Math.PI;
    return pieces[starts.findLastIndex((s) => s <= place)]?.key ?? null;
  });
  // From nine o'clock over the top to three o'clock.
  const turn = (place: number) => 0.75 + place / 2;
  const inset = (thick + gap) / 2 / half;
  const path = (i: number) => {
    const [from, to] = [(starts[i] ?? 0) + (i > 0 ? inset : 0), (starts[i] ?? 0) + (sizes[i] ?? 0) - (i < pieces.length - 1 ? inset : 0)];
    return arc(width / 2, r, turn(from), turn(Math.max(to, from + 0.0001)));
  };
  return <div className="arch">
    <div ref={box} className="over" {...pick}>
      {width > 0 && <svg width={width} height={width / 2 + thick / 2} aria-hidden="true">{pieces.map((p, i) => <path key={p.key} className={`arc tone-${p.tone}${p.key === at ? ' picked' : ''}`} d={path(i)} strokeWidth={thick} />)}</svg>}
    </div>
    <div className="under">{children}</div>
  </div>;
}
