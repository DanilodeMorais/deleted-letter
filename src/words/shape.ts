import type { SpanKind } from '../contracts.ts';

/** A sentence, and what goes under it in a smaller size. */
export interface Say { readonly line: string; readonly more?: string }

export interface Part { readonly name: string; readonly about: string }

/** Everything a person reads. A language that forgets something does not compile. */
export interface Words {
  readonly lang: 'pt' | 'en';
  readonly locale: string;
  readonly title: string;
  readonly description: string;
  readonly shareText: string;
  readonly other: { readonly label: string; readonly full: string; readonly lang: string };
  readonly skip: string;
  readonly restart: string;
  readonly by: string;
  /** Name of the group of buttons, for who does not see them. */
  readonly next: string;
  onPaper(text: string): string;

  readonly write: Say; readonly keep: string; readonly mine: string;
  readonly writeMine: Say; readonly field: string; readonly hint: string; readonly privacy: string; /** While the letter is too short for the rest of the story. */ readonly short: string; readonly useExample: string;
  room(left: number): string;
  readonly opening: string; readonly failed: Say; readonly retry: string;
  readonly saved: Say; readonly remove: string;
  readonly removed: string; readonly searching: string; readonly none: Say; /** Other notes with the same words. */ same(count: number): Say;
  readonly pencil: Say; readonly pencilTouch: string; readonly lower: string; readonly higher: string; readonly here: string; readonly rubForMe: string;
  readonly found: string; readonly over: string;
  readonly choose: Say; readonly writing: string; readonly otherNote: string; readonly noteField: string; readonly noteHint: string; readonly writeNote: string; readonly back: string;
  /** After one, two and three notes that took a piece of the letter. */
  readonly left: readonly [string, string, string];
  readonly untouched: string; readonly gone: Say;
  readonly how: string; readonly save: string; readonly saving: string; readonly ready: string; readonly saveFailed: string;
  /** Two lines. */
  readonly pictureTitle: string; readonly pictureFile: string;
  readonly ways: Say;
  readonly eraser: Part; readonly clean: Part;
  readonly eraserFirst: Say; readonly eraserOn: string; readonly earlier: string; readonly copying: string; readonly rubbing: string;
  readonly nothing: Say; readonly stillThere: string;
  readonly copies: string; readonly otherWay: string;
  readonly copyMade: string; readonly backup: Say; readonly backupLine: string; atByte(byte: string): string;
  readonly again: string; readonly howItWorks: string; readonly share: string; readonly copied: string; readonly notCopied: string; readonly who: string;
  rows(count: number): string;

  readonly below: {
    readonly happened: string; readonly steps: readonly string[];
    readonly close: string; readonly closeIntro: string; readonly closeBefore: string; readonly closeWait: string; readonly closeKeys: string; readonly sheetLabel: string;
    readonly parts: Readonly<Record<SpanKind, Part>>;
    square(n: number, value: number, text: string): string;
    count(bytes: number): string;
    readonly real: string; readonly realYes: readonly string[]; readonly drawn: string; readonly drawnYes: readonly string[];
    readonly limits: string; readonly limitList: readonly string[];
    readonly similar: string; readonly similarText: string;
    readonly author: string; readonly licences: string; readonly code: string; readonly portfolio: string;
  };
  readonly without: { readonly title: string; readonly text: readonly string[]; readonly picture: string };
}
