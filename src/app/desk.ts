/** The pad on the table, with the pencil and the pen: what moves and what the hand does. */
import { COLUMNS, type InkMark } from '../contracts.ts';
import { paint, penPaths, squaresOf, written } from '../hand/draw.ts';
import { canDraw } from '../hand/letters.ts';
import { PAPER, type Place } from '../paper/geometry.ts';
import { type RubOptions, autoRub } from '../paper/hatch.ts';
import type { DrawMark } from '../paper/marks.ts';
import { type LivePaper, createPaper } from '../paper/paper.ts';
import type { Memory } from '../paper/surface.ts';
import { type Tool, createPen, createPencil } from '../paper/pencil.ts';
import { stamped } from './emoji.ts';
import type { Run } from './run.ts';

export type Point = readonly [x: number, y: number];
type Area = Parameters<typeof autoRub>[1];

/** A finger covers what is under it, so the lead works above and to the left of it. In CSS pixels. */
const FINGER = { x: -14, y: -42 } as const;
const HAND = 0.5;
/** How long to wait for a lost graphics card, in milliseconds. */
const PATIENCE = 2000;

export interface Desk {
  readonly paper: LivePaper;
  /** While true, the paper answers to the finger instead of scrolling the page. */
  letRub(allowed: boolean): void;
  /** Called while somebody rubs. */
  onRub: ((at: Point) => void) | undefined;
  rub(area: Area, options?: RubOptions): Promise<boolean>;
  /** The pencil goes to a place in the air. */
  bring(to: Point, duration: number, signal?: AbortSignal): Promise<void>;
  /** Off the writing, where it can be taken again. */
  setDown(below: number, signal?: AbortSignal): void;
  /** A small movement that says "your turn". */
  beckon(): void;
  /** The pencil goes to a place and waits there for the hand. */
  guide(to: Point): void;
  putPencilAway(): void;
  /** The tip of the pen, inside a mark being written. */
  penAt(mark: InkMark, until: number, down?: boolean): void;
  putPenAway(): void;
  /** On small screens the eye comes close, follows a line from its first square to its last, and goes back. */
  read(line: { readonly from: number; readonly to: number }, run: Pick<Run, 'animate'>): Promise<void>;
  /** Phones with an open keyboard: only the top of the sheet, as large as it can be. */
  close(up: boolean): void;
  layout(): void;
}

export const drawMark: DrawMark = (ctx, mark, size, width) => {
  const squares = mark.squares ?? squaresOf(mark.text);
  if (!canDraw(mark.text) && stamped(ctx, mark.text, size, squares)) return;
  paint(ctx, mark.text, { x: 0, y: 0, size, seed: mark.seed, squares, pen: width, pressure: true, compact: mark.compact ?? false });
};

/** What a square should measure, in CSS pixels, for writing to be read without effort. */
const READABLE = 21, CLOSEST = 2.1;

const smooth = (t: number): number => t * t * (3 - 2 * t);

