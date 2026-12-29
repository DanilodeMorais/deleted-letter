/** Writes characters: the same letter never twice the same, yet always the same for the same seed. */
import type { Stroke } from '../contracts.ts';
import { COLUMNS } from '../contracts.ts';
import { forms, LINES } from './letters.ts';

/** `time` goes from 0 to 1 over the whole character, pen lifts included. `weight` multiplies the pen width. */
export interface PenPoint { readonly x: number; readonly y: number; readonly time: number; readonly weight: number }
export type PenPath = readonly PenPoint[];

export interface Place {
  /** Top left corner of the first square, and the side of one square. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly seed: number;
  /** Pen width in the units of the canvas. Default: `penFor(size)`. */
  readonly pen?: number;
  /** Squares to write across. Default: one for each byte of the character. */
  readonly squares?: number;
  /** Swelling on the way down, thin on the way up. From about 20 px a square it is worth its cost. */
  readonly pressure?: boolean;
  /** How much of the character is written, 0 to 1. */
  readonly until?: number;
  /** For lines with no free row between them: short tails, so that a g never becomes an accent of the line below. */
  readonly compact?: boolean;
}

const encoder = new TextEncoder();
export const squaresOf = (text: string): number => encoder.encode(text).length;
/** A character that starts in the last squares of a line cannot run over the edge of the paper. */
export const squaresInLine = (text: string, square: number): number => Math.min(squaresOf(text), COLUMNS - (square % COLUMNS));
/** When lines touch each other, letters with tails end early and marks stand a little further from their letters. */
const COMPACT = { tail: 0.91, mark: 1.15 } as const;
const TAILED = /[gjpqyçÇ]/u;
function pressedTogether(text: string, y: number): number {
  if (y < LINES.small) return LINES.small - (LINES.small - y) * COMPACT.mark;
  // The whole letter is a little shorter, not only its tail: a g with a flat tail reads as an a.
  return TAILED.test(text) ? LINES.small + (y - LINES.small) * (COMPACT.tail - LINES.small) / (LINES.tail - LINES.small) : y;
}

/** A thin pen on big squares, never a hair on small ones. */
export const penFor = (size: number): number => Math.max(size * 0.066, 0.5 + size * 0.043);

/** Evenly spread numbers from -1 to 1, the same for the same seed. */
function dice(seed: number): () => number {
  let state = Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 31 - 1;
  };
}

/** Pen strokes in squares: x from 0 to `squares`, y from 0 to 1, tails and marks a little outside. */
export function strokes(text: string, seed: number, squares = squaresOf(text), compact = false): Stroke[] {
  const next = dice(seed);
  const all = forms(text);
  const form = all[Math.floor((next() + 1) / 2 * all.length)] ?? [];
  const tails = form.map((stroke) => (squares > 1 ? tailOf(stroke) : undefined));
  const middle = middleOf(text, squares) - (tails.some(Boolean) ? 0.12 : 0);
  // Two squares for one letter: the hand writes it wider, so that no hole opens in the word.
  const wide = stretchOf(text, squares) * (1 + next() * 0.025);
  const tall = 1 + next() * 0.025;
  const lean = next() * 0.045;
  const turn = next() * 0.028;
  const [dx, dy] = [next() * 0.018, next() * 0.02];
  const [bend, phase] = [0.01, next() * Math.PI];
  return form.map((stroke, n) => stroke.map(([x, y], i) => {
    const tail = tails[n];
    const pull = tail && i > tail.from ? ((x - tail.start) / (tail.end - tail.start)) * (squares - 0.08 - middle - (tail.end - 0.5) * wide) : 0;
    const [u, v] = [(x - 0.5) * wide + pull, (y - LINES.base) * tall];
    return [
      middle + dx + u - v * (lean + turn) + bend * Math.sin(v * 7 + phase),
      compact ? pressedTogether(text, LINES.base + dy * 0.4 + v + u * turn + bend * Math.sin(x * 6 + phase)) : LINES.base + dy + v + u * turn + bend * Math.sin(x * 6 + phase),
    ];
  }));
}

interface Tail { readonly from: number; readonly start: number; readonly end: number }

/** The last touch of a letter, from the lowest point on, when it can run on to the next letter. */
function tailOf(stroke: Stroke): Tail | undefined {
  const [end, foot] = stroke.at(-1)!;
  if (end < 0.86 || foot < 0.55 || foot > 0.72) return undefined;
  let from = stroke.length - 1;
  while (from > 0 && stroke[from - 1]![1] >= stroke[from]![1]) from--;
  return { from, start: stroke[from]![0], end };
}

function stretchOf(text: string, squares: number): number {
  if (squares === 1) return 1;
  if (text === '—' || text === '–') return squares * 0.94;
  if (text === '…') return squares * 0.8;
  return /[^\p{L}❤]/u.test(text) ? 1.1 : 1.3;
}

