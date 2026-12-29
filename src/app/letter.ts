/** The top sheet: a person writes one character in each square and breaks lines between words. */
import { COLUMNS, type InkMark } from '../contracts.ts';
import { TEXT_LIMIT } from '../db/limits.ts';

const MARGIN = 1, FIRST_ROW = 2, LAST_ROW = COLUMNS - 1;
const WIDTH = COLUMNS - 2 * MARGIN;
/** Up to this many lines there is a free row between them. */
const AIRY = 13;

const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** What a person counts as one character. */
export const characters = (text: string): string[] => (segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : Array.from(text));
export const byteLength = (text: string): number => new TextEncoder().encode(text).length;

function lines(text: string): string[][] {
  return text.split('\n').flatMap((paragraph) => {
    const found: string[][] = [[]];
    for (const word of paragraph.split(/(?<= )/)) {
      let rest = characters(word);
      const visible = word.trimEnd() ? characters(word.trimEnd()).length : 0;
      if (found.at(-1)!.length + visible > WIDTH && visible <= WIDTH) found.push([]);
      while (rest.length) {
        const line = found.at(-1)!;
        const room = WIDTH - line.length;
        if (room <= 0) { if (!rest.join('').trim()) break; found.push([]); continue; }
        line.push(...rest.slice(0, room));
        rest = rest.slice(room);
      }
    }
    return found;
  });
}

export function inkOf(text: string): InkMark[] {
  const all = lines(text), step = all.length <= AIRY ? 2 : 1;
  return all.flatMap((line, row) => line.flatMap((letter, column): InkMark[] => {
    const square = (FIRST_ROW + row * step) * COLUMNS + MARGIN + column;
    return letter.trim() ? [{ square, text: letter, seed: square, squares: 1 }] : [];
  }));
}

const fits = (text: string): boolean => byteLength(text) <= TEXT_LIMIT && lines(text).length <= LAST_ROW - FIRST_ROW;

/** The longest beginning that fits on the sheet and in the notebook. Never cuts a character in half. */
export function fitting(text: string, enough = fits): string {
  if (enough(text)) return text;
  const all = characters(text);
  let low = 0, high = all.length;
  while (low < high) { const middle = Math.ceil((low + high) / 2); if (enough(all.slice(0, middle).join(''))) low = middle; else high = middle - 1; }
  return all.slice(0, low).join('');
}
