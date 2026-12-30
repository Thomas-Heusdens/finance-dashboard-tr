import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { calm } from './parts.tsx';

// What every chart with a line shares: its size, moving to a new line, and a finger on it.

/** Heights from 0 (bottom) to 1 (top). Only the position on the screen uses normal numbers, never an amount in the text. */
export type Heights = (number | null)[];

/** The size of an element, also after the window changes. */
export function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return size;
}

/** The height of a line at any place between 0 and 1 along its length. */
export function along(line: Heights, place: number): number | null {
  const at = place * (line.length - 1);
  const [a, b] = [line[Math.floor(at)] ?? null, line[Math.ceil(at)] ?? null];
  return a === null || b === null ? a ?? b : a + (b - a) * (at - Math.floor(at));
}

/** Moves the old lines to the new ones when `id` changes, such as another period. */
export function useMorph(lines: Heights[], id: string): { lines: Heights[]; moving: boolean } {
  const settled = useRef(lines);
  const [step, setStep] = useState({ id, at: 1 });
  const at = step.id === id ? step.at : 0;
  useEffect(() => {
    if (calm()) { settled.current = lines; setStep({ id, at: 1 }); return; }
    const begin = performance.now();
    let frame = 0;
    const next = (now: number) => {
      const p = Math.min(Math.max((now - begin) / 240, 0), 1);
      if (p === 1) settled.current = lines;
      setStep({ id, at: 1 - (1 - p) ** 3 });
      if (p < 1) frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
    // Only a new period or new prices start it, not every drawing.
  }, [id]);
  if (at === 1) return { lines, moving: false };
  const mix = (now: Heights, old: Heights) => now.map((y, i) => {
    const before = along(old, now.length > 1 ? i / (now.length - 1) : 1);
    return y === null || before === null ? y : before + (y - before) * at;
  });
  return { lines: lines.map((l, i) => mix(l, settled.current[i] ?? l)), moving: true };
}

/** A finger, the mouse or the arrow keys pick a point. Letting go shows the end again. Up and down still scrolls the page. */
export function useSlide({ box, count, left, inner, chosen, onPick }: {
  box: RefObject<HTMLElement | null>; count: number; /** Where the first point stands, and the width of all points together. */ left: number; inner: number;
  chosen: number | null; onPick: (at: number | null) => void;
}) {
  const keep = (at: number) => onPick(Math.min(Math.max(at || 0, 0), count - 1));
  const pick = (e: PointerEvent) => keep(Math.round(((e.clientX - (box.current?.getBoundingClientRect().left ?? 0) - left) / inner) * (count - 1)));
  return {
    onPointerDown: (e: PointerEvent) => { if (e.pointerType !== 'mouse') pick(e); }, onPointerMove: pick,
    onPointerUp: (e: PointerEvent) => { if (e.pointerType !== 'mouse') onPick(null); },
    onPointerCancel: () => onPick(null), onPointerLeave: () => onPick(null), onBlur: () => onPick(null),
    onKeyDown: (e: KeyboardEvent) => {
      const now = chosen ?? count - 1;
      const to = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: count - 1 }[e.key];
      if (e.key === 'Escape') onPick(null);
      if (to === undefined) return;
      e.preventDefault();
      keep(to);
    },
  };
}
