import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { byteLength, characters, fitting, inkOf } from '../../src/app/letter.ts';
import { groovesOf, halfway, rows } from '../../src/app/marks.ts';
import type { Groove } from '../../src/contracts.ts';
import { TEXT_LIMIT } from '../../src/db/limits.ts';
import { STORIES, begin } from '../../src/db/story.ts';
import { engine } from './engine.ts';

const written = (text: string): string[] => {
  const lines = new Map<number, string[]>();
  for (const { square, text: letter } of inkOf(text)) { const row = Math.floor(square / 32); if (!lines.has(row)) lines.set(row, []); lines.get(row)![square % 32] = letter; }
  return [...lines.values()].map((line) => Array.from(line, (letter) => letter ?? ' ').join('').trim());
};

describe('the top sheet', () => {
  it('gives each character one square and breaks lines between words', () => {
    for (const { letter } of Object.values(STORIES)) {
      const lines = written(letter);
      assert.equal(lines.join(' '), letter);
      assert.ok(lines.every((line) => characters(line).length <= 30));
    }
  });
  it('breaks a word only when it is longer than a line', () => {
    assert.deepEqual(written('a'.repeat(40)), ['a'.repeat(30), 'a'.repeat(10)]);
  });
  it('cuts what does not fit without breaking a character', () => {
    const family = '👩‍👩‍👧', kept = fitting(family.repeat(40));
    assert.ok(byteLength(kept) <= TEXT_LIMIT);
    assert.equal(kept, family.repeat(characters(kept).length));
    assert.equal(fitting('short'), 'short');
  });
  it('never leaves the sheet', () => {
    for (const text of ['x'.repeat(TEXT_LIMIT), '\n'.repeat(200) + 'end', 'one word\n'.repeat(60)]) assert.ok(inkOf(fitting(text)).every(({ square }) => square >= 0 && square < 1024));
  });
});

describe('what is pressed on the paper', () => {
  it('comes from the bytes of the page, with new notes in ink', () => {
    const notebook = engine.open(), { pt } = STORIES, letter = begin(notebook, pt);
    const text = notebook.sheet().spans.find(({ row, kind }) => row === letter.row && kind === 'text')!;
    const read = (marks: readonly Groove[], from = text.start, to = text.end): string => {
      const at = new Map(marks.map((mark) => [mark.square, mark.text]));
      let line = '';
      for (let i = from; i < to;) { const each = at.get(i); line += each ?? ' '; i += each ? byteLength(each) : 1; }
      return line;
    };
    notebook.remove(letter.row);
    const before = groovesOf(notebook.sheet(), text, new Set());
    assert.equal(read(before), pt.letter);
    assert.ok(before.every(({ ink }) => !ink));
    const note = notebook.insert(pt.notes[0]), after = groovesOf(notebook.sheet(), text, new Set([note.row]));
    assert.equal(after.filter(({ ink }) => ink).map(({ text: each }) => each).join(''), pt.notes[0].replaceAll(' ', ''));
    // Halfway through, the first bytes are new and the rest is still the letter.
    const cell = notebook.sheet().spans.filter(({ row }) => row === note.row), place = { start: cell[0]!.start, end: cell.at(-1)!.end }, middle = place.start + 12;
    assert.equal(read(halfway(before, after, place, middle), middle), Buffer.from(pt.letter).subarray(middle - text.start).toString());
    notebook.close();
  });
  it('covers whole rows', () => {
    assert.deepEqual(rows(33, 70), { x: 0, y: 1 / 32, w: 1, h: 2 / 32 });
    assert.deepEqual(rows(0, 1024, 3, 3), { x: 0, y: 0, w: 1, h: 1 });
  });
});
