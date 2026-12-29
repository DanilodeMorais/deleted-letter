import type { InkMark } from '../contracts.ts';
import { PAPER, columnOf, rowOf } from './geometry.ts';

/** Draws one character with the current stroke colour. The corner of its square is at 0, 0. */
export type DrawMark = (ctx: CanvasRenderingContext2D, mark: InkMark, squareSize: number, width: number) => void;
export type Mark = InkMark & { readonly strength?: number; readonly ink?: boolean };

/** The pen pushes some graphite aside: how wide, in squares, and how much of it. */
const CLEARING = 0.2, CLEARED = 0.45;

export interface Drawn {
  readonly canvas: HTMLCanvasElement;
  /** Redraws only what changed. Returns that region in pixels, or nothing. */
  set(marks: readonly Mark[]): { x: number; y: number; w: number; h: number } | undefined;
}

const same = (a: Mark | undefined, b: Mark | undefined): boolean => a?.text === b?.text && a?.seed === b?.seed && a?.strength === b?.strength && a?.ink === b?.ink && a?.squares === b?.squares;

/** Strokes on black, the size of the paper. Red says how deep, green where there is ink. */
export function createDrawn(size: number, w: number, h: number, draw: DrawMark, width: number, { read = false, clears = false } = {}): Drawn {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: read });
  if (!ctx) throw new Error('No canvas');
  let now = new Map<number, Mark>();
  return {
    canvas,
    set(marks) {
      const next = new Map(marks.map((mark) => [mark.square, mark]));
      const changed = [...new Set([...now.keys(), ...next.keys()])].filter((square) => !same(now.get(square), next.get(square)));
      now = next;
      if (!changed.length) return undefined;
      const columns = changed.map(columnOf), rows = changed.map(rowOf);
      const x0 = Math.min(...columns) - 1, x1 = Math.max(...columns) + 2, y0 = Math.min(...rows) - 1, y1 = Math.max(...rows) + 2;
      const x = Math.max(0, Math.floor((x0 - PAPER.x) * size)), y = Math.max(0, Math.floor((y0 - PAPER.y) * size));
      const region = { x, y, w: Math.min(w, Math.ceil((x1 - PAPER.x) * size)) - x, h: Math.min(h, Math.ceil((y1 - PAPER.y) * size)) - y };
      ctx.save();
      ctx.beginPath();
      ctx.rect(region.x, region.y, region.w, region.h);
      ctx.clip();
      ctx.fillStyle = '#000';
      ctx.fillRect(region.x, region.y, region.w, region.h);
      ctx.globalCompositeOperation = 'lighten';
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const mark of marks) {
        const column = columnOf(mark.square), row = rowOf(mark.square);
        if (column < x0 - 1 || column > x1 || row < y0 - 1 || row > y1) continue;
        const grey = Math.round((mark.strength ?? 1) * 255);
        ctx.save();
        ctx.translate((column - PAPER.x) * size, (row - PAPER.y) * size);
        const stroke = (color: string, wide: number): void => { ctx.strokeStyle = ctx.fillStyle = color; draw(ctx, mark, size, wide * size); };
        if (mark.ink && clears) stroke(`rgb(${Math.round(grey * CLEARED)},0,0)`, CLEARING);
        else stroke(`rgb(${grey},0,0)`, width * (0.8 + 0.35 * (mark.strength ?? 0.57)));
        if (mark.ink) stroke('rgb(0,255,0)', width);
        ctx.restore();
      }
      ctx.restore();
      return region;
    },
  };
}
