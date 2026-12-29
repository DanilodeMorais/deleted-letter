import { HOLES, PAPER, type Place, clamp, ease } from './geometry.ts';
import { ROWS, curl } from './curl.ts';
import { LENGTH, STAMP, WIDTH, touch } from './lead.ts';
import { createDrawn } from './marks.ts';
import type { PaperOptions, Surface, View } from './surface.ts';

/** Small enough for a processor to follow the hand. */
const FINEST = 24;

function noise(width: number, height: number, cell: number, seed: number, into: Float32Array, weight: number): void {
  const across = Math.ceil(width / cell) + 2, spots = new Float32Array(across * (Math.ceil(height / cell) + 2));
  let state = seed;
  for (let i = 0; i < spots.length; i++) { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; spots[i] = state / 4294967296; }
  for (let y = 0; y < height; y++) {
    const v = y / cell, j = Math.floor(v), b = v - j;
    for (let x = 0; x < width; x++) {
      const u = x / cell, i = Math.floor(u), a = u - i, at = j * across + i;
      const up = (spots[at] ?? 0) * (1 - a) + (spots[at + 1] ?? 0) * a, down = (spots[at + across] ?? 0) * (1 - a) + (spots[at + across + 1] ?? 0) * a;
      into[y * width + x] = (into[y * width + x] ?? 0) + (up * (1 - b) + down * b) * weight;
    }
  }
}

interface Pad { readonly low: HTMLCanvasElement; readonly top: HTMLCanvasElement; update(view: View): void }

