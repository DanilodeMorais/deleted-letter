/** Reads pages of a SQLite file, byte by byte. Format: https://sqlite.org/fileformat2.html#b_tree_pages */
import { PAGE_SIZE, type Sheet, type Span, type SpanKind } from '../contracts.ts';

const LEAF = 0x0d;
const HEADER = 8;
const FILE_HEADER = 100;
const POINTER = 2;
/** A free block starts with the address of the next one and its own size, two bytes each. */
export const BLOCK_LABEL = 4;
/** Payload above this spills to other pages. Rule for table leaves with no reserved bytes. */
const LOCAL_LIMIT = PAGE_SIZE - 35;

/** The bytes are not what this reader promises to understand. */
export class PageError extends Error { override name = 'PageError'; }

export interface Area { readonly start: number; readonly end: number }
interface Column extends Area { readonly type: number }
interface Cell extends Area { readonly row: number; readonly columns: readonly Column[] }

export interface Leaf {
  /** End of the list of cell pointers, where the unallocated gap begins. */
  readonly pointersEnd: number;
  /** Where the gap ends and the cells begin. */
  readonly contentStart: number;
  /** In file order, not in row order. */
  readonly cells: readonly Cell[];
  readonly holes: readonly Area[];
  /** Lost bytes too few to be a hole, as counted by SQLite itself. */
  readonly fragments: number;
}

export const u16 = (bytes: Uint8Array, at: number): number => (bytes[at]! << 8) | bytes[at + 1]!;

/** Big-endian base 128, up to 9 bytes. Null when it runs past the end. */
export function varint(bytes: Uint8Array, at: number, end = bytes.length): { readonly value: number; readonly size: number } | null {
  let value = 0;
  for (let size = 1; size <= 9; size++) {
    if (at + size > end) return null;
    const byte = bytes[at + size - 1]!;
    if (size === 9) return { value: value * 256 + byte, size };
    value = value * 128 + (byte & 0x7f);
    if (byte < 0x80) return { value, size };
  }
  return null;
}

export const varintSize = (value: number): number => { let size = 1; while (value >= 128) { value = Math.floor(value / 128); size++; } return size; };

/** Bytes used by a column, from its serial type. */
function columnSize(type: number): number {
  if (type >= 12) return Math.floor((type - 12) / 2);
  return [0, 1, 2, 3, 4, 6, 8, 8, 0, 0][type] ?? fail(`unknown column type ${type}`);
}

function fail(reason: string): never { throw new PageError(reason); }

function readCell(page: Uint8Array, start: number): Cell {
  let at = start;
  const next = (): number => {
    const read = varint(page, at) ?? fail(`number cut at byte ${at}`);
    at += read.size;
    return read.value;
  };
  const payload = next();
  const row = next();
  if (payload > LOCAL_LIMIT) fail(`row ${row} spills to other pages`);
  const body = at;
  const end = Math.max(body + payload, start + BLOCK_LABEL);
  if (end > page.length) fail(`row ${row} runs past the page`);
  const labelEnd = body + next();
  const types: number[] = [];
  while (at < labelEnd) types.push(next());
  let from = labelEnd;
  const columns = types.map((type) => ({ type, start: from, end: (from += columnSize(type)) }));
  if (from !== body + payload) fail(`row ${row} does not add up`);
  return { start, end, row, columns };
}

/** Page 1 of a file carries 100 bytes of file header before its own. */
export function readLeaf(page: Uint8Array, headerAt = 0): Leaf {
  if (page.length !== PAGE_SIZE) fail(`expected ${PAGE_SIZE} bytes, got ${page.length}`);
  if (page[headerAt] !== LEAF) fail(`page type ${page[headerAt]} is not a table leaf`);
  const count = u16(page, headerAt + 3);
  const pointers = headerAt + HEADER;
  const cells = Array.from({ length: count }, (_, i) => readCell(page, u16(page, pointers + i * POINTER))).sort((a, b) => a.start - b.start);
  const holes: Area[] = [];
  for (let at = u16(page, headerAt + 1); at !== 0; at = u16(page, at)) {
    const end = at + u16(page, at + 2);
    if (at < (holes.at(-1)?.end ?? pointers) || end < at + BLOCK_LABEL || end > page.length) fail(`free block at ${at} is broken`);
    holes.push({ start: at, end });
  }
  return { pointersEnd: pointers + count * POINTER, contentStart: u16(page, headerAt + 5), cells, holes, fragments: page[headerAt + 7]! };
}

const pageAt = (file: Uint8Array, number: number): Uint8Array => file.slice((number - 1) * PAGE_SIZE, number * PAGE_SIZE);

const ascii = (bytes: Uint8Array, { start, end }: Area): string => String.fromCharCode(...bytes.subarray(start, end));

/** The page where a table begins, looked up in the schema table of the file itself. */
export function rootPage(file: Uint8Array, table: string): number {
  if (ascii(file, { start: 0, end: 15 }) !== 'SQLite format 3') fail('not a SQLite file');
  if (u16(file, 16) !== PAGE_SIZE) fail(`page size is ${u16(file, 16)}, expected ${PAGE_SIZE}`);
  if (file[20] !== 0) fail('pages with reserved bytes are not supported');
  const page = pageAt(file, 1);
  // Columns of the schema table: type, name, tbl_name, rootpage, sql.
  for (const { columns: [type, name, , root] } of readLeaf(page, FILE_HEADER).cells) {
    if (type && name && root && ascii(page, type) === 'table' && ascii(page, name) === table) {
      // Types 8 and 9 are the constants 0 and 1 and use no bytes.
      return root.type >= 8 ? root.type - 8 : page.subarray(root.start, root.end).reduce((value, byte) => value * 256 + byte, 0);
    }
  }
  return fail(`no table called ${table}`);
}

