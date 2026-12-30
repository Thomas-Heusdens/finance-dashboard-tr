/** One stream from an amount to one of its parts: where it ends, and its shape. Nothing flows to a part that gets nothing. */
export interface Stream { x: number; path: string | null }

/**
 * An amount that splits, drawn from top to bottom. Every stream is as wide as its part: a share of `source` at the top and
 * the same share of `end` at the bottom. They stand in the order of the parts, so they never cross. `under` is how far they
 * go on behind what they end in.
 */
export function streams(parts: number[], width: number, height: number, source: number, end: number, under = 0): Stream[] {
  const all = parts.reduce((a, p) => a + p, 0);
  let next = (width - source) / 2;
  return parts.map((p, i) => {
    const x = (width / parts.length) * (i + 0.5);
    if (!(p > 0)) return { x, path: null };
    const [from, to] = [next, next + (p / all) * source];
    next = to;
    // A very small part is still a thread that can be seen.
    const half = Math.max((p / all) * end, 2) / 2;
    const n = (v: number) => v.toFixed(1);
    const [a, b] = [n(height * 0.68), n(height * 0.36)];
    return { x, path: `M${n(from)} 0C${n(from)} ${a} ${n(x - half)} ${b} ${n(x - half)} ${n(height)}V${n(height + under)}H${n(x + half)}V${n(height)}C${n(x + half)} ${b} ${n(to)} ${a} ${n(to)} 0Z` };
  });
}