/** The same paper and the same lead without a graphics card: a height for each pixel, and graphite where the lead reaches it. */
function createPad(size: number, { drawMark, groove, pen }: Required<Pick<PaperOptions, 'drawMark' | 'groove' | 'pen'>>): Pad {
  const w = Math.round(PAPER.w * size), h = Math.round(PAPER.h * size);
  const grain = new Float32Array(w * h), lead = new Float32Array(w * h);
  noise(w, h, Math.max(1.3, size * 0.055), 5, grain, 0.6);
  noise(w, h, Math.max(1, size * 0.032), 9, grain, 0.4);
  const make = (): CanvasRenderingContext2D => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    return ctx;
  };
  const low = make(), top = make();
  const pressed = createDrawn(size, w, h, drawMark, groove, { read: true, clears: true }), written = createDrawn(size, w, h, drawMark, pen, { read: true });
  const depth = new Uint8Array(w * h), wetted = new Uint8Array(w * h), ink = new Uint8Array(w * h);
  let done = 0, washed = 0, fresh = true, torn = false;

  function read(from: HTMLCanvasElement, into: Uint8Array, channel: 0 | 1): void {
    const data = from.getContext('2d')?.getImageData(0, 0, w, h).data;
    if (data) for (let i = 0; i < into.length; i++) into[i] = data[i * 4 + channel] ?? 0;
  }

  function shade(ctx: CanvasRenderingContext2D, marks: Uint8Array, x0: number, y0: number, x1: number, y1: number): void {
    const width = x1 - x0, height = y1 - y0;
    if (width <= 0 || height <= 0) return;
    const out = ctx.createImageData(width, height), { data } = out, isTop = ctx === top;
    for (let y = y0; y < y1; y++) {
      const row = y / size + PAPER.y, ruledY = Math.abs(row - Math.round(row)) * size < 0.5 && row > -0.1 && row < 32.1;
      for (let x = x0; x < x1; x++) {
        const at = y * w + x, column = x / size + PAPER.x;
        const inside = column > -0.1 && column < 32.1 && row > -0.1 && row < 32.1;
        const g = grain[at] ?? 0, mark = (marks[at] ?? 0) / 255, wet = isTop ? mark : (wetted[at] ?? 0) / 255, slope = ((marks[at + 1] ?? 0) - (marks[at - 1] ?? 0)) / 255;
        const light = 1 + (g - (grain[at - 1] ?? g)) * 0.09 + slope * 0.03 - column * 0.0014 - (!isTop && row > HOLES && row < HOLES + 0.2 ? 0.1 : 0);
        let r = 245 * light, gr = 249 * light, b = 254 * light;
        if (inside && (ruledY || Math.abs(column - Math.round(column)) * size < 0.5)) { r = r * 0.5 + 77; gr = gr * 0.5 + 96; b = b * 0.5 + 116; }
        const e = isTop ? 0 : lead[at] ?? 0;
        if (e > 0.003) {
          const reach = 0.88 - 0.83 * e ** 0.7, held = ease(reach - 0.34, reach + 0.42, 0.5 + (g - 0.5) * 1.3 - mark * 1.5);
          const dark = clamp(held * (0.3 + 0.62 * e) * 1.16, 0, 0.94), stone = 128 - 56 * dark;
          r += (stone - r) * dark; gr += (stone + 3 - gr) * dark; b += (stone + 8 - b) * dark;
        }
        if (wet > 0.05) { const a = clamp(wet * 1.2) * 0.95, k = ease(0.1, 0.5, e); r += (30 + 98 * k - r) * a; gr += (56 + 100 * k - gr) * a; b += (164 + 71 * k - b) * a; }
        const i = ((y - y0) * width + x - x0) * 4;
        data[i] = r; data[i + 1] = gr; data[i + 2] = b; data[i + 3] = isTop && row < HOLES ? 0 : 255;
      }
    }
    ctx.putImageData(out, x0, y0);
  }

  function rub(stamps: Float32Array): void {
    const reach = LENGTH / 2;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let s = 0; s < stamps.length; s += STAMP) {
      const [sx = 0, sy = 0, angle = 0, amount = 0] = stamps.subarray(s, s + STAMP);
      const cos = Math.cos(angle), sin = Math.sin(angle), cx = (sx - PAPER.x) * size, cy = (sy - PAPER.y) * size;
      const rx = (Math.abs(cos) * reach + Math.abs(sin) * WIDTH / 2) * size, ry = (Math.abs(sin) * reach + Math.abs(cos) * WIDTH / 2) * size;
      const left = Math.max(0, Math.floor(cx - rx)), right = Math.min(w, Math.ceil(cx + rx)), up = Math.max(0, Math.floor(cy - ry)), down = Math.min(h, Math.ceil(cy + ry));
      x0 = Math.min(x0, left); x1 = Math.max(x1, right); y0 = Math.min(y0, up); y1 = Math.max(y1, down);
      for (let y = up; y < down; y++) for (let x = left; x < right; x++) {
        const dx = (x + 0.5 - cx) / size, dy = (y + 0.5 - cy) / size, v = (dy * cos - dx * sin) * 2 / WIDTH;
        if (v * v >= 1) continue;
        const u = (dx * cos + dy * sin) / reach, at = y * w + x, before = lead[at] ?? 0;
        lead[at] = before + amount * touch(u, v) * (1 + 0.35 * Math.sin(u * 17) * Math.sin(u * 7 + 1)) * (1 - before);
      }
    }
    shade(low, depth, x0, y0, x1, y1);
  }

  return {
    low: low.canvas, top: top.canvas,
    update({ ink: letters, grooves, graphite, cleanings, topped, rubbed }) {
      const leaving = rubbed && !torn, cleaned = cleanings !== washed || leaving;
      if (leaving) { top.drawImage(low.canvas, 0, 0); top.clearRect(0, 0, w, Math.round((HOLES - PAPER.y) * size)); }
      torn = rubbed;
      const changed = pressed.set(grooves);
      if (cleaned) { lead.fill(0); done = 0; washed = cleanings; }
      if (changed) { read(pressed.canvas, depth, 0); read(pressed.canvas, wetted, 1); }
      if (changed || cleaned || fresh) shade(low, depth, 0, 0, w, h);
      if (rubbed) { fresh = true; return; }
      if (graphite.length > done) { rub(graphite.subarray(done)); done = graphite.length; }
      if (!topped) return;
      const region = written.set(letters);
      if (region) read(written.canvas, ink, 1);
      if (region || fresh) shade(top, ink, 0, 0, w, h);
      fresh = false;
    },
  };
}

