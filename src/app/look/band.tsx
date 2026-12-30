import { useId, useRef } from 'react';
import { area, curve } from './curve.ts';
import type { Dot } from './curve.ts';
import { useMorph, useSize, useSlide } from './line.ts';

/**
 * A look ahead: a soft band from the lowest to the highest outcome, a line for one of them, and a dotted line for the money
 * put in. One point per year, and the bottom of the chart is zero. `at` is the chosen point.
 */
export function Band({ low, high, line, paid, id, at, onAt, name, text }: {
  low: number[]; high: number[]; line: number[]; paid: number[]; id: string; at: number | null; onAt: (at: number | null) => void; name: string; text: (at: number) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const clip = useId();
  const top = Math.max(...high, ...paid, 0.01);
  const { lines } = useMorph([low, high, line, paid].map((l) => l.map((v) => v / top)), id);
  const count = line.length;
  const right = width > 640 ? 48 : 28;
  const left = width > 640 ? 16 : 0;
  const inner = width - left - right;
  const x = (i: number) => left + (i / Math.max(count - 1, 1)) * inner;
  const y = (h: number) => 16 + (1 - h) * (height - 28);
  const slide = useSlide({ box, count, left, inner, chosen: at, onPick: onAt });
  const [bottom = [], roof = [], middle = [], money = []] = lines.map((l) => l.map((h, i): Dot => ({ x: x(i), y: y(h ?? 0) })));
  const drawn = curve(middle);
  const chosen = at === null ? null : { line: middle[at], money: money[at] };
  const last = middle.at(-1);
  return (
    <div ref={box} className="chart" role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={at ?? count - 1} aria-valuetext={text(at ?? count - 1)} {...slide}>
      {width > 0 && height > 0 && <svg width={width} height={height} aria-hidden="true">
        <defs>
          <linearGradient id={`${clip}f`} gradientUnits="userSpaceOnUse" x1={x(0)} x2={x(count - 1)} y1="0" y2="0"><stop className="band-a" offset="0" /><stop className="band-b" offset="1" /></linearGradient>
          <filter id={`${clip}g`} filterUnits="userSpaceOnUse" x="-40" y="-40" width={width + 80} height={height + 80}><feGaussianBlur stdDeviation="9" /></filter>
          <clipPath id={clip}><rect x="-40" y="-40" height={height + 80} width={at === null ? width + 80 : x(at) + 40} /></clipPath>
        </defs>
        <path d={area(roof, bottom, 14)} fill={`url(#${clip}f)`} />
        <path className="shine" d={drawn} filter={`url(#${clip}g)`} clipPath={`url(#${clip})`} />
        <path className="even" d={curve(money)} />
        {at !== null && <path className="line rest" d={drawn} />}
        <path className="line" d={drawn} clipPath={`url(#${clip})`} />
        {last && !chosen && <><circle className="halo" cx={last.x} cy={last.y} r="13" /><circle className="now" cx={last.x} cy={last.y} r="5" /></>}
        {chosen?.line && chosen.money && <g>
          <line className="cross" x1={chosen.line.x} x2={chosen.line.x} y1="2" y2={height - 2} />
          <circle className="at-even" cx={chosen.money.x} cy={chosen.money.y} r="3" />
          <circle className="now" cx={chosen.line.x} cy={chosen.line.y} r="5.5" />
        </g>}
      </svg>}
    </div>
  );
}
