import { COLUMNS } from '../contracts.ts';
import { clamp, ease } from './geometry.ts';

/** The side of a sharpened lead touching the paper, in squares. */
export const LENGTH = 3.7;
export const WIDTH = 1;
/** From the tip to the eraser: down and to the right, as a right hand holds it. */
export const REST = 0.7;
const TURN = 0.55;
const STEP = 0.14;

/** x, y, angle, amount, place along the stroke. */
export const STAMP = 5;

export interface Lead {
  /** The small deposits of one move, STAMP numbers each. */
  move(from: readonly [number, number], to: readonly [number, number], pressure: number): Float32Array;
  readonly angle: number;
}

/** How much of the light one pass takes. Hand speeds are in squares per second. */
export function deposit(pressure: number, speed: number): number {
  const slow = 1 / (1 + Math.max(0, speed - 25) / 95);
  return clamp((0.12 + 0.7 * clamp(pressure)) * (0.42 + 0.58 * slow), 0, 0.9);
}

/** Nobody draws along the wood: the hand turns a little so that the lead keeps its side to the paper. */
export function turned(angle: number, dx: number, dy: number, far: number): number {
  if (far <= 0) return angle;
  let off = (REST - Math.atan2(dy, dx)) % Math.PI;
  if (off > Math.PI / 2) off -= Math.PI;
  if (off < -Math.PI / 2) off += Math.PI;
  const wanted = REST + (Math.abs(off) < 0.75 ? Math.sign(off || 1) * Math.min(TURN, 0.75 - Math.abs(off)) : 0);
  return angle + (wanted - angle) * (1 - Math.exp(-far / 5));
}

export function createLead(now: () => number = () => performance.now()): Lead {
  let angle = REST, last: readonly [number, number] | undefined;
  let left = 0, along = 0, speed = 40, since = 0, gone = 0;
  return {
    get angle() { return angle; },
    move(from, to, pressure) {
      const time = now();
      const x = from[0] * COLUMNS, y = from[1] * COLUMNS, dx = to[0] * COLUMNS - x, dy = to[1] * COLUMNS - y;
      const far = Math.hypot(dx, dy);
      const same = last && Math.hypot(last[0] - from[0], last[1] - from[1]) < 0.004;
      last = to;
      if (!same || time - since > 180) { gone = 0; since = time; speed = 40; if (!same) { left = 0; along += 7.3; } }
      gone += far;
      // Several moves may arrive in the same instant, so speed is taken over a small window.
      if (time - since > 12) { speed += (gone / ((time - since) / 1000) - speed) * 0.45; gone = 0; since = time; }
      angle = turned(angle, dx, dy, far);
      if (far === 0 && same) return new Float32Array(0);

      const cos = far ? (dx * Math.cos(angle) + dy * Math.sin(angle)) / far : 0;
      const chord = 0.7 / Math.hypot(cos / LENGTH, Math.sqrt(1 - Math.min(1, cos * cos)) / WIDTH);
      const pass = deposit(pressure, speed);
      const count = far === 0 ? 1 : Math.max(0, Math.floor((far - left) / STEP) + 1);
      const stamps = new Float32Array(count * STAMP);
      for (let i = 0; i < count; i++) {
        const d = far ? (left + i * STEP) / far : 0;
        const s = along + (far ? d * far : 0);
        // A hand never keeps the same weight.
        const weight = 1 + 0.08 * Math.sin(s * 0.9) + 0.05 * Math.sin(s * 2.3 + 1);
        stamps.set([x + dx * d, y + dy * d, angle, 1 - (1 - clamp(pass * weight, 0, 0.95)) ** (STEP / chord), s], i * STAMP);
      }
      left = far ? left + count * STEP - far : 0;
      along += far;
      return stamps;
    },
  };
}

/** Weight on a point of the face of the lead, u along the wood and v across, both -1 to 1. Hard at the tip, fading towards the wood. */
export function touch(u: number, v: number): number {
  return ease(-1.03, -0.88, u) * ease(1.05, 0.35, u) * (1.12 - 0.3 * u) * Math.max(0, 1 - v * v);
}
