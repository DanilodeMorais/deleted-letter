/** The letters, one pen movement at a time. Drawn upright in a 100 x 100 square; the slant is added once, for all. */
import type { Stroke } from '../contracts.ts';
import { readStrokes } from './curve.ts';

/** Lines of the hand, in squares: capitals, small letters, the line they stand on, tails. */
export const LINES = { cap: 0.06, small: 0.24, base: 0.78, tail: 1.02 } as const;
const SLANT = 0.11;

/** Alternates are apart by "|". */
const LETTERS: Readonly<Record<string, string>> = {
  a: '76,29 52,24l 21,53d 42,78r 75,39! ;77,25 75,61d 85,78r 104,65|74,28 50,24l 22,52d 41,78r 75,41;76,26 75,62d 86,78r 103,67|78,32 54,24l 20,53d 43,78r 76,39;78,26 75,59d 85,78r 105,63',
  b: '23,5 22,78! 24,48 54,24r 80,50d 50,78l 22,67',
  c: '79,36 55,24l 20,52d 54,78r 87,62',
  d: '76,29 52,24l 21,53d 42,78r 75,40;78,5 75,61d 85,78r 104,65',
  e: '22,53 58,51 78,38u 54,24l 20,52d 54,78r 90,62|22,55 61,50 78,37u 52,24l 20,52d 52,78r 90,62|21,55 58,52 79,38u 55,24l 21,53d 55,78r 92,60',
  f: '81,11 66,5l 47,24d 46,78;23,27 75,25',
  g: '76,29 52,24l 21,51d 42,75r 75,39;77,25 76,82d 47,102l 22,93',
  h: '23,5 22,78! 25,48 54,24r 76,47d 76,63d 86,78r 104,66',
  i: '30,29 50,25! 49,63d 63,78r 93,64;52,8 53,9|31,27 49,25! 49,64d 64,78r 94,63;51,7 53,8|28,30 50,25! 50,62d 63,78r 91,65;54,7 54,8',
  j: '33,28 57,25! 56,84d 35,102l 16,94;59,8 60,9',
  k: '24,5 22,78;74,25 25,56;40,47 82,78',
  l: '47,5 46,61d 62,78r 94,63',
  m: '12,26 12,78! 14,46 32,24r 47,45d 47,78! 49,46 68,24r 83,46d 83,64d 91,78r 105,67|11,25 12,78! 14,43 31,24r 48,43d 47,78! 50,43 69,24r 85,46d 85,78',
  n: '22,25 22,78! 24,48 54,24r 76,47d 76,63d 86,78r 104,66|22,26 22,78! 25,46 53,24r 77,46d 76,63d 87,78r 103,68|22,27 22,78! 25,49 56,24r 77,48d 77,61d 86,78r 105,64',
  o: '53,24l 19,52d 50,78r 81,50u 53,24l|49,24l 19,51d 49,78r 81,51u 49,24l|55,24l 20,53d 47,78r 80,48u 55,24l',
  p: '22,25 22,102;22,54 55,24r 81,50d 50,78l 22,68',
  q: '76,29 52,24l 21,52d 42,78r 75,39;77,25 75,102! 92,88',
  r: '28,25 27,78! 30,50 58,24r 80,34|26,26 27,78! 30,48 56,24r 79,33|30,27 28,78! 31,49 60,24r 81,35',
  s: '77,34 52,24l 26,38d 50,51 78,64d 50,78l 21,68|78,33 54,24l 27,37d 52,51 77,65d 48,78l 22,70|75,33 51,24l 25,38d 51,51 78,63d 52,78l 20,67',
  t: '47,10 45,61d 61,78r 93,64;22,27 77,25|46,11 45,62d 62,78r 94,65;23,25 78,25|48,9 45,60d 60,78r 92,65;21,28 76,24',
  u: '22,25 22,53d 43,78r 75,41;77,25 75,61d 85,78r 104,65',
  v: '19,25 48,78! 81,25',
  w: '8,25 28,78! 50,35! 70,78! 92,25',
  x: '21,26 80,78;78,25 20,78',
  y: '22,25 22,51d 43,75r 75,40;78,25 76,82d 47,102l 22,92',
  z: '22,26 78,25! 21,78! 82,77',
  A: '13,78 49,6! 87,78;26,54 74,53',
  B: '22,7 21,78;18,8 50,6r 75,23d 48,40l 22,40;50,40r 83,59d 48,78l 17,77',
  C: '83,20 56,6l 14,42d 56,78r 86,65',
  D: '22,7 21,78;16,7 46,6r 87,41d 45,78l 16,77',
  E: '79,7 24,7! 22,78! 82,77;24,41 70,40',
  F: '81,7 24,7! 22,78;24,42 70,41',
  G: '82,20 55,6l 14,42d 52,78r 82,48! 55,48',
  H: '20,6 19,78;82,6 81,78;20,42 81,41',
  I: '27,7 73,6;50,7 49,78;26,78 73,77',
  J: '40,7 85,6;66,7 65,57d 41,78l 16,62',
  K: '23,6 21,78;80,6 23,49;39,38 85,78',
  L: '25,6 22,78! 82,76',
  M: '11,78 17,6! 50,56! 83,6! 89,78',
  N: '19,78 20,6! 80,78! 82,6',
  O: '52,6l 13,42d 50,78r 87,42u 50,6l',
  P: '22,7 21,78;18,8 50,6r 81,26d 50,46l 22,45',
  Q: '52,6l 13,42d 50,78r 87,42u 50,6l;58,60 91,84',
  R: '22,7 21,78;18,8 50,6r 79,25d 50,44l 22,44;46,44 85,78',
  S: '80,18 53,6l 21,24d 50,41 82,59d 50,78l 16,66',
  T: '13,8 88,6;51,7 50,78',
  U: '19,6 18,51d 49,78r 81,51u 83,6',
  V: '14,6 48,78! 87,6',
  W: '6,6 27,78! 50,24! 71,78! 95,6',
  X: '18,6 84,78;83,6 15,78',
  Y: '15,6 49,43;85,6 49,43! 48,78',
  Z: '20,7 82,6! 16,78! 85,77',
  0: '51,7l 23,42d 50,78r 77,42u 49,7l',
  1: '28,24 53,7! 52,78',
  2: '23,24 50,7r 76,27d 20,78! 82,77',
  3: '24,15 50,7r 74,23d 50,40l 40,40;50,40r 79,59d 47,78l 19,67',
  4: '60,7 15,56! 86,55;64,34 63,78',
  5: '77,8 33,8! 28,40! 52,33r 81,55d 48,78l 19,68',
  6: '71,8 24,53d 51,78r 80,55u 53,35l 25,52',
  7: '19,9 81,8! 42,78;33,44 71,43',
  8: '51,7l 26,23d 50,41 80,60d 50,78l 20,60u 50,41 75,22u 51,7l',
  9: '76,27 48,48l 21,28u 50,7r 77,31d 46,78',
  '.': '35,76 37,78',
  ',': '37,75 38,80 29,91',
  ':': '42,41 44,43;41,76 43,78',
  ';': '43,41 45,43;43,75 44,80 35,91',
  '!': '43,6 42,57;41,76 42,78',
  '?': '24,21 49,7r 74,25d 50,45 48,59;47,76 48,78',
  '"': '38,8 37,24;62,8 61,24',
  "'": '51,8 50,24',
  '#': '40,16 32,72;68,16 60,72;20,34 82,33;17,56 79,55',
  $: '77,24 52,15l 25,28d 50,42 79,57d 50,70l 20,60;51,5 50,81',
  '%': '80,10 20,76;32,10l 17,24d 31,38r 46,24u 32,10l;69,48l 54,62d 68,76r 83,62u 69,48l',
  '&': '85,48 47,78l 19,60u 42,39 60,21u 46,6l 32,21d 52,52 86,78',
  '(': '64,4 38,42d 62,86',
  ')': '36,4 62,42d 38,86',
  '*': '50,16 50,50;34,24 66,42;66,24 34,42',
  '+': '50,26 50,68;24,47 76,47',
  '-': '26,50 74,49',
  '/': '78,5 22,84',
  '\\': '22,5 78,84',
  '<': '76,24 24,47! 76,70',
  '=': '23,39 77,38;23,56 77,55',
  '>': '24,24 76,47! 24,70',
  '@': '64,36 48,32l 32,50d 44,62r 64,38! 62,54d 74,60r 88,40u 52,10l 11,46d 50,84r 78,76',
  '[': '64,5 40,5! 40,85! 64,84',
  ']': '36,5 60,5! 60,85! 36,84',
  '^': '28,28 50,8! 72,28',
  _: '10,88 90,87',
  '`': '42,8 56,20',
  '{': '66,4 48,18d 36,44! 48,70d 66,86',
  '}': '34,4 52,18d 64,44! 52,70d 34,86',
  '|': '50,2 50,90',
  '~': '18,52 36,43r 64,53r 82,43',
  '¿': '51,33 51,35;51,50 50,62 26,82d 50,99r 74,86',
  '¡': '51,33 51,35;50,51 49,100',
  '«': '48,36 22,54! 48,72;78,36 52,54! 78,72',
  '»': '22,36 48,54! 22,72;52,36 78,54! 52,72',
  '“': '42,8 32,20 34,26;66,8 56,20 58,26',
  '”': '42,8 44,14 34,26;66,8 68,14 58,26',
  '‘': '56,8 46,20 48,26',
  '’': '53,8 55,14 45,26',
  '–': '14,50 86,49',
  '—': '2,50 98,49',
  '…': '18,75 19,77;50,75 51,77;82,75 83,77',
  '€': '84,20 60,7l 24,42d 60,77r 85,66;10,34 64,33;10,50 60,49',
  '£': '76,20 58,7l 38,26d 40,56 22,77! 82,75;22,44 64,43',
  '§': '70,15 51,6l 32,18d 50,32 70,48d 54,59l;46,28l 28,40d 48,54 68,69d 49,81l 29,73',
  '°': '50,8l 36,21d 50,34r 64,21u 50,8l',
  '·': '49,46 51,48',
  æ: '48,30 30,24l 9,53d 26,78r 48,43;49,26 50,59d 72,78r 95,64;50,53 88,39u 70,24l 50,43',
  œ: '31,24l 7,51d 30,78r 51,51u 31,24l;51,53 90,41u 71,24l 51,51d 72,78r 96,63',
  Æ: '8,77 48,8! 90,7;50,8 50,77! 92,76;24,53 50,52;50,41 82,40',
  Œ: '50,10 36,7l 9,42d 36,77r 50,73;90,8 50,8! 50,77! 92,76;50,41 82,40',
  ß: '22,78 22,28u 46,6r 68,22d 46,41l;46,41r 82,60d 42,78l',
  '\n': '78,28 78,56! 26,56;42,44 25,56! 42,68',
  '\ufffd': '50,27l 29,46d 40,63;58,43 71,60d 50,79l',
  '❤': '50,34 32,20l 16,38d 50,76! 84,38u 68,20l 50,34',
};

