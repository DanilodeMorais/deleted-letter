import { COLUMNS } from '../contracts.ts';

/** Everything here is measured in squares, from the top left corner of the printed grid. y goes down. */
export const SIDE = 0.85;
export const TOP = 2.2;
export const BOTTOM = 0.95;
/** The line of small holes. Above it, the glued strip that stays on the pad. */
export const HOLES = -1.12;

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export const PAPER: Box = { x: -SIDE, y: -TOP, w: COLUMNS + 2 * SIDE, h: COLUMNS + TOP + BOTTOM };

/** Where the printed grid is in the canvas, in CSS pixels. */
export interface Place { readonly x: number; readonly y: number; readonly square: number }

/** The largest whole sheet that fits, leaving room for its shadow. */
export function fit(width: number, height: number, air = Math.min(28, width * 0.024)): Place {
  const square = Math.max(1, Math.min((width - 2 * air) / PAPER.w, (height - 2 * air) / PAPER.h));
  return { square, x: (width - PAPER.w * square) / 2 + SIDE * square, y: (height - PAPER.h * square) / 2 + TOP * square };
}

export const squareAt = (x: number, y: number): number => y * COLUMNS + x;
export const columnOf = (square: number): number => square % COLUMNS;
export const rowOf = (square: number): number => Math.floor(square / COLUMNS);

export const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value));
export const ease = (low: number, high: number, value: number): number => { const t = clamp((value - low) / (high - low)); return t * t * (3 - 2 * t); };

/** Small repeatable random numbers. */
export function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
