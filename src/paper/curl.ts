import { COLUMNS } from '../contracts.ts';
import { BOTTOM, HOLES, SIDE, clamp, ease } from './geometry.ts';

export const ROWS = 64;
export const TEAR = 1200;
/** The moment when the last hole tears. */
const FREE = 0.56;

/** A sheet of paper bends in one direction at a time. This is its side view, and where that direction points. */
export interface Curl {
  /** Unit vector on the pad, from the part that still lies flat to the part in the air. */
  readonly nx: number; readonly ny: number;
  /** Where the paper starts and ends along that vector. */
  readonly start: number; readonly end: number;
  /** ROWS times: place on the pad, height, angle of the paper. */
  readonly side: Float32Array;
  /** Turn of the whole sheet once it is free, in radians. */
  readonly turn: number;
  /** 0 on the pad, 1 with all the holes torn. */
  readonly free: number;
}

/** With straight, the bend runs level across the sheet. */
export function curl(t: number, straight = false): Curl {
  const lean = straight ? 0 : 0.5 - 0.3 * ease(0, 0.6, t);
  const nx = Math.sin(lean), ny = Math.cos(lean);
  const end = (COLUMNS + SIDE) * nx + (COLUMNS + BOTTOM) * ny + 0.6;
  const start = -SIDE * nx + (HOLES - 0.3) * ny - 0.6;
  // The front of the bend runs up the sheet, passes the holes from right to left, and never stops.
  // The holes hold for a moment, then let go.
  const x = Math.min(1, t / FREE), u = Math.max(0, t - FREE);
  const run = x * x * (3 - 2 * x) + 0.6 * x * x * (x - 1) + (0.6 / FREE) * u + 1.5 * u * u;
  const front = end - run * (end - start);
  const free = ease(FREE - 0.06, FREE + 0.06, t), loose = ease(FREE, 1, t);
  const radius = 3.2 + 3 * ease(0, 0.4, t) + 5 * loose;
  const most = (0.5 + 1.75 * ease(0, 0.3, t)) - 0.35 * loose;
  const side = new Float32Array(ROWS * 3);
  const step = (end - start) / (ROWS - 1);
  let along = Math.min(front, start), height = 0, m = along, angle = 0;
  const fine = 0.25;
  const bend = (at: number): number => {
    const s = at - front;
    if (s <= 0) return 0;
    const wave = Math.sin(s * 0.2 - t * 13) * (0.1 + 0.3 * loose) * ease(2, 16, s);
    return most * ease(-0.12, 1, s / (radius * most)) - 0.42 * clamp(s / 36) + wave;
  };
  for (let row = 0; row < ROWS; row++) {
    const to = start + row * step;
    while (m < to - 1e-6) {
      const d = Math.min(fine, to - m);
      angle = bend(m + d / 2);
      along += Math.cos(angle) * d; height += Math.sin(angle) * d; m += d;
    }
    // Far from the table the eye gets closer to the paper, but never touches it.
    side.set([along, 62 * (1 - Math.exp(-Math.max(0, height) / 62)), bend(to)], row * 3);
  }
  return { nx, ny, start, end, side, turn: -0.3 * loose * loose, free };
}