const SIGNS = {
  /** Zero: the pen only touched the paper. */
  empty: '50,54 51,55',
  /** A small ribbon: a byte that is not writing. */
  control: '36,64 60,44u 50,34l 40,44d 64,64',
  /** Something was written here that this hand cannot repeat. */
  unknown: '50,22 76,50! 50,78! 24,50! 51,21;49,50 51,51',
  smile: '50,10l 14,45d 50,80r 86,45u 50,10l;38,32 38,38;62,32 62,38;32,52 50,66r 69,51',
  sad: '50,10l 14,45d 50,80r 86,45u 50,10l;38,32 38,38;62,32 62,38;33,64 50,54r 68,64',
};

/** Marks sit over the middle of a small letter, their foot at y 14. */
const MARKS: Readonly<Record<string, string>> = {
  '\u0300': '40,1 56,14',
  '\u0301': '64,1 47,14',
  '\u0302': '34,14 51,1! 67,14',
  '\u0303': '30,13 41,4r 59,11r 72,2',
  '\u0308': '38,8 39,10;63,8 64,10',
  '\u030a': '51,-1l 43,7d 51,15r 59,7u 51,-1l',
  '\u0327': '52,78 49,84! 61,92d 46,100l 37,97',
};

type Sign = keyof typeof SIGNS;
type Move = (x: number, y: number) => readonly [number, number];

