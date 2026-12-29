/** Smooth pen curves through a few points, after John Hobby's method for METAFONT: four points already make a round "o". */
import type { Stroke } from '../contracts.ts';

type Point = readonly [x: number, y: number];
/** A tangent holds the pen to a direction. `true` is a corner. */
interface Knot { readonly at: Point; readonly hold: number | true | undefined }

const DIRECTIONS: Readonly<Record<string, number | true>> = { '!': true, r: 0, d: Math.PI / 2, l: Math.PI, u: -Math.PI / 2 };
const STEP = 0.035;

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
const heading = (a: Point, b: Point): number => Math.atan2(b[1] - a[1], b[0] - a[0]);

/** "20,34 20,58d 44,77r; 77,34 76,64": hundredths of a square, strokes apart by ";". After a point: "!" corner, or u d l r, where the pen is going. */
export function readStrokes(source: string): Stroke[] {
  return source.split(';').map((part) => through([...part.matchAll(/(-?\d+),(-?\d+)([!udlr]?)/g)].map(([, x, y, hold]) => ({ at: [Number(x) / 100, Number(y) / 100], hold: DIRECTIONS[hold ?? ''] }))));
}

function through(knots: readonly Knot[]): Stroke {
  const points: Point[] = knots.slice(0, 1).map(({ at }) => at);
  for (let from = 0, to = 1; to < knots.length; to++) {
    if (knots[to]!.hold === undefined && to < knots.length - 1) continue;
    piece(knots.slice(from, to + 1), points);
    from = to;
  }
  return points;
}

/** Between two held points the curve depends on nothing outside. */
function piece(knots: readonly Knot[], out: Point[]): void {
  const last = knots.length - 1;
  const at = knots.map((knot) => knot.at);
  const [first, end] = [knots[0]!.hold, knots[last]!.hold];
  const chord = at.slice(1).map((point, i) => heading(at[i]!, point));
  const far = at.slice(1).map((point, i) => Math.hypot(point[0] - at[i]![0], point[1] - at[i]![1]));
  const turn = at.map((_, i) => (i > 0 && i < last ? wrap(chord[i]! - chord[i - 1]!) : 0));
  const leave = at.map(() => 0);
  if (typeof first === 'number') leave[0] = wrap(first - chord[0]!);
  if (typeof end === 'number') leave[last] = wrap(end - chord[last - 1]!);
  // Each round brings the curvature on the two sides of every point closer. Forty rounds are exact for the eye.
  for (let round = 0; round < 40 && last > 1; round++) {
    if (typeof first !== 'number') leave[0] = -turn[1]! - leave[1]!;
    for (let i = 1; i < last; i++) {
      const [before, after] = [1 / far[i - 1]!, 1 / far[i]!];
      leave[i] = -(before * leave[i - 1]! + after * leave[i + 1]! + 2 * before * turn[i]! + after * turn[i + 1]!) / (2 * (before + after));
    }
    if (typeof end !== 'number') leave[last] = -leave[last - 1]!;
  }
  if (last === 1) {
    if (typeof first !== 'number') leave[0] = -leave[1]!;
    else if (typeof end !== 'number') leave[1] = -leave[0]!;
  }
  for (let i = 0; i < last; i++) {
    const [a, b] = [at[i]!, at[i + 1]!];
    const [out1, in2] = [leave[i]!, -turn[i + 1]! - leave[i + 1]!];
    const [r1, r2] = [far[i]! * reach(out1, in2), far[i]! * reach(in2, out1)];
    const c1 = [a[0] + r1 * Math.cos(chord[i]! + out1), a[1] + r1 * Math.sin(chord[i]! + out1)];
    const c2 = [b[0] - r2 * Math.cos(chord[i]! - in2), b[1] - r2 * Math.sin(chord[i]! - in2)];
    const steps = Math.max(1, Math.ceil(far[i]! * (1 + Math.abs(out1) / 2) / STEP));
    for (let n = 1; n <= steps; n++) {
      const t = n / steps, u = 1 - t;
      const along = (k: 0 | 1): number => u * u * u * a[k] + 3 * u * u * t * c1[k]! + 3 * u * t * t * c2[k]! + t * t * t * b[k];
      out.push([along(0), along(1)]);
    }
  }
}

function reach(a: number, b: number): number {
  const top = 2 + Math.SQRT2 * (Math.sin(a) - Math.sin(b) / 16) * (Math.sin(b) - Math.sin(a) / 16) * (Math.cos(a) - Math.cos(b));
  return Math.min(1.2, top / (3 + 1.5 * (Math.sqrt(5) - 1) * Math.cos(a) + 1.5 * (3 - Math.sqrt(5)) * Math.cos(b)));
}
