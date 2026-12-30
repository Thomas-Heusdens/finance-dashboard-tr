/**
 * How much of a ring each part takes. A small part still gets `least`, so it can be seen and tapped; the others give
 * that room in proportion. Everything together stays one whole ring.
 */
export function spread(shares: number[], least: number): number[] {
  const small = new Set<number>();
  for (;;) {
    const rest = shares.reduce((a, s, i) => (small.has(i) ? a : a + s), 0);
    const room = 1 - small.size * least;
    const size = (s: number) => (rest > 0 ? (s / rest) * room : 0);
    const next = shares.findIndex((s, i) => !small.has(i) && size(s) < least);
    if (next < 0 || small.size === shares.length - 1) return shares.map((s, i) => (small.has(i) ? least : size(s)));
    small.add(next);
  }
}

/** An arc on a ring around (c, c), clockwise from the top. `from` and `to` are parts of a whole turn. */
export function arc(c: number, r: number, from: number, to: number): string {
  const at = (turn: number) => `${(c + r * Math.sin(turn * 2 * Math.PI)).toFixed(2)} ${(c - r * Math.cos(turn * 2 * Math.PI)).toFixed(2)}`;
  return `M${at(from)}A${r.toFixed(2)} ${r.toFixed(2)} 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to)}`;
}
