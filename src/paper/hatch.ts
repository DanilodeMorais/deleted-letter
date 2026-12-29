import { COLUMNS, type Paper } from '../contracts.ts';
import { clamp, dice } from './geometry.ts';

type Point = readonly [x: number, y: number];
export interface Move { readonly from: Point; readonly to: Point; readonly pressure: number }
/** In sheet units, 0 to 1. */
export interface Area { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** Back and forth strokes over an area, band after band, as a right hand does: steep, slightly bent, never quite even. */
export function hatch(area: Area, { seed = 1, band = 7.5, step = 1.15, pressure = 0.55 } = {}): Move[] {
  const random = dice(seed), some = (size: number): number => (random() - 0.5) * 2 * size;
  const x0 = area.x * COLUMNS, y0 = area.y * COLUMNS, w = area.w * COLUMNS, h = area.h * COLUMNS;
  const bands = Math.max(1, Math.round(h / band)), tall = h / bands;
  const lean = Math.min(0.62, w / tall / 2);
  const moves: Move[] = [];
  for (let b = 0; b < bands; b++) {
    const top = y0 + b * tall, count = Math.max(2, Math.ceil((w + lean * tall) / step));
    let from: Point | undefined;
    for (let i = 0; i <= count; i++) {
      const up = i % 2 === 0;
      const base = x0 - lean * tall + (i / count) * (w + lean * tall) + some(0.3);
      // The strokes of one band reach a little into the next, at uneven heights.
      const y = up ? top + tall + some(0.35) + 0.25 : top + some(0.35) - 0.25;
      const x = clamp(up ? base : base + lean * tall, x0 - 0.4, x0 + w + 0.4);
      const to: Point = [x, y];
      if (from) bend(moves, from, to, some(0.35), pressure * (1 + some(0.16)));
      from = to;
    }
  }
  return moves;
}

function bend(moves: Move[], from: Point, to: Point, belly: number, pressure: number): void {
  const dx = to[0] - from[0], dy = to[1] - from[1], far = Math.hypot(dx, dy) || 1;
  const parts = Math.max(2, Math.ceil(far / 0.8));
  let last: Point = [from[0] / COLUMNS, from[1] / COLUMNS];
  for (let i = 1; i <= parts; i++) {
    const t = i / parts, out = (belly + 0.3) * 4 * t * (1 - t);
    const next: Point = [(from[0] + dx * t - (dy / far) * out) / COLUMNS, (from[1] + dy * t + (dx / far) * out) / COLUMNS];
    moves.push({ from: last, to: next, pressure: pressure * (0.72 + 0.28 * Math.sin(Math.PI * t)) });
    last = next;
  }
}

export interface RubOptions {
  /** Milliseconds for the whole area. 0 does it at once, for people who asked for less motion. */
  readonly duration?: number;
  readonly seed?: number;
  readonly pressure?: number;
  readonly signal?: AbortSignal;
  /** For the drawn pencil. */
  onMove?(point: Point): void;
}

/** Rubs an area by itself: the first hint, the keyboard and reduced motion. Resolves true when it reached the end. */
export function autoRub(paper: Pick<Paper, 'rub'>, area: Area, { duration = 1600, seed = 1, pressure = 0.55, signal, onMove }: RubOptions = {}): Promise<boolean> {
  const moves = hatch(area, { seed, pressure });
  let done = 0;
  const upTo = (end: number): void => {
    for (; done < end; done++) { const move = moves[done]; if (move) paper.rub(move.from, move.to, move.pressure); }
    const last = moves[done - 1];
    if (last) onMove?.(last.to);
  };
  if (duration <= 0) { if (!signal?.aborted) upTo(moves.length); return Promise.resolve(!signal?.aborted); }
  return new Promise((resolve) => {
    const start = performance.now();
    const frame = (): void => {
      if (signal?.aborted) return resolve(false);
      upTo(Math.min(moves.length, Math.ceil(((performance.now() - start) / duration) * moves.length)));
      if (done >= moves.length) return resolve(true);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