const move = (strokes: readonly Stroke[], to: Move): Stroke[] => strokes.map((stroke) => stroke.map(([x, y]) => to(x, y)));
const slanted: Move = (x, y) => [x + (0.55 - y) * SLANT, y];
const has = (table: object, key: string): boolean => Object.hasOwn(table, key);

/** Every way this hand writes a character. Always at least one, except for marks that have no drawing of their own. */
export function forms(text: string): readonly (readonly Stroke[])[] {
  let found = known.get(text);
  if (!found) known.set(text, (found = compose(text)));
  return found;
}
const known = new Map<string, readonly (readonly Stroke[])[]>();

/** Spaces, and the invisible helpers of emoji. A tab is a control byte. */
const isBlank = (text: string): boolean => /^[\p{Zs}\u200b-\u200f\ufe00-\ufe0f]?$/u.test(text);

/** True when the hand has a letter for it, and not only the sign for unknown things. */
export const canWrite = (text: string): boolean => isBlank(text) || has(LETTERS, text) || text === 'ª' || text === 'º' || accented(text) !== undefined;

/** True when there is something to draw better than the sign for unknown things. */
export const canDraw = (text: string): boolean => canWrite(text) || signFor(text) !== 'unknown';

function accented(text: string): readonly [letter: string, mark: string] | undefined {
  const [letter = '', mark = '', ...more] = text.normalize('NFD');
  return more.length === 0 && has(LETTERS, letter) && has(MARKS, mark) ? [letter, mark] : undefined;
}