export function createFlat(canvas: HTMLCanvasElement, options: Required<Pick<PaperOptions, 'drawMark' | 'groove' | 'pen'>>): Surface {
  const ctx = canvas.getContext('2d');
  let place: Place = { x: 0, y: 0, square: 1 }, pad: Pad | undefined, sized = 0;

  function scene(ctx: CanvasRenderingContext2D, pad: Pad, { topped, tear, fade }: View, { x, y, square }: Place): void {
    const left = x + PAPER.x * square, up = y + PAPER.y * square, w = PAPER.w * square, h = PAPER.h * square;
    ctx.save();
    for (const [color, blur, dx, dy] of [['rgba(43,54,71,.3)', 1.6, 0.7, 0.6], ['rgba(43,54,71,.4)', 0.3, 0.12, 0.14]] as const) {
      ctx.shadowColor = color; ctx.shadowBlur = blur * square; ctx.shadowOffsetX = dx * square; ctx.shadowOffsetY = dy * square;
      ctx.fillStyle = '#d5dae1';
      ctx.fillRect(left, up, w, h);
    }
    ctx.restore();
    for (let i = 4; i > 0; i--) { ctx.fillStyle = i % 2 ? '#dde2e8' : '#c3c9d1'; ctx.fillRect(left + i * 0.05 * square, up + i * 0.06 * square, w, h); }
    ctx.drawImage(pad.low, left, up, w, h);
    if (!topped) return;
    ctx.save();
    ctx.globalAlpha = fade;
    if (tear <= 0) { ctx.drawImage(pad.top, left, up, w, h); return ctx.restore(); }
    const { start, end, side } = curl(tear, true), step = (end - start) / (ROWS - 1), scale = pad.top.width / PAPER.w;
    // Its shadow: the outline of the part in the air, further away the higher it is.
    let top = Infinity, bottom = -Infinity, high = 0;
    for (let i = 0; i < ROWS; i++) if ((side[i * 3 + 1] ?? 0) > 0.05) { const at = side[i * 3] ?? 0; top = Math.min(top, at); bottom = Math.max(bottom, at); high = Math.max(high, side[i * 3 + 1] ?? 0); }
    if (high > 0) {
      ctx.save();
      ctx.shadowColor = `rgba(43,54,71,${(0.42 - high * 0.005).toFixed(3)})`; ctx.shadowBlur = (0.8 + high * 0.08) * square;
      // Drawn outside the canvas, so that only the shadow is seen.
      ctx.shadowOffsetX = canvas.width * 2 + high * 0.15 * square; ctx.shadowOffsetY = (0.4 + high * 0.12) * square;
      ctx.fillRect(left - canvas.width * 2, y + top * square, w, (bottom - top) * square);
      ctx.restore();
    }
    for (let i = 0; i < ROWS - 1; i++) {
      const [a = 0, z = 0, angle = 0, b = 0, after = 0] = side.subarray(i * 3, i * 3 + 5);
      const near = 128 / (128 - z), from = (start + i * step - PAPER.y) * scale, tall = step * scale;
      const middle = left + w / 2, wide = w * near, eye = y + 15 * square;
      // Each strip ends exactly where the next one begins, or the desk would show between them.
      const one = Math.round(eye + (y + a * square - eye) * near), two = Math.round(eye + (y + b * square - eye) * 128 / (128 - after));
      const y0 = Math.min(one, two), deep = Math.max(1, Math.abs(two - one));
      if (from < 0 || from + tall > pad.top.height) continue;
      ctx.drawImage(pad.top, 0, from, pad.top.width, tall, middle - wide / 2, y0, wide, deep);
      // The back of the paper, or the shade on the bend.
      const back = Math.cos(angle) < 0;
      ctx.fillStyle = back ? 'rgba(233,237,242,.84)' : `rgba(43,54,71,${(0.12 * Math.sin(angle)).toFixed(3)})`;
      ctx.fillRect(middle - wide / 2, y0, wide, deep);
    }
    ctx.restore();
  }

  return {
    kind: 'canvas',
    layout(next) {
      place = next;
      const size = Math.min(FINEST, next.square);
      if (!pad || Math.abs(size - sized) > 1e-6) { sized = size; pad = createPad(size, options); }
    },
    aim(next) { place = next; },
    draw(view) {
      if (!ctx || !pad) return;
      pad.update(view);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      scene(ctx, pad, view, place);
    },
    picture(view, onto, at) {
      const own = createPad(at.square, options);
      own.update(view);
      scene(onto, own, view, at);
    },
    destroy() { pad = undefined; },
  };
}
