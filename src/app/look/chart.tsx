import { useId, useMemo, useRef } from 'react';
import type { Decimal } from '../../money.ts';
import { fewer } from '../data/home.ts';
import type { ChartPoint } from '../data/home.ts';
import { curve } from './curve.ts';
import type { Dot } from './curve.ts';
import { useMorph, useSize, useSlide } from './line.ts';
import type { Heights } from './line.ts';

export interface Mark { day: string; price: Decimal; kind: 'buy' | 'sell' }

function shapeOf(points: ChartPoint[], marks: Mark[]): { value: Heights; even: Heights; height: (d: Decimal) => number } {
  const value = points.map((p) => p.value?.toNumber() ?? null);
  const even = points.map((p) => p.even?.toNumber() ?? null);
  const known = [...value, ...even, ...marks.map((m) => m.price.toNumber())].filter((n) => n !== null);
  const [low, high] = [Math.min(...known), Math.max(...known)];
  // A quiet week must look quiet: a change of less than 2% never fills the whole chart.
  const span = Math.max(high - low, Math.abs(high) * 0.02, 0.01);
  const at = (n: number) => (n - (low + high) / 2) / span + 0.5;
  const all = (line: Heights) => line.map((n) => (n === null ? null : at(n)));
  return { value: all(value), even: all(even), height: (d) => at(d.toNumber()) };
}

/** Space for each close, in pixels. With less, the rounded corners and the finger have no room. */
const ROOM = 6;

/**
 * One line of real closes with a dotted line to compare it with: break-even, or the average price paid. A long period shows
 * the last close of each week. `at` is the chosen day.
 */
export function Chart({ points: all, marks = [], id, at, onAt, name, text }: {
  points: ChartPoint[]; marks?: Mark[]; id: string; at: string | null; onAt: (day: string | null) => void; name: string; text: (p: ChartPoint) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const points = useMemo(() => fewer(all, Math.max(Math.floor((width || 390) / ROOM), 20), new Set(marks.map((m) => m.day))), [all, marks, width]);
  const target = useMemo(() => shapeOf(points, marks), [points, marks]);
  const { lines: [value = [], even = []], moving } = useMorph([target.value, target.even], id);
  const clip = useId();
  const count = points.length;
  const wide = width > 640;
  // On a phone the line comes in from the edge of the screen. A few closes, or a purchase on the first day, are dots that need room.
  const right = wide ? 48 : 28;
  const left = count <= 10 || (!wide && marks.some((m) => m.day === points[0]?.day)) ? right : wide ? 16 : 0;
  const inner = width - left - right;
  const x = (i: number) => (count === 1 ? width / 2 : left + (i / (count - 1)) * inner);
  const y = (h: number) => 16 + (1 - h) * (height - 16 - Math.min(44, height * 0.2));

  const found = points.findIndex((p) => p.day === at);
  const chosen = found < 0 ? null : found;
  const slide = useSlide({ box, count, left, inner, chosen, onPick: (i) => onAt(i === null ? null : points[i]?.day ?? null) });

  /** The pieces of a line. A missing price leaves a gap. */
  const pieces = (line: Heights) => line.reduce<Dot[][]>((parts, h, i) => {
    if (h === null) return parts.at(-1)?.length ? [...parts, []] : parts;
    const last = parts.at(-1);
    if (last) last.push({ x: x(i), y: y(h) }); else parts.push([{ x: x(i), y: y(h) }]);
    return parts;
  }, []).filter((p) => p.length > 0);
  const lines = pieces(value);
  const drawn = lines.map(curve).join('');
  const floor = lines.map((p) => (p.length > 1 ? `${curve(p)}V${height}H${(p[0]?.x ?? 0).toFixed(1)}Z` : '')).join('');
  const level = pieces(even);
  const [first, end] = [level[0]?.[0], level.at(-1)?.at(-1)];
  // The dotted line always runs from edge to edge.
  const dotted = first && end ? `M0 ${first.y.toFixed(1)}L${level.map(curve).join('').slice(1)}H${width}` : '';
  const top = Math.min(...lines.flat().map((d) => d.y), height);
  const last = value.findLastIndex((h) => h !== null);
  const [now, picked] = [value[last] ?? null, chosen === null ? null : value[chosen] ?? null];
  const pickedEven = chosen === null ? null : even[chosen] ?? null;
  const shown = points[chosen ?? count - 1];

  return (
    <div ref={box} className="chart" role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={chosen ?? count - 1} aria-valuetext={shown && text(shown)} {...slide}>
      {width > 0 && height > 0 && <svg width={width} height={height} aria-hidden="true">
        <defs>
          <linearGradient id={`${clip}f`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top} y2={height}><stop className="fill-a" offset="0" /><stop className="fill-b" offset="0.55" /><stop className="fill-c" offset="1" /></linearGradient>
          <filter id={`${clip}g`} filterUnits="userSpaceOnUse" x="-40" y="-40" width={width + 80} height={height + 80}><feGaussianBlur stdDeviation="9" /></filter>
          <linearGradient id={`${clip}h`} gradientUnits="userSpaceOnUse" x1={x(0)} x2={x(Math.max(last, 1))} y1="0" y2="0"><stop offset="0" stopColor="#fff" stopOpacity={left ? 0 : 1} /><stop offset="0.16" stopColor="#fff" /><stop offset="0.8" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity={chosen === null ? 0 : 1} /></linearGradient>
          <mask id={`${clip}m`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}><rect width={width} height={height} fill={`url(#${clip}h)`} /></mask>
          <clipPath id={clip}><rect x="-40" y="-40" height={height + 80} width={chosen === null ? width + 80 : x(chosen) + 40} /></clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <path d={floor} fill={`url(#${clip}f)`} mask={`url(#${clip}m)`} />
          <path className="shine" d={drawn} filter={`url(#${clip}g)`} />
        </g>
        <path className="even" d={dotted} />
        {chosen !== null && <path className="line rest" d={drawn} />}
        <path className="line" d={drawn} clipPath={`url(#${clip})`} />
        {count > 1 && count <= 10 && value.map((h, i) => h !== null && <circle key={i} className="close" cx={x(i)} cy={y(h)} r="3.5" />)}
        {!moving && marks.map((m, i) => {
          const place = points.findLastIndex((p) => p.day <= m.day);
          return place < 0 ? null : <circle key={i} className={`mark ${m.kind}`} cx={x(place)} cy={y(target.height(m.price))} r={marks.length > 12 ? 3 : 4} />;
        })}
        {now !== null && chosen === null && <><circle className="halo" cx={x(last)} cy={y(now)} r="13" /><circle className="now" cx={x(last)} cy={y(now)} r="5" /></>}
        {chosen !== null && <g>
          <line className="cross" x1={x(chosen)} x2={x(chosen)} y1="2" y2={height - 2} />
          {pickedEven !== null && <circle className="at-even" cx={x(chosen)} cy={y(pickedEven)} r="3" />}
          {picked !== null && <circle className="now" cx={x(chosen)} cy={y(picked)} r="5.5" />}
        </g>}
      </svg>}
    </div>
  );
}
