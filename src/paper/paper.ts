import { COLUMNS } from '../contracts.ts';
import { PAPER, type Place, clamp, ease, fit } from './geometry.ts';
import { TEAR } from './curl.ts';
import { STAMP, createLead } from './lead.ts';
import { createCoverage } from './coverage.ts';
import type { Frame, LivePaper, PaperOptions, Surface, View } from './surface.ts';
import { createWebgl } from './webgl.ts';
import { createFlat } from './flat.ts';

export type { LivePaper, PaperOptions } from './surface.ts';

export const PICTURE = { w: 1080, h: 1350 } as const;
const whole = ({ w, h }: { w: number; h: number }): Place => { const { x, y, square } = fit(w, h, 40); return { square, x: Math.round(x), y: Math.round(y) }; };
/** Never more pixels than this on screen, nor more than this for the height of the paper. */
const MOST = 4_600_000, TALLEST = 1700;
const FADE = 260;
/** A sheet that lands takes its time. */
const LAND = 1000;

/**
 * The pad on a canvas. The canvas is see-through around it, and should be larger than the pad for the sheet to fly.
 * write() after a tear puts a new sheet on top.
 */
export function createPaper(canvas: HTMLCanvasElement, options: PaperOptions & { readonly force?: 'canvas' }): LivePaper {
  const { drawMark, place: choose = fit, desk = '#d9dfe6', groove = 0.115, pen = 0.105, memory, force } = options;
  const looks = { drawMark, groove, pen };
  const lead = createLead(), coverage = createCoverage();
  const state = { frames: 0, pace: 0, ratio: 1, stamps: 0 };
  let place: Place = { x: 0, y: 0, square: 1 };
  let ink = memory?.ink ?? [], grooves = memory?.grooves ?? [];
  let topped = memory?.topped ?? true, rubbed = false, gone = false, asked = 0;
  let quality = 1, slow = 0, last = 0, since = 0;
  let log = new Float32Array(STAMP * 4096), logged = 0, cleanings = 0;
  let tearing: { readonly start: number; readonly reduced: boolean; /** The same way, backwards. */ readonly lands: boolean; readonly left: Promise<void>; done(): void } | undefined;

  const ask = (): void => { if (asked || gone) return; since = performance.now(); asked = requestAnimationFrame(paint); };
  const gl = force ? null : canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  const surface: Surface = gl ? createWebgl(canvas, gl, looks, ask) : createFlat(canvas, looks);

  const view = (tear = 0, fade = 1): View => ({ ink, grooves, graphite: log.subarray(0, logged), cleanings, topped, rubbed, tear, fade });

  function layout(): void {
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    if (gone || !w || !h) return;
    place = choose(w, h);
    const ratio = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(MOST / (w * h)), TALLEST / (PAPER.h * place.square)) * quality;
    state.ratio = ratio;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    surface.layout({ x: place.x * ratio, y: place.y * ratio, square: place.square * ratio });
    ask();
  }

  function paint(time: number): void {
    asked = 0;
    if (gone) return;
    measure(time);
    let tear = 0, fade = 1;
    if (tearing) {
      const passed = Math.max(0, time - tearing.start);
      const share = passed / (tearing.reduced ? FADE : tearing.lands ? LAND : TEAR), away = tearing.lands ? 1 - ease(0, 1, share) : share;
      if (tearing.reduced) fade = clamp(1 - away);
      else { tear = Math.max(1e-4, away); fade = clamp((1 - tear) / 0.1); }
      if (share >= 1) { finish(); tear = 0; fade = 1; }
    }
    surface.draw(view(tear, fade));
    state.frames++;
    if (tearing) ask();
  }

  function finish(): void {
    if (tearing?.lands) { grooves = ink; clean(); }
    topped = false;
    if (rubbed) { rubbed = false; clean(); }
    tearing?.done();
    tearing = undefined;
  }

  function clean(): void { coverage.clean(); logged = state.stamps = 0; cleanings++; ask(); }

  function tear(reduced: boolean): Promise<void> {
    if (!topped || gone) return Promise.resolve();
    if (tearing) return tearing.left;
    return move(reduced, false);
  }

  function move(reduced: boolean, lands: boolean): Promise<void> {
    const { promise, resolve } = later();
    tearing = { start: performance.now(), reduced, lands, left: promise, done: resolve };
    if (document.hidden) finish();
    ask();
    return promise;
  }

  /** How long a frame that was asked for takes to come tells how fast this device is. Fewer pixels are better than a late pencil. */
  function measure(time: number): void {
    const gap = time - Math.max(last, since);
    last = time;
    if (gap < 0 || gap > 1000) return;
    state.pace += (gap - state.pace) * 0.1;
    slow = gap > 27 ? slow + Math.min(3, gap / 27) : Math.max(0, slow - 0.5);
    if (slow > 14 && quality > 0.5) { quality *= 0.75; slow = 0; layout(); }
  }

  function remember(stamps: Float32Array): void {
    if (!stamps.length) return;
    if (logged + stamps.length > log.length) { const wider = new Float32Array(Math.max(log.length * 2, logged + stamps.length)); wider.set(log); log = wider; }
    log.set(stamps, logged);
    logged += stamps.length;
    state.stamps = logged / STAMP;
    ask();
  }

  if (memory) remember(coverage.add(memory.graphite));
  layout();

  return {
    kind: surface.kind, state,
    write(marks) { if (tearing) finish(); ink = marks.map((mark) => ({ ...mark, ink: true })); topped = true; ask(); },
    press(marks) { grooves = marks; ask(); },
    clean,
    rub(from, to, pressure) {
      if (rubbed) return;
      remember(coverage.add(lead.move(from, to, pressure)));
    },
    covered: coverage.covered,
    tear: ({ reduced }) => tear(reduced),
    turn(marks, { reduced }) {
      if (tearing) finish();
      if (!topped) { ink = grooves; rubbed = topped = true; }
      grooves = marks;
      return tear(reduced);
    },
    lay(marks, { reduced }) {
      if (tearing) finish();
      if (gone) return Promise.resolve();
      ink = marks;
      topped = true;
      return move(reduced, true);
    },
    resize: layout,
    look(at) {
      place = at;
      const { ratio } = state;
      surface.aim({ x: at.x * ratio, y: at.y * ratio, square: at.square * ratio });
      ask();
    },
    memory: () => ({ ink, grooves, topped: topped && !tearing && !rubbed, graphite: log.slice(0, logged) }),
    picture({ w, h, place: at }: Frame = { ...PICTURE, place: whole(PICTURE) }) {
      const color = document.createElement('canvas');
      color.width = w; color.height = h;
      const ctx = color.getContext('2d');
      if (!ctx || gone) return Promise.reject(new Error('No picture'));
      ctx.fillStyle = desk;
      ctx.fillRect(0, 0, w, h);
      try { surface.picture(view(), ctx, at); } catch (error) { return Promise.reject(error as Error); }
      ask();
      return new Promise((done, fail) => color.toBlob((blob) => (blob ? done(blob) : fail(new Error('No picture'))), 'image/png'));
    },
    destroy() { cancelAnimationFrame(asked); gone = true; tearing?.done(); surface.destroy(); },
    toSheet(clientX, clientY) {
      const box = canvas.getBoundingClientRect(), side = COLUMNS * place.square;
      return [(clientX - box.left - place.x) / side, (clientY - box.top - place.y) / side];
    },
    place: () => place,
    angle: () => lead.angle,
  };
}

function later(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