/** Quotes stay with the word they open or close. The rest stands in the middle of its squares. */
function middleOf(text: string, squares: number): number {
  if (squares > 1 && '“‘¿¡'.includes(text)) return squares - 0.55;
  if (squares > 1 && '”’ªº°'.includes(text)) return 0.55;
  return squares / 2;
}

/** The same strokes with the time and the weight of the pen, to animate the writing. */
export function penPaths(text: string, seed: number, squares?: number, compact?: boolean): PenPath[] {
  const shapes = strokes(text, seed, squares, compact);
  const touch = 1 + dice(seed + 7919)() * 0.06;
  let clock = 0;
  let pen: readonly [number, number] | undefined;
  const timed = shapes.map((shape) => {
    if (pen) clock += 0.12 + 0.6 * Math.hypot(shape[0]![0] - pen[0], shape[0]![1] - pen[1]);
    pen = shape.at(-1);
    const total = shape.slice(1).reduce((sum, point, i) => sum + distance(shape[i]!, point), 0);
    let done = 0;
    let weight = 0.9;
    return shape.map(([x, y], i) => {
      const last = shape[i - 1] ?? shape[0]!;
      const after = shape[i + 1] ?? [x, y];
      const length = distance(last, [x, y]);
      done += length;
      // Slower where it turns, as a real pen.
      clock += length * (1 + 1.5 * bendAt(last, [x, y], after));
      const down = length ? (y - last[1]) / length : 0;
      const lift = total > 0.08 ? Math.min(1, 0.74 + (total - done) * 2.4) : 1.15;
      weight += (1 + 0.16 * down - weight) * Math.min(1, length * 9);
      return { x, y, time: clock, weight: weight * lift * touch };
    });
  });
  return timed.map((path) => path.map((point) => ({ ...point, time: clock ? point.time / clock : 1 })));
}

const distance = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** 0 on a straight line, 1 when the pen turns back. */
function bendAt(a: readonly [number, number], b: readonly [number, number], c: readonly [number, number]): number {
  const lengths = distance(a, b) * distance(b, c);
  return lengths ? (1 - ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / lengths) / 2 : 0;
}

/** Length of the pen's way in squares. Divide by a speed to get how long a character takes. */
export const effort = (text: string, seed: number, squares?: number): number => strokes(text, seed, squares).reduce((sum, stroke) => sum + 0.12 + stroke.slice(1).reduce((part, point, i) => part + distance(stroke[i]!, point), 0), 0);

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Paints one character with the current `strokeStyle`. */
export function paint(ctx: Context, text: string, place: Place): void {
  const { x, y, size, seed, squares, pressure = false, until = 1, pen = penFor(size), compact } = place;
  if (until <= 0) return;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = pen;
  if (!pressure && until >= 1) {
    ctx.beginPath();
    for (const stroke of strokes(text, seed, squares, compact)) stroke.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * size, y + py * size) : ctx.moveTo(x + px * size, y + py * size)));
    ctx.stroke();
  } else {
    const paths = penPaths(text, seed, squares, compact).map((path) => written(path, until)).filter((path) => path.length > 0);
    ctx.beginPath();
    for (const path of paths) {
      if (pressure) swell(ctx, path, place, pen);
      else path.forEach((point, i) => (i ? ctx.lineTo(x + point.x * size, y + point.y * size) : ctx.moveTo(x + point.x * size, y + point.y * size)));
    }
    if (pressure) { ctx.fillStyle = ctx.strokeStyle; ctx.fill(); } else ctx.stroke();
  }
  ctx.restore();
}

/** The part of a path already written, cut at the exact moment. */
export function written(path: PenPath, until: number): PenPath {
  const cut = path.findIndex(({ time }) => time > until);
  if (cut < 0) return path;
  if (cut === 0) return [];
  const [a, b] = [path[cut - 1]!, path[cut]!];
  const share = (until - a.time) / (b.time - a.time);
  return [...path.slice(0, cut), { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, time: until, weight: a.weight }];
}

/** Discs joined by bands, all turning the same way, in one path: see-through ink never darkens over itself. */
function swell(ctx: Context, path: PenPath, { x, y, size }: Place, pen: number): void {
  path.forEach((point, i) => {
    const [px, py, radius] = [x + point.x * size, y + point.y * size, (point.weight * pen) / 2];
    ctx.moveTo(px + radius, py);
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    const before = path[i - 1];
    if (!before) return;
    const [bx, by, start] = [x + before.x * size, y + before.y * size, (before.weight * pen) / 2];
    const length = Math.hypot(px - bx, py - by);
    if (!length) return;
    const [nx, ny] = [(py - by) / length, (bx - px) / length];
    ctx.moveTo(bx + nx * start, by + ny * start);
    ctx.lineTo(px + nx * radius, py + ny * radius);
    ctx.lineTo(px - nx * radius, py - ny * radius);
    ctx.lineTo(bx - nx * start, by - ny * start);
    ctx.closePath();
  });
}
