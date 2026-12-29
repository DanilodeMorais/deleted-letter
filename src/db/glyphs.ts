/** Finds readable text on a sheet: in the records in use, and in what was left behind. */
import type { Glyph, Sheet } from '../contracts.ts';
import { cutLabel, oldBlock, oldLabel, restOfLabel, wholeLabel } from './ghosts.ts';
import { BLOCK_LABEL } from './page.ts';

/** Stands for a character that lost some of its bytes to a newer record. */
export const BROKEN = '\uFFFD';

/** Text with no label before it must have this many characters. SQLite can leave the last 1 to 3 bytes of an old record alone. */
const LOOSE = 3;
/** Matches shorter than this happen by accident between any two texts. */
const CHANCE = 4;

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** What a person counts as one letter: accents typed apart and joined emoji stay together. */
const letters = (text: string): string[] => (segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : Array.from(text));

const continues = (byte: number | undefined): boolean => byte !== undefined && (byte & 0xc0) === 0x80;

/** One UTF-8 character before `end`: its size, and whether all of it is there. Null when no character begins here. */
function character(bytes: Uint8Array, at: number, end: number): { readonly size: number; readonly whole: boolean } | null {
  const lead = bytes[at]!;
  if (lead < 0x80) return { size: 1, whole: true };
  const size = lead >= 0xc2 && lead <= 0xdf ? 2 : lead >= 0xe0 && lead <= 0xef ? 3 : lead >= 0xf0 && lead <= 0xf4 ? 4 : 0;
  if (size === 0) return null;
  let have = 1;
  while (have < size && at + have < end && continues(bytes[at + have])) have++;
  if (have > 1) {
    // Leads that forbid part of the second byte: longer than needed, surrogates, beyond Unicode.
    const second = bytes[at + 1]!;
    if ((lead === 0xe0 && second < 0xa0) || (lead === 0xed && second > 0x9f) || (lead === 0xf0 && second < 0x90) || (lead === 0xf4 && second > 0x8f)) return null;
  }
  return { size: have, whole: have === size };
}

/** Spreads whole text over the squares it takes. */
function spread(text: string, offset: number): Glyph[] {
  return letters(text).map((letter) => {
    const glyph = { text: letter, offset, bytes: encoder.encode(letter).length };
    offset += glyph.bytes;
    return glyph;
  });
}

/** Reads a stretch known to be text. Broken characters appear only where bytes are missing. */
function readText(bytes: Uint8Array, start: number, end: number): Glyph[] {
  const glyphs: Glyph[] = [];
  let from = start;
  const flush = (to: number): void => { if (to > from) glyphs.push(...spread(decoder.decode(bytes.subarray(from, to)), from)); };
  for (let at = start; at < end;) {
    const { size, whole } = character(bytes, at, end) ?? { size: 1, whole: false };
    if (!whole) { flush(at); glyphs.push({ text: BROKEN, offset: at, bytes: size }); from = at + size; }
    at += size;
  }
  flush(end);
  return glyphs;
}

export function liveGlyphs(sheet: Sheet): Glyph[] {
  return sheet.spans.filter(({ kind }) => kind === 'text').flatMap(({ start, end }) => readText(sheet.bytes, start, end));
}

const writable = (byte: number): boolean => (byte >= 0x20 && byte !== 0x7f) || byte === 0x0a || byte === 0x0d || byte === 0x09;

/** Text left in bytes that nobody owns. Old labels, pointers and block labels are not text, even when their bytes look like it. */
export function residueGlyphs(sheet: Sheet): Glyph[] {
  const { bytes, spans } = sheet;
  const glyphs: Glyph[] = [];
  const keep = (from: number, to: number, sure: boolean): void => {
    // A line break at the very end shows nothing, and is more likely the size of a cut record.
    while (to > from && bytes[to - 1]! < 0x20) to--;
    const text = readText(bytes, from, to);
    if (sure || text.length >= LOOSE) glyphs.push(...text);
  };
  spans.forEach(({ kind, start, end }, index) => {
    if (kind !== 'residue') return;
    const before = spans[index - 1];
    let ghost = before?.kind === 'torn-label' ? restOfLabel(bytes, start, end, end) : null;
    // The first bytes of an old block label are often zeros, and so were counted with the blank space.
    if (before?.kind === 'never-used' && !wholeLabel(bytes, start, end)) for (let back = 1; back < BLOCK_LABEL && !ghost; back++) ghost = oldBlock(bytes, start - back, end);
    let at = ghost?.start ?? start;
    let from = at;
    const flush = (to = at): void => { if (to > from) keep(from, to, ghost !== null); };
    while (at < end) {
      const next = oldLabel(bytes, at, end);
      if (next) { flush(); ghost = next; from = at = Math.min(next.start, end); continue; }
      if (ghost && at >= ghost.start + ghost.length) { flush(); ghost = null; from = at; }
      const found = writable(bytes[at]!) ? character(bytes, at, end) : null;
      if (found && (found.whole || ghost || at > from)) {
        // A later label can begin with a byte that would complete a cut character: C3 | 81 02 is not an accented A.
        const { size } = found;
        const cut = Array.from({ length: size - 1 }, (_, i) => at + 1 + i).find((inside) => wholeLabel(bytes, inside, end));
        at = cut ?? at + size;
        continue;
      }
      flush(at - cutLabel(bytes, at, from, end));
      ghost = null;
      from = ++at;
    }
    flush();
  });
  return glyphs;
}

