/** Shared shapes. Modules depend on this file, never on each other's insides. */

/** One database page is one sheet of squared paper: 32 x 32 squares, one byte each. */
export const PAGE_SIZE = 1024;
export const COLUMNS = 32;

/** What the bytes of the letters page are, so that the drawing never has to guess. */
export type SpanKind =
  | 'page-header'
  | 'cell-pointer'
  | 'never-used'
  /** Record in use: its size, row id and column types. */
  | 'label'
  /** Text of a record in use. */
  | 'text'
  /** The 4 bytes SQLite writes at the start of a free block: next block and size. */
  | 'torn-label'
  /** Bytes nobody owns any more, but that nobody cleaned either. */
  | 'residue'
  | 'fragment';

export interface Span { readonly kind: SpanKind; readonly start: number; readonly end: number; readonly row?: number }

/** Read from real bytes only. Offsets are inside the page. */
export interface Sheet {
  readonly bytes: Uint8Array;
  readonly pageNumber: number;
  /** Sorted, touching, and covering the 1024 bytes exactly once. */
  readonly spans: readonly Span[];
}

/** A readable piece of UTF-8 text on the sheet. A character of two bytes takes two squares. */
export interface Glyph { readonly text: string; readonly offset: number; readonly bytes: number }

export interface Note { readonly row: number; readonly text: string }

/** The real database, in memory. Every method returns only after SQLite did the work. */
export interface Notebook {
  readonly sqliteVersion: string;
  insert(text: string): Note;
  remove(row: number): number;
  /** Notes with exactly this text. */
  search(text: string): readonly Note[];
  all(): readonly Note[];
  /** PRAGMA secure_delete */
  setTrueEraser(on: boolean): void;
  /** VACUUM */
  copyClean(): void;
  /** The whole file as SQLite would write it, then the page of the letters. */
  file(): Uint8Array;
  sheet(): Sheet;
  /** SQL that ran, in order, with its real result, for the small line under the paper. */
  readonly log: readonly { sql: string; result: string }[];
  close(): void;
}

/** Pen strokes of one character inside a unit square, y down. Round caps and joins. */
export type Stroke = readonly (readonly [x: number, y: number])[];

/** How the paper is asked to draw a square. */
export interface InkMark {
  readonly square: number;
  readonly text: string;
  readonly seed: number;
  /** Squares to write across. Without it, one for each byte of the character. */
  readonly squares?: number;
  /** Lines with no free row between them: short tails. */
  readonly compact?: boolean;
}

/** A mark on the sheet below. */
export interface Groove extends InkMark {
  readonly strength: number;
  /** Written with the pen on this very sheet, and not only pressed through from the one above. */
  readonly ink?: boolean;
}

export interface Paper {
  /** Blue ink written on the top sheet. */
  write(marks: readonly InkMark[]): void;
  /** Grooves pressed on the sheet below: strength 0 to 1 (structure bytes are fainter than text). */
  press(marks: readonly Groove[]): void;
  /** Graphite so far is removed. */
  clean(): void;
  /** Pencil moves, in sheet units 0..1, with pressure 0..1. */
  rub(from: readonly [number, number], to: readonly [number, number], pressure: number): void;
  /** Share of these squares already covered with graphite, 0..1. Cheap: kept on the CPU. */
  covered(squares: readonly number[]): number;
  /** Tears the top sheet off. Resolves when it left the view. */
  tear(options: { reduced: boolean }): Promise<void>;
  /** Tears off the sheet below, with its graphite, and shows a clean one with these grooves. */
  turn(marks: readonly Groove[], options: { reduced: boolean }): Promise<void>;
  /** A new sheet with these grooves lands on the pad, and is the sheet below from then on. Without graphite. */
  lay(marks: readonly Groove[], options: { reduced: boolean }): Promise<void>;
  resize(): void;
  /** Picture of the sheet as it is now. */
  picture(): Promise<Blob>;
  destroy(): void;
}
