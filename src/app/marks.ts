/** From the bytes of the page to what is pressed on the paper. Nothing here knows what the letter should say. */
import { COLUMNS, type Glyph, type Groove, type Sheet } from '../contracts.ts';
import { liveGlyphs, residueGlyphs } from '../db/glyphs.ts';
import { squaresInLine } from '../hand/draw.ts';

/** The letter is pressed harder than the rest, so that the eye finds it first. The page says so below the story. */
const LETTER = 1, NOTE = 0.36, SIGN = 0.2;

export interface Place { readonly start: number; readonly end: number; /** Its row in the table, while it was there. */ readonly row?: number }

/** Every byte that holds something becomes a mark. Zeros stay blank. */
export function groovesOf(sheet: Sheet, letter: Place, inked: ReadonlySet<number>): Groove[] {
  const taken = new Uint8Array(sheet.bytes.length);
  const marks: Groove[] = [];
  const add = ({ text, offset, bytes }: Glyph, strength: number, ink = false): void => {
    taken.fill(1, offset, offset + bytes);
    if (text.trim()) marks.push({ square: offset, text, seed: offset, squares: squaresInLine(text, offset), strength, ink, compact: true });
  };
  const rowAt = (offset: number): number => sheet.spans.find(({ start, end }) => offset >= start && offset < end)?.row ?? 0;
  const inLetter = (offset: number): boolean => offset >= letter.start && offset < letter.end;

  for (const glyph of residueGlyphs(sheet)) add(glyph, inLetter(glyph.offset) ? LETTER : NOTE);
  for (const glyph of liveGlyphs(sheet)) {
    const row = rowAt(glyph.offset), ink = inked.has(row);
    add(glyph, ink || row === letter.row ? LETTER : NOTE, ink);
  }
  sheet.bytes.forEach((byte, offset) => {
    if (byte && !taken[offset]) marks.push({ square: offset, text: '\x01', seed: offset, squares: 1, strength: SIGN });
  });
  return marks;
}

/** The picture halfway through a new record: its first bytes are there, and the old page is still under the rest. */
export function halfway(before: readonly Groove[], after: readonly Groove[], { start, end }: Place, reached: number): Groove[] {
  const written = (square: number): boolean => square >= start && square < reached;
  return [
    ...before.filter(({ square, squares = 1 }) => square + squares <= start || square >= Math.max(start, reached)),
    ...after.filter(({ square }) => written(square) && square < end),
  ];
}

/** The first line of a stretch, for the eye to follow: from a square to another one in the same row. */
export function lineOf(from: number, to: number): { readonly from: number; readonly to: number } {
  return { from, to: Math.min(to, (Math.floor(from / COLUMNS) + 1) * COLUMNS) };
}

/** Whole rows around some squares, in sheet units. */
export function rows(from: number, to: number, above = 0, below = 0): { x: number; y: number; w: number; h: number } {
  const top = Math.max(0, Math.floor(from / COLUMNS) - above), bottom = Math.min(COLUMNS, Math.floor(Math.max(from, to - 1) / COLUMNS) + 1 + below);
  return { x: 0, y: top / COLUMNS, w: 1, h: (bottom - top) / COLUMNS };
}
