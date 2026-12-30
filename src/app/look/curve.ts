export interface Dot { x: number; y: number }
const n = (v: number) => v.toFixed(1);

/** The two handles between each pair of dots. */
export function handles(dots: Dot[]): [Dot, Dot][] {
  const slope = (i: number) => { const [a, b] = [dots[i], dots[i + 1]]; return a && b ? (b.y - a.y) / (b.x - a.x) : 0; };
  // The steepness at a dot. Zero at every top and bottom, so the line never swings past a real price.
  const at = dots.map((d, i) => {
    const [before, after] = [dots[i - 1], dots[i + 1]];
    if (!before || !after) return null;
    const [w0, w1, s0, s1] = [d.x - before.x, after.x - d.x, slope(i - 1), slope(i)];
    if (s0 * s1 <= 0) return 0;
    return Math.sign(s0) * Math.min(2 * Math.abs(s0), 2 * Math.abs(s1), Math.abs((s0 * w1 + s1 * w0) / (w0 + w1)));
  });
  return dots.slice(1).map((b, i) => {
    const a = dots[i] ?? b;
    const [s, third] = [slope(i), (b.x - a.x) / 3];
    const [m0, m1] = [at[i] ?? (3 * s - (at[i + 1] ?? s)) / 2, at[i + 1] ?? (3 * s - (at[i] ?? s)) / 2];
    return [{ x: a.x + third, y: a.y + third * m0 }, { x: b.x - third, y: b.y - third * m1 }];
  });
}

/**
 * A line with rounded corners through every dot (a monotone curve). Between two closes it stays between their two values,
 * so it never shows a price that is higher or lower than the real ones around it.
 */
export function curve(dots: Dot[]): string {
  const [first] = dots;
  return first ? `M${n(first.x)} ${n(first.y)}${pieces(dots).map(draw).join('')}` : '';
}

/** From one dot to the next: the start, two handles and the end. */
type Piece = [Dot, Dot, Dot, Dot];
const draw = ([, a, b, to]: Piece) => `C${n(a.x)} ${n(a.y)} ${n(b.x)} ${n(b.y)} ${n(to.x)} ${n(to.y)}`;
const pieces = (dots: Dot[]) => handles(dots).flatMap(([a, b], i): Piece[] => { const [from, to] = [dots[i], dots[i + 1]]; return from && to ? [[from, a, b, to]] : []; });

/** The space between two lines, with round corners where it ends. The lines themselves stay exact: only the corners are cut. */
export function area(roof: Dot[], floor: Dot[], round: number): string {
  const [high, low, before, first] = [roof.at(-1), floor.at(-1), roof.at(-2), roof[0]];
  if (!high || !low || !before || !first) return '';
  const r = Math.max(Math.min(round, (high.x - before.x) * 0.9, (low.y - high.y) / 2), 0);
  const mix = (p: Dot, q: Dot, t: number): Dot => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  // The handles stand at a third and two thirds, so the way along a piece is also the way from left to right.
  const shorter = (dots: Dot[]) => pieces(dots).map((p, i, all): Piece => {
    if (i < all.length - 1) return p;
    const t = 1 - r / (p[3].x - p[0].x);
    const [a, b, c] = [mix(p[0], p[1], t), mix(p[1], p[2], t), mix(p[2], p[3], t)];
    const [d, e] = [mix(a, b, t), mix(b, c, t)];
    return [p[0], a, d, mix(d, e, t)];
  });
  const back = shorter(floor).reverse().map(([from, a, b, to]): Piece => [to, b, a, from]);
  const turn = back[0]?.[0] ?? low;
  return `M${n(first.x)} ${n(first.y)}${shorter(roof).map(draw).join('')}Q${n(high.x)} ${n(high.y)} ${n(high.x)} ${n(high.y + r)}L${n(low.x)} ${n(low.y - r)}Q${n(low.x)} ${n(low.y)} ${n(turn.x)} ${n(turn.y)}${back.map(draw).join('')}Z`;
}
