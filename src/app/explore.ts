/** The page of the file as a map: pick a part, a square, or walk with the arrow keys. */
import { COLUMNS, PAGE_SIZE, type Glyph, type Sheet, type Span, type SpanKind } from '../contracts.ts';
import { BROKEN, liveGlyphs, residueGlyphs } from '../db/glyphs.ts';
import { paint, squaresInLine } from '../hand/draw.ts';
import type { Words } from '../words/shape.ts';
import { drawMark } from './desk.ts';

const TINT: Readonly<Record<SpanKind, string>> = {
  'page-header': '#8fa3ba', 'cell-pointer': '#b7cadd', 'never-used': '#fbfdff', label: '#dde4ec',
  text: '#d3e0fa', 'torn-label': '#4a6cc0', residue: '#b4bac2', fragment: '#e9d9a0',
};
const ORDER: readonly SpanKind[] = ['residue', 'torn-label', 'text', 'label', 'cell-pointer', 'page-header', 'never-used', 'fragment'];

export function createExplorer(root: HTMLElement, words: Words): (sheet?: Sheet, before?: boolean) => void {
  const canvas = root.querySelector('canvas')!, board = root.querySelector<HTMLElement>('.board')!, readout = root.querySelector<HTMLElement>('.readout')!, list = root.querySelector<HTMLElement>('.parts')!;
  const { parts, square: describe, count } = words.below, intro = root.querySelector('p')!;
  // Fingers need no advice about keys.
  const advice = matchMedia('(pointer: coarse)').matches ? '' : words.below.closeKeys;
  let sheet: Sheet | undefined, glyphs: Glyph[] = [], chosen: SpanKind | undefined, at = -1, seen = false, drawn = false;

  const spanAt = (square: number): Span => sheet!.spans.find(({ start, end }) => square >= start && square < end)!;
  const glyphAt = (square: number): Glyph | undefined => glyphs.find(({ offset, bytes }) => square >= offset && square < offset + bytes);

  function draw(): void {
    if (!sheet || !seen) return;
    drawn = true;
    const ratio = Math.min(3, devicePixelRatio || 1), size = (canvas.clientWidth * ratio) / COLUMNS;
    if (!size) return;
    canvas.width = canvas.height = Math.round(size * COLUMNS);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const boxes = ({ start, end }: { start: number; end: number }, each: (x: number, y: number, w: number) => void): void => {
      for (let from = start; from < end;) { const to = Math.min(end, (Math.floor(from / COLUMNS) + 1) * COLUMNS); each((from % COLUMNS) * size, Math.floor(from / COLUMNS) * size, (to - from) * size); from = to; }
    };
    for (const span of sheet.spans) {
      ctx.fillStyle = TINT[span.kind];
      ctx.globalAlpha = chosen && chosen !== span.kind ? 0.28 : 1;
      boxes(span, (x, y, w) => ctx.fillRect(x, y, w, size));
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(96,132,176,.4)';
    for (let i = 0; i <= COLUMNS; i++) { const line = Math.min(canvas.width - 1, Math.round(i * size)); ctx.fillRect(line, 0, 1, canvas.height); ctx.fillRect(0, line, canvas.width, 1); }
    const taken = new Set<number>();
    const put = (text: string, offset: number, squares: number, color: string): void => {
      ctx.save();
      ctx.globalAlpha = chosen && chosen !== spanAt(offset).kind ? 0.35 : 1;
      ctx.translate((offset % COLUMNS) * size, Math.floor(offset / COLUMNS) * size);
      ctx.strokeStyle = ctx.fillStyle = color;
      drawMark(ctx, { text, square: offset, seed: offset, squares, compact: true }, size, Math.max(size * 0.085, ratio * 0.9));
      ctx.restore();
    };
    for (const { text, offset, bytes } of glyphs) {
      for (let i = 0; i < bytes; i++) taken.add(offset + i);
      put(text, offset, squaresInLine(text, offset), spanAt(offset).kind === 'text' ? '#2444a8' : '#1b2430');
    }
    sheet.bytes.forEach((byte, offset) => {
      if (!byte || taken.has(offset)) return;
      ctx.strokeStyle = spanAt(offset).kind === 'torn-label' ? '#fff' : '#48566a';
      paint(ctx, '\x01', { x: (offset % COLUMNS) * size, y: Math.floor(offset / COLUMNS) * size, size, seed: offset, squares: 1 });
    });
    if (chosen) {
      ctx.strokeStyle = '#1b2430';
      ctx.lineWidth = Math.max(2, ratio * 1.5);
      for (const span of sheet.spans) if (span.kind === chosen) boxes(span, (x, y, w) => ctx.strokeRect(x, y, w, size));
    }
    if (at >= 0) {
      ctx.strokeStyle = '#1b2430';
      ctx.lineWidth = ratio * 3;
      ctx.strokeRect((at % COLUMNS) * size - ratio, Math.floor(at / COLUMNS) * size - ratio, size + 2 * ratio, size + 2 * ratio);
    }
  }

  function tellSquare(): string {
    const { kind } = spanAt(at), glyph = glyphAt(at), text = glyph && glyph.text.trim() && glyph.text !== BROKEN ? glyph.text : '';
    return `${describe(at, sheet!.bytes[at] ?? 0, text)} ${parts[kind].name}: ${parts[kind].about}`;
  }

  function choose(square: number): void {
    at = Math.min(PAGE_SIZE - 1, Math.max(0, square));
    chosen = undefined;
    const told = tellSquare();
    readout.textContent = told;
    board.setAttribute('aria-valuenow', String(at + 1));
    board.setAttribute('aria-valuetext', told);
    mark();
    draw();
  }

  function mark(): void { for (const each of list.querySelectorAll('button')) each.setAttribute('aria-pressed', String(each.value === chosen)); }

  function fill(): void {
    list.replaceChildren(...ORDER.flatMap((kind) => {
      const bytes = sheet!.spans.filter((span) => span.kind === kind).reduce((sum, { start, end }) => sum + end - start, 0);
      if (!bytes) return [];
      const item = document.createElement('li'), button = document.createElement('button'), swatch = document.createElement('i'), name = document.createElement('b'), size = document.createElement('span'), about = document.createElement('span');
      button.type = 'button';
      button.value = kind;
      swatch.style.background = TINT[kind];
      name.textContent = parts[kind].name;
      size.textContent = count(bytes);
      size.className = 'bytes';
      about.textContent = parts[kind].about;
      about.className = 'about';
      button.append(swatch, name, size, about);
      item.append(button);
      return [item];
    }));
    mark();
  }

  list.addEventListener('click', (event) => {
    const pressed = (event.target as Element).closest('button');
    if (!pressed) return;
    chosen = chosen === pressed.value ? undefined : (pressed.value as SpanKind);
    at = -1;
    readout.textContent = advice;
    mark();
    draw();
  });
  board.addEventListener('click', (event) => {
    const box = canvas.getBoundingClientRect();
    choose(Math.floor((event.clientY - box.top) / (box.height / COLUMNS)) * COLUMNS + Math.floor((event.clientX - box.left) / (box.width / COLUMNS)));
  });
  board.addEventListener('keydown', (event) => {
    const step: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS, Home: -PAGE_SIZE, End: PAGE_SIZE };
    const move = step[event.key];
    if (move === undefined) return;
    event.preventDefault();
    const letter = sheet?.spans.find(({ kind }) => kind === 'residue')?.start ?? 0;
    choose(at < 0 ? letter : Math.abs(move) === COLUMNS && (at + move < 0 || at + move >= PAGE_SIZE) ? at : at + move);
  });
  new ResizeObserver(() => draw()).observe(canvas);
  new IntersectionObserver((entries) => { seen = entries.some(({ isIntersecting }) => isIntersecting); if (seen && !drawn) draw(); }, { rootMargin: '300px' }).observe(root);

  return (next, before = false) => {
    root.classList.toggle('waiting', !next);
    if (!next) return;
    intro.textContent = before ? words.below.closeBefore : words.below.closeIntro;
    sheet = next;
    glyphs = [...liveGlyphs(next), ...residueGlyphs(next)];
    at = -1;
    drawn = false;
    readout.textContent = advice;
    if (chosen && !next.spans.some(({ kind }) => kind === chosen)) chosen = undefined;
    fill();
    draw();
  };
}