/**
 * Splits space nobody owns into what still holds something and what is blank.
 * A zero says only that nothing is there: the file does not tell "never written" from "cleaned".
 * One to three zeros between old bytes are part of old labels (empty columns, addresses), so they stay with them.
 */
function sortLeftovers(bytes: Uint8Array, start: number, end: number): Span[] {
  const spans: Span[] = [];
  const add = (kind: SpanKind, from: number, to: number): void => { if (to > from) spans.push({ kind, start: from, end: to }); };
  let done = start;
  for (let at = start; at < end;) {
    let blank = at;
    while (blank < end && bytes[blank] === 0) blank++;
    if (blank - at >= BLOCK_LABEL || (at === start && blank === end)) {
      add('residue', done, at);
      add('never-used', at, blank);
      done = blank;
    }
    at = Math.max(blank, at + 1);
  }
  add('residue', done, end);
  return spans;
}

/** Names every byte of a page of letters: (id integer primary key, body text). */
export function readSheet(bytes: Uint8Array, pageNumber: number): Sheet {
  const { pointersEnd, contentStart, cells, holes, fragments } = readLeaf(bytes);
  if (contentStart < pointersEnd || contentStart > PAGE_SIZE) fail('cells begin before their pointers end');
  const spans: Span[] = [{ kind: 'page-header', start: 0, end: HEADER }];
  if (pointersEnd > HEADER) spans.push({ kind: 'cell-pointer', start: HEADER, end: pointersEnd });
  spans.push(...sortLeftovers(bytes, pointersEnd, contentStart));

  let at = contentStart;
  let lost = 0;
  const content: (Area & { readonly cell?: Cell })[] = [...cells.map((cell) => ({ start: cell.start, end: cell.end, cell })), ...holes].sort((a, b) => a.start - b.start);
  for (const piece of [...content, { start: PAGE_SIZE, end: PAGE_SIZE }]) {
    if (piece.start < at) fail(`bytes ${piece.start} to ${at} have two owners`);
    if (piece.start > at) { spans.push({ kind: 'fragment', start: at, end: piece.start }); lost += piece.start - at; }
    if ('cell' in piece && piece.cell) {
      const { row, columns } = piece.cell;
      const text = columns.at(-1);
      if (!text || text.type < 13 || text.type % 2 === 0) fail(`row ${row} has no text`);
      spans.push({ kind: 'label', start: piece.start, end: text.start, row });
      if (text.end > text.start) spans.push({ kind: 'text', start: text.start, end: text.end, row });
      // SQLite never makes a cell shorter than 4 bytes.
      if (piece.end > text.end) spans.push({ kind: 'label', start: text.end, end: piece.end, row });
    } else if (piece.end > piece.start) {
      spans.push({ kind: 'torn-label', start: piece.start, end: piece.start + BLOCK_LABEL }, ...sortLeftovers(bytes, piece.start + BLOCK_LABEL, piece.end));
    }
    at = piece.end;
  }
  if (lost !== fragments) fail(`${lost} lost bytes, but the page counts ${fragments}`);
  return { bytes, pageNumber, spans };
}

/** The page of a table, taken out of a whole database file. */
export function sheetOf(file: Uint8Array, table: string): Sheet {
  const number = rootPage(file, table);
  return readSheet(pageAt(file, number), number);
}

/**
 * Where SQLite will put the next text:
 * - `hole`: on top of something deleted, at the end of the first free block where it fits;
 * - `blank`: in the gap, right before the newest cell. Old content there is written over too;
 * - `tidy`: it fits only after SQLite packs the page, and packing cleans every leftover;
 * - `full`: it does not fit in this page. The table would use more pages.
 */
export type Place = 'hole' | 'blank' | 'tidy' | 'full';

/** Follows allocateSpace() and insertCell() of SQLite's btree.c, before anything is written. */
export function foresee(sheet: Sheet, textBytes: number): Place {
  const { pointersEnd, contentStart, cells, holes, fragments } = readLeaf(sheet.bytes);
  const row = Math.max(0, ...cells.map((cell) => cell.row)) + 1;
  const payload = payloadSize(textBytes);
  const size = varintSize(payload) + varintSize(row) + payload;
  const gap = contentStart - pointersEnd;
  const free = gap + fragments + holes.reduce((sum, hole) => sum + hole.end - hole.start, 0);
  if (size + POINTER > free || payload > LOCAL_LIMIT) return 'full';
  if (gap >= POINTER) {
    const hole = holes.find(({ start, end }) => end - start >= size);
    // Leaving 1 to 3 bytes behind is refused when the page already lost too many.
    if (hole && (hole.end - hole.start - size >= BLOCK_LABEL || hole.end - hole.start === size || fragments <= 57)) return 'hole';
  }
  return gap >= size + POINTER ? 'blank' : 'tidy';
}

/** Size of the header and columns of a record: header size, 0 for the id column, type of the text, text. */
const payloadSize = (textBytes: number): number => 2 + varintSize(13 + 2 * textBytes) + textBytes;