function compose(text: string): readonly (readonly Stroke[])[] {
  if (/^[\u2665\u{1f493}-\u{1f49f}\u{1f5a4}\u{1f90d}\u{1f90e}\u{1f970}\u{1fa77}]$/u.test(text)) return forms('❤');
  if (has(LETTERS, text)) return LETTERS[text]!.split('|').map((form) => move(readStrokes(form), slanted));
  if (text === 'ª' || text === 'º') {
    const small = readStrokes(LETTERS[text === 'ª' ? 'a' : 'o']!.split('|')[0]!);
    return [move([...move(small, (x, y) => [0.22 + x * 0.56, y * 0.68 - 0.13]), ...readStrokes('32,51 76,50')], slanted)];
  }
  const parts = accented(text);
  if (parts) return LETTERS[parts[0]]!.split('|').map((form) => move(withMark(readStrokes(form), ...parts), slanted));
  if (isBlank(text)) return [[]];
  return [readStrokes(SIGNS[signFor(text)])];
}

function withMark(letter: readonly Stroke[], name: string, mark: string): Stroke[] {
  const sign = readStrokes(MARKS[mark]!);
  if (mark === '\u0327') return [...letter, ...sign];
  if (name >= 'a') return [...(name === 'i' ? letter.slice(0, 1) : letter), ...sign];
  // A capital bends down a little to make room, as it does on squared paper.
  return [...move(letter, (x, y) => [x, LINES.base - (LINES.base - y) * 0.82]), ...move(sign, (x, y) => [x + 0.01, y * 0.92 - 0.01])];
}

function signFor(text: string): Sign {
  const code = text.codePointAt(0) ?? 0;
  if (code === 0) return 'empty';
  if (code < 32 || (code > 126 && code < 160)) return 'control';
  if (/^[\u2639\u{1f612}-\u{1f616}\u{1f61e}-\u{1f631}\u{1f641}\u{1f97a}]$/u.test(text)) return 'sad';
  if (/^[\u263a\u{1f600}-\u{1f642}\u{1f917}\u{1f929}]$/u.test(text)) return 'smile';
  return 'unknown';
}
