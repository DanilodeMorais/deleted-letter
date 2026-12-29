import { COLUMNS } from '../contracts.ts';
import { PAPER, columnOf, rowOf } from './geometry.ts';
import { LENGTH, STAMP, WIDTH, touch } from './lead.ts';

/** Cells per square, on each side. */
const FINE = 2;
const W = Math.ceil(PAPER.w * FINE), H = Math.ceil(PAPER.h * FINE);
/** From here on, a groove is easy to tell from the grey around it. */
const ENOUGH = 0.28;
const FULL = 0.985;

/** The graphite on the sheet, kept coarse on the CPU so that nobody ever waits for the graphics card. */
export interface Coverage {
  /** Adds the deposits, and returns only those that still change something. */
  add(stamps: Float32Array): Float32Array;
  covered(squares: readonly number[]): number;
  clean(): void;
}

export function createCoverage(): Coverage {
  const cells = new Float32Array(W * H);
  const reach = LENGTH / 2;

  function one(x: number, y: number, angle: number, amount: number): boolean {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const cx = (x - PAPER.x) * FINE - 0.5, cy = (y - PAPER.y) * FINE - 0.5;
    const rx = (Math.abs(cos) * reach + WIDTH / 2) * FINE, ry = (Math.abs(sin) * reach + WIDTH / 2) * FINE;
    let useful = false;
    for (let j = Math.max(0, Math.ceil(cy - ry)); j <= Math.min(H - 1, cy + ry); j++) {
      for (let i = Math.max(0, Math.ceil(cx - rx)); i <= Math.min(W - 1, cx + rx); i++) {
        const dx = (i - cx) / FINE, dy = (j - cy) / FINE;
        const add = amount * touch((dx * cos + dy * sin) / reach, (dy * cos - dx * sin) / (WIDTH / 2));
        if (add <= 0) continue;
        const cell = j * W + i, before = cells[cell] ?? 0;
        // The faint rim of a lead takes for ever to fill, and nobody would see it.
        if (before < FULL && add > amount * 0.3) useful = true;
        cells[cell] = before + add * (1 - before);
      }
    }
    return useful;
  }

  return {
    add(stamps) {
      let kept = 0;
      const out = new Float32Array(stamps.length);
      for (let i = 0; i < stamps.length; i += STAMP) {
        const stamp = stamps.subarray(i, i + STAMP);
        if (one(stamp[0] ?? 0, stamp[1] ?? 0, stamp[2] ?? 0, stamp[3] ?? 0)) { out.set(stamp, kept); kept += STAMP; }
      }
      return out.subarray(0, kept);
    },
    covered(squares) {
      if (squares.length === 0) return 0;
      const left = Math.round(-PAPER.x * FINE), top = Math.round(-PAPER.y * FINE);
      let found = 0;
      for (const square of squares) {
        const x = left + columnOf(square) * FINE, y = top + rowOf(square) * FINE;
        for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) if ((cells[(y + j) * W + x + i] ?? 0) >= ENOUGH) found++;
      }
      return found / (squares.length * FINE * FINE);
    },
    clean() { cells.fill(0); },
  };
}

/** The rows and columns that hold these squares, in sheet units. */
export function around(squares: readonly number[]): { x: number; y: number; w: number; h: number } {
  if (squares.length === 0) return { x: 0, y: 0, w: 1, h: 1 };
  const columns = squares.map(columnOf), rows = squares.map(rowOf);
  const x = Math.min(...columns), y = Math.min(...rows);
  return { x: x / COLUMNS, y: y / COLUMNS, w: (Math.max(...columns) + 1 - x) / COLUMNS, h: (Math.max(...rows) + 1 - y) / COLUMNS };
}