export function createDesk(root: HTMLElement, stage: HTMLElement, still: () => boolean): Desk {
  let canvas = root.querySelector('canvas')!;
  let near = false;

  function place(): Place {
    const around = canvas.getBoundingClientRect(), box = stage.getBoundingClientRect();
    const air = Math.max(8, Math.min(26, box.width * 0.03));
    const wide = (box.width - 2 * air) / PAPER.w, tall = (box.height - air * 0.6) / (PAPER.h + 0.5);
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const free = near ? wide : Math.min(wide, tall);
    // Squares of whole pixels keep the printed lines even.
    const square = Math.max(4, Math.floor(free * ratio) / ratio);
    const x = box.left - around.left + (box.width - PAPER.w * square) / 2 - PAPER.x * square;
    const y = box.top - around.top + (near ? 0 : (box.height - (PAPER.h + 0.5) * square) / 2) - PAPER.y * square;
    return { x, y, square };
  }

  const options = { drawMark, place };
  /** A canvas that tried one kind of drawing cannot change its mind. */
  function plain(memory?: Memory): LivePaper {
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    return createPaper(canvas, { ...options, force: 'canvas', ...(memory ? { memory } : {}) });
  }
  let paper: LivePaper;
  try { paper = createPaper(canvas, options); } catch { paper = plain(); }

  // A lost graphics card usually returns at once. When it does not, the same sheet goes on without it.
  let lost: ReturnType<typeof setTimeout> | undefined;
  canvas.addEventListener('webglcontextlost', () => { lost = setTimeout(() => { const before = paper; paper = plain(before.memory()); before.destroy(); layout(); }, PATIENCE); });
  canvas.addEventListener('webglcontextrestored', () => clearTimeout(lost));
  // The pen of the paper reads from the layout, so tools go in a layer that never takes a click.
  const tools = root.querySelector<HTMLElement>('.tools')!;
  const pencil = createPencil(tools), pen = createPen(tools);
  const zone = root.querySelector<HTMLElement>('.rubbing')!;

  let lead: Point = [0.5, 0.5], held = false, shown = false;
  let nib: Point | undefined;
  const put = (tool: Tool, [x, y]: Point, angle: number, down: boolean): void => {
    const { x: left, y: top, square } = paper.place();
    tool.move(left + x * COLUMNS * square, top + y * COLUMNS * square, square, angle, down);
  };
  const show = (to: Point, down: boolean): void => { lead = to; shown = true; put(pencil, to, paper.angle(), down); };

  let from: Point | undefined, finger = 0;
  const tip = (event: PointerEvent): Point => event.pointerType === 'touch' ? paper.toSheet(event.clientX + FINGER.x, event.clientY + FINGER.y) : paper.toSheet(event.clientX, event.clientY);
  const pressure = (event: PointerEvent): number => event.pointerType === 'pen' && event.pressure ? Math.max(0.25, event.pressure) : HAND;

  zone.addEventListener('pointerdown', (event) => {
    if (held || event.button > 0) return;
    held = true;
    finger = event.pointerId;
    try { zone.setPointerCapture(finger); } catch { /* It was lifted already. */ }
    stop.abort();
    from = tip(event);
    paper.rub(from, from, pressure(event));
    show(from, true);
    desk.onRub?.(from);
  });
  zone.addEventListener('pointermove', (event) => {
    if (held && event.pointerId !== finger) return;
    if (!held) { if (event.pointerType !== 'touch' && !busy) show(tip(event), false); return; }
    const steps = event.getCoalescedEvents?.() ?? [];
    for (const step of steps.length ? steps : [event]) {
      const to = tip(step);
      paper.rub(from ?? to, to, pressure(step));
      from = to;
    }
    if (from) { show(from, true); desk.onRub?.(from); }
  });
  const lift = (event: PointerEvent): void => { if (event.pointerId === finger && held) { held = false; from = undefined; show(lead, false); } };
  zone.addEventListener('pointerup', lift);
  zone.addEventListener('pointercancel', lift);
  // Some phones look only at this event to decide whether the page moves.
  zone.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });

  /** Cancels a movement of the pencil when a hand takes it. */
  let stop = new AbortController(), busy = 0;
  async function moving<T>(work: (signal: AbortSignal) => Promise<T>, outer?: AbortSignal): Promise<T> {
    stop.abort();
    stop = new AbortController();
    busy++;
    try { return await work(either(stop.signal, outer)); } finally { busy--; }
  }

  let top = 0;
  function layout(): void {
    paper.resize();
    top = stage.offsetTop;
    const { x, y, square } = paper.place();
    const foot = COLUMNS * square + y + square;
    Object.assign(zone.style, { left: `${x + PAPER.x * square}px`, top: `${y + PAPER.y * square}px`, width: `${PAPER.w * square}px`, height: `${foot - y - PAPER.y * square + 24}px` });
    if (shown) put(pencil, lead, paper.angle(), held);
    if (nib) put(pen, nib, 0.86, true);
  }
  new ResizeObserver(layout).observe(stage);
  new ResizeObserver(layout).observe(root);
  // With very large letters the buttons grow and push the stage, which keeps its size.
  new ResizeObserver(() => { if (stage.offsetTop !== top) layout(); }).observe(root.querySelector('.acts')!);
  layout();

  const desk: Desk = {
    get paper() { return paper; },
    onRub: undefined,
    letRub(allowed) {
      zone.hidden = !allowed;
      if (!allowed) { held = false; from = undefined; }
    },
    rub: (area, { signal, ...rest } = {}) => moving((own) => autoRub(paper, area, { ...rest, ...(still() ? { duration: 0 } : {}), signal: own, onMove: (at) => show(at, true) }).then((whole) => { if (!held && whole) show(lead, false); return whole; }), signal),
    bring: (to, duration, signal) => moving((own) => new Promise((done) => {
      const start = performance.now(), origin: Point = shown ? lead : [1.5, to[1] + 0.5];
      const frame = (now: number): void => {
        const t = duration && !still() ? Math.min(1, Math.max(0, now - start) / duration) : 1, k = smooth(t);
        if (own.aborted) return done();
        show([origin[0] + (to[0] - origin[0]) * k, origin[1] + (to[1] - origin[1]) * k - 0.05 * Math.sin(Math.PI * t)], false);
        if (t < 1) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    }), signal),
    setDown(below, signal) { if (!held) void desk.bring([0.93, Math.min(0.96, below + 0.05)], 500, signal); },
    beckon() {
      if (still() || held || busy) return;
      const base = lead;
      void moving((own) => new Promise<void>((done) => {
        const start = performance.now();
        const frame = (now: number): void => {
          const t = Math.min(1, Math.max(0, now - start) / 900);
          if (own.aborted) return done();
          const swing = Math.sin(t * Math.PI * 4) * (1 - t);
          show([base[0] + 0.018 * swing, base[1] - 0.026 * swing], false);
          if (t < 1) requestAnimationFrame(frame); else done();
        };
        requestAnimationFrame(frame);
      }));
    },
    guide(to) { if (!held) void desk.bring(to, 450).then(() => { if (!held) desk.beckon(); }); },
    putPencilAway() { stop.abort(); shown = false; pencil.hide(); },
    penAt(mark, until, down = true) {
      const path = penPaths(mark.text, mark.seed, mark.squares).map((each) => written(each, until)).filter((each) => each.length).at(-1)?.at(-1);
      const column = mark.square % COLUMNS + (path?.x ?? 0.5), row = Math.floor(mark.square / COLUMNS) + (path?.y ?? 0.6);
      const to: Point = [column / COLUMNS, row / COLUMNS];
      // The hand is heavier than the nib and does not follow every turn.
      nib = nib ? [nib[0] + (to[0] - nib[0]) * 0.6, nib[1] + (to[1] - nib[1]) * 0.6] : to;
      put(pen, nib, 0.86, down);
    },
    putPenAway() { nib = undefined; pen.hide(); },
    async read({ from, to }, run) {
      const wide = place(), zoom = Math.min(CLOSEST, READABLE / wide.square);
      if (still() || zoom < 1.25) return;
      const square = wide.square * zoom, view = canvas.clientWidth, row = Math.floor(from / COLUMNS);
      const first = from % COLUMNS, last = first + to - from, air = view / square / 2 - 1;
      // The middle of the screen goes from the first words to the last ones.
      const start = Math.min(first + air, (first + last) / 2), end = Math.max(last - air, (first + last) / 2);
      const middle = canvas.clientHeight * 0.44;
      const near = (column: number): Place => ({ square, x: view / 2 - column * square, y: middle - (row + 0.5) * square });
      const ways: readonly (readonly [to: Place, ms: number])[] = [[near(start), 850], [near(end), 350 + 75 * (end - start)], [near(end), 450], [wide, 800]];
      try {
        // One movement, so that one tap skips all of it.
        await run.animate(ways.reduce((sum, [, ms]) => sum + ms, 0), (t) => {
          let left = t * ways.reduce((sum, [, ms]) => sum + ms, 0), at = wide;
          for (const [to, ms] of ways) {
            const k = smooth(Math.min(1, left / ms)), from = at, mix = (a: number, b: number): number => a + (b - a) * k;
            at = { x: mix(from.x, to.x), y: mix(from.y, to.y), square: mix(from.square, to.square) };
            left -= ms;
            if (left <= 0) break;
          }
          paper.look(at);
          if (shown) put(pencil, lead, paper.angle(), false);
        });
      } finally { layout(); }
    },
    close(up) { near = up; layout(); },
    layout,
  };
  desk.letRub(false);
  return desk;
}

/** AbortSignal.any, which phones from before 2024 do not have. */
function either(one: AbortSignal, other?: AbortSignal): AbortSignal {
  if (!other) return one;
  const both = new AbortController();
  for (const each of [one, other]) {
    if (each.aborted) both.abort();
    else each.addEventListener('abort', () => both.abort(), { once: true });
  }
  return both.signal;
}