/** A piece of the letter still on the sheet. `from` counts like String.slice. */
export interface Run { readonly text: string; readonly from: number; readonly offset: number; readonly bytes: number }

export interface Survival {
  /** The record is still in use: nothing was deleted. */
  readonly live: boolean;
  /** Every byte is there, in order. */
  readonly whole: boolean;
  readonly largest: Run | null;
  /** All pieces that kept their place, in reading order. */
  readonly runs: readonly Run[];
}

/**
 * What is left of a letter, found by comparing bytes. Nothing is assumed about where it was or which end was lost.
 * A record in use counts only when it is the letter itself: a newer note that shares a word does not.
 * With `deleted`, a record in use with the very same words is a newer note, never the letter.
 * Knowing the offset the letter had (`at`) lets even one last character be recognized; without it, short matches are ignored as chance.
 */
export function surviving(sheet: Sheet, letter: string, at?: number, deleted = false): Survival {
  const { bytes, spans } = sheet;
  const wanted = encoder.encode(letter);
  const nothing: Survival = { live: false, whole: false, largest: null, runs: [] };
  if (wanted.length === 0) return nothing;
  const same = (start: number): boolean => wanted.every((byte, i) => bytes[start + i] === byte);

  const record = deleted ? undefined : spans.find(({ kind, start, end }) => kind === 'text' && end - start === wanted.length && same(start));
  if (record) {
    const run = { text: letter, from: 0, offset: record.start, bytes: wanted.length };
    return { live: true, whole: true, largest: run, runs: [run] };
  }

  const free = new Uint8Array(bytes.length);
  for (const { kind, start, end } of spans) if (kind === 'residue' || kind === 'fragment') free.fill(1, start, end);

  const matches = (base: number): { start: number; end: number }[] => {
    const found = [];
    for (let i = Math.max(0, -base); i < wanted.length && base + i < bytes.length; i++) {
      const start = i;
      while (i < wanted.length && free[base + i] && bytes[base + i] === wanted[i]) i++;
      if (i > start) found.push({ start, end: i });
    }
    return found;
  };
  let base = at ?? 0;
  if (at === undefined) {
    let best = 0;
    for (let candidate = 1 - wanted.length; candidate < bytes.length; candidate++) {
      for (const { start, end } of matches(candidate)) if (end - start > best) { best = end - start; base = candidate; }
    }
  }

  const enough = (start: number, end: number): boolean => end - start >= CHANCE || end - start === wanted.length || (at !== undefined && start === 0);
  const runs = matches(base).flatMap(({ start, end }): Run[] => {
    if (!enough(start, end)) return [];
    // Only whole characters: a cut one is not readable any more.
    while (start < end && continues(wanted[start])) start++;
    while (end > start && continues(wanted[end])) end--;
    if (start === end) return [];
    const text = decoder.decode(wanted.subarray(start, end));
    return [{ text, from: decoder.decode(wanted.subarray(0, start)).length, offset: base + start, bytes: end - start }];
  });
  const largest = runs.reduce<Run | null>((most, run) => (most && most.bytes >= run.bytes ? most : run), null);
  return largest ? { live: false, whole: largest.bytes === wanted.length, largest, runs } : nothing;
}

/** Every place where a text appears in a whole file, in use or not. The last word on "it is gone". */
export function findInFile(file: Uint8Array, text: string): number[] {
  const wanted = encoder.encode(text);
  const found: number[] = [];
  if (wanted.length === 0) return found;
  for (let at = file.indexOf(wanted[0]!); at >= 0; at = file.indexOf(wanted[0]!, at + 1)) {
    if (wanted.every((byte, i) => file[at + i] === byte)) found.push(at);
  }
  return found;
}
