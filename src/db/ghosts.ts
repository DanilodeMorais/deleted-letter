/**
 * Recognizes what is left of the labels of deleted records, so that their bytes are not shown as letters
 * and the text after them is found where it really begins. The labels obey an arithmetic that text does not.
 */
import { BLOCK_LABEL, u16, varint } from './page.ts';

/** Most bytes an old label can have after those 4, with texts that fit in a page. */
const LABEL_REST = 5;

/** Of a record of letters: this byte, one for the id, and one or two for the type of the text. */
const isHeaderSize = (byte: number): boolean => byte === 3 || byte === 4;

/** Where the text of a deleted record begins and how long it was, as told by what is left of its label. */
export interface Ghost { readonly start: number; readonly length: number }

/** The type of a text column says its length: 13 + 2n. */
function textType(bytes: Uint8Array, at: number, end: number): Ghost | null {
  const type = varint(bytes, at, end);
  return type && type.value >= 13 && type.value % 2 === 1 ? { start: at + type.size, length: (type.value - 13) / 2 } : null;
}

/** A whole old label: payload size, row id, header size, 0 for the id column, type of the text. All must agree. */
export function wholeLabel(bytes: Uint8Array, at: number, end: number): Ghost | null {
  const payload = varint(bytes, at, end);
  const row = payload && varint(bytes, at + payload.size, end);
  if (!row) return null;
  const header = at + payload.size + row.size;
  if (header + 2 >= end || bytes[header + 1] !== 0) return null;
  const ghost = textType(bytes, header + 2, end);
  return ghost && bytes[header] === ghost.start - header && payload.value === ghost.start - header + ghost.length ? ghost : null;
}

/** The end of a label that lost its beginning, for example to a pointer: header size, 0, type of the text. */
function endOfLabel(bytes: Uint8Array, at: number, end: number): Ghost | null {
  if (!isHeaderSize(bytes[at]!) || bytes[at + 1] !== 0) return null;
  const ghost = textType(bytes, at + 2, end);
  return ghost?.start === at + bytes[at]! ? ghost : null;
}

/** The rest of an old label after SQLite wrote a block label on its first 4 bytes. The block ends at `blockEnd`, the leftovers at `end`. */
export function restOfLabel(bytes: Uint8Array, at: number, blockEnd: number, end: number): Ghost | null {
  // Longer payload sizes and row ids push the bytes along, so up to 3 of them stand before the type:
  // the end of the id, the header size, and the 0 of the id column.
  const sized = [2, 1].find((zero) => bytes[at + zero] === 0 && isHeaderSize(bytes[at + zero - 1]!));
  const skip = sized !== undefined ? sized + 1 : bytes[at] === 0 ? 1 : 0;
  const ghost = textType(bytes, at + skip, blockEnd);
  // The label itself may have been cut, with another old record right after the cut.
  for (let cut = at; cut < Math.min(end, ghost?.start ?? at + LABEL_REST); cut++) {
    if (wholeLabel(bytes, cut, end) || oldBlock(bytes, cut, end)) return { start: cut, length: 0 };
  }
  return ghost;
}

/** A block label that is no longer in use, because its block was joined to a neighbor. */
export function oldBlock(bytes: Uint8Array, at: number, end: number): Ghost | null {
  if (at + BLOCK_LABEL >= end) return null;
  const next = u16(bytes, at);
  const size = u16(bytes, at + 2);
  if (size < BLOCK_LABEL || at + size > bytes.length || (next !== 0 && (next < at + size || next >= bytes.length))) return null;
  // The end of a cut label can look like a block. A whole label right there is the stronger sign.
  for (let inside = at + 1; inside < at + BLOCK_LABEL; inside++) if (wholeLabel(bytes, inside, end)) return null;
  // A newer record may have taken all but the first bytes of the block, and part of the old label with them.
  const blockEnd = Math.min(end, at + size);
  const ghost = restOfLabel(bytes, at + BLOCK_LABEL, blockEnd, end);
  if (ghost) return { start: ghost.start, length: Math.min(ghost.length, blockEnd - ghost.start) };
  return size <= BLOCK_LABEL + LABEL_REST ? { start: blockEnd, length: 0 } : null;
}

/**
 * How many bytes before `at` belong to an old label that a newer record cut short. Its first byte, a size, often looks
 * like a letter; what gives it away is the byte at `at`, which is not text. A label cut to 1 byte cannot be told from text.
 */
export function cutLabel(bytes: Uint8Array, at: number, start: number, end: number): number {
  let stop = at + 1;
  while (stop < end && stop - at <= LABEL_REST && !wholeLabel(bytes, stop, end) && !oldBlock(bytes, stop, end)) stop++;
  for (let back = Math.min(3, at - start); back > 0; back--) {
    if (bytes[at - back]! >= 0x80) continue;
    const row = varint(bytes, at - back + 1, stop);
    if (!row) return back;
    const header = at - back + 1 + row.size;
    if ((header >= stop || isHeaderSize(bytes[header]!)) && (header + 1 >= stop || bytes[header + 1] === 0)) return back;
  }
  return 0;
}

/** An old label beginning exactly here, in any of the states SQLite leaves it. */
export const oldLabel = (bytes: Uint8Array, at: number, end: number): Ghost | null => wholeLabel(bytes, at, end) ?? oldBlock(bytes, at, end) ?? endOfLabel(bytes, at, end);
