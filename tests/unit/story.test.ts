import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COLUMNS } from '../../src/contracts.ts';
import { BROKEN, findInFile, liveGlyphs, residueGlyphs, surviving } from '../../src/db/glyphs.ts';
import { NotebookError, TEXT_LIMIT, refusal } from '../../src/db/notebook.ts';
import { foresee } from '../../src/db/page.ts';
import { NOTE_LIMIT, STORIES, begin, notesFor, type Language } from '../../src/db/story.ts';
import { bytes, engine, randomFrom } from './engine.ts';

const read = (glyphs: readonly { text: string }[]): string => glyphs.map(({ text }) => text).join('');
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const;

for (const language of Object.keys(STORIES) as Language[]) {
  const story = STORIES[language];

  describe(`story in ${language}`, () => {
    it('fills whole rows of squares', () => {
      for (const text of [...story.before, ...story.notes]) assert.equal(bytes(text), 27, text);
      assert.equal(bytes(story.letter), 4 * COLUMNS);
      const notebook = engine.open();
      const { row } = begin(notebook, story);
      const { spans } = notebook.sheet();
      for (const { kind, start, row: owner } of spans) {
        if (kind === 'label' && owner !== row) assert.equal(start % COLUMNS, 0, `row ${owner}`);
        if (kind === 'text' && owner === row) assert.equal(start, 20 * COLUMNS);
      }
    });

    it('keeps the whole letter after deleting it, and only a torn label says so', () => {
      const notebook = engine.open();
      const { row, text } = begin(notebook, story);
      assert.deepEqual(notebook.search(text), [{ row, text }]);
      const before = notebook.sheet();
      const at = before.spans.find((span) => span.row === row && span.kind === 'text')!.start;
      assert.equal(notebook.remove(row), 1);
      assert.deepEqual(notebook.search(text), []);
      assert.ok(notebook.all().every((note) => note.row !== row));
      const after = notebook.sheet();
      const { live, whole, largest } = surviving(after, text);
      assert.deepEqual({ live, whole, largest }, { live: false, whole: true, largest: { text, from: 0, offset: at, bytes: bytes(text) } });
      assert.equal(read(residueGlyphs(after)), text);
      const torn = after.spans.filter(({ kind }) => kind === 'torn-label');
      assert.deepEqual(torn, [{ kind: 'torn-label', start: at - 7, end: at - 3 }]);
      // Nothing from the letter's label or text changed, except those 4 bytes.
      const changed = Array.from(after.bytes.keys()).filter((i) => i >= at - 7 && i < at + bytes(text) && after.bytes[i] !== before.bytes[i]);
      assert.ok(changed.every((i) => i < at - 3), String(changed));
    });

    for (const order of ORDERS) {
      it(`leaves the promised words when notes come in order ${order.join(', ')}`, () => {
        // With the notes after the letter it becomes a hole; without them it joins the blank gap. Same ending.
        for (const after of [story.after, []]) {
          const notebook = engine.open();
          const { row, text } = begin(notebook, { ...story, after });
          notebook.remove(row);
          order.forEach((choice, step) => {
            const note = story.notes[choice]!;
            assert.equal(foresee(notebook.sheet(), bytes(note)), after.length > 0 ? 'hole' : 'blank');
            notebook.insert(note);
            const sheet = notebook.sheet();
            assert.equal(surviving(sheet, text).largest?.text, story.remains[step]);
            assert.equal(read(residueGlyphs(sheet)), story.remains[step]);
            // The still image: the last word left, and right after it the label and words of the ordinary note.
            const end = surviving(sheet, text).largest!.offset + bytes(story.remains[step]!);
            assert.equal(read(liveGlyphs(sheet).filter(({ offset }) => offset >= end && offset < end + COLUMNS)), note);
          });
          assert.equal(findInFile(notebook.file(), text).length, 0);
          assert.equal(findInFile(notebook.file(), story.remains[2]).length, 1);
        }
      });
    }

    it('really cleans: eraser before deleting, or a clean copy after', () => {
      const erased = engine.open();
      const letter = begin(erased, story);
      erased.setTrueEraser(true);
      erased.remove(letter.row);
      const copied = engine.open();
      copied.remove(begin(copied, story).row);
      assert.equal(findInFile(copied.file(), story.letter).length, 1);
      copied.copyClean();
      for (const notebook of [erased, copied]) {
        for (const word of story.letter.split(' ').filter((part) => part.length > 5)) assert.deepEqual(findInFile(notebook.file(), word), [], word);
        assert.equal(surviving(notebook.sheet(), story.letter).largest, null);
        assert.deepEqual(residueGlyphs(notebook.sheet()), []);
        assert.equal(read(liveGlyphs(notebook.sheet())).length, [...story.before, ...story.after].join('').length);
      }
      // The eraser leaves a visible hole, empty. The clean copy leaves none.
      assert.ok(erased.sheet().spans.some(({ kind }) => kind === 'torn-label'));
      assert.ok(copied.sheet().spans.every(({ kind }) => kind !== 'torn-label' && kind !== 'residue'));
    });

    it('turning the eraser on after deleting does not clean the past', () => {
      const notebook = engine.open();
      notebook.remove(begin(notebook, story).row);
      notebook.setTrueEraser(true);
      assert.ok(surviving(notebook.sheet(), story.letter).whole);
    });

    it('stays coherent with any letter and any three notes within the limits', () => {
      const random = randomFrom(7);
      const alphabet = Array.from('aeiou nrstã é ç😀');
      const write = (limit: number): string => {
        let text = '';
        for (;;) { const next = text + alphabet[random(alphabet.length)]!; if (bytes(next) > limit) return text; text = next; }
      };
      for (let round = 0; round < 400; round++) {
        const letter = write(round === 0 ? TEXT_LIMIT : 4 + random(TEXT_LIMIT - 3));
        const notebook = engine.open();
        const { row } = begin(notebook, story, letter);
        const at = notebook.sheet().spans.find((span) => span.row === row && span.kind === 'text')!.start;
        notebook.remove(row);
        assert.ok(surviving(notebook.sheet(), letter).whole);
        let had = letter;
        for (let i = 0; i < 3; i++) {
          const note = write(round === 0 ? NOTE_LIMIT : 4 + random(NOTE_LIMIT - 3));
          const place = foresee(notebook.sheet(), bytes(note));
          assert.ok(place === 'hole' || place === 'blank', place);
          notebook.insert(note);
          // Always a beginning of what there was, never less when the note went elsewhere.
          const left = surviving(notebook.sheet(), letter, at).largest?.text ?? '';
          assert.equal(read(residueGlyphs(notebook.sheet()).filter(({ text }) => text !== BROKEN)), left);
          assert.ok(had.startsWith(left));
          if (place === 'blank') assert.equal(left, had);
          had = left;
        }
        notebook.close();
      }
    });
  });
}

describe('letters of any size', () => {
  const words = 'Te amo, pai. Desculpa por ontem, eu devia ter esperado voce chegar. Amanha eu passo ai cedo e levo pao quente. '.repeat(3);
  for (const [language, story] of Object.entries(STORIES)) it(`${language}: from 30 bytes on, each ready note takes a piece and something stays`, () => {
    for (let size = 30; size <= TEXT_LIMIT; size++) {
      const notebook = engine.open(), letter = words.slice(0, size), { row } = begin(notebook, story, letter);
      const at = notebook.sheet().spans.find((span) => span.row === row && span.kind === 'text')!.start;
      notebook.remove(row);
      let had = size;
      for (const note of notesFor(story, letter)) {
        notebook.insert(note);
        const left = surviving(notebook.sheet(), letter, at, true).largest?.text.length ?? 0;
        assert.ok(left > 0 && left < had, `${size} bytes, after "${note}": ${had} to ${left}`);
        had = left;
      }
      notebook.close();
    }
  });

  it('does not take a newer note with the same words for the letter', () => {
    const notebook = engine.open(), text = 'I love you, please come home, I miss you', { row } = begin(notebook, STORIES.en, text);
    const at = notebook.sheet().spans.find((span) => span.row === row && span.kind === 'text')!.start;
    notebook.remove(row);
    assert.ok(surviving(notebook.sheet(), text, at, true).whole);
    notebook.insert(text);
    assert.equal(surviving(notebook.sheet(), text, at, true).largest, null);
  });
});

describe('notebook', () => {
  it('uses what this SQLite does by default', () => {
    const notebook = engine.open();
    assert.equal(notebook.sqliteVersion, '3.55.0');
    assert.deepEqual(notebook.log.map(({ sql, result }) => [sql, result]), [
      ['PRAGMA page_size = 1024', 'ok'], ['PRAGMA secure_delete = OFF', '0'], ['CREATE TABLE letters(id INTEGER PRIMARY KEY, body TEXT NOT NULL)', 'ok'],
    ]);
  });

  it('logs the statements that ran, with their results', () => {
    const notebook = engine.open();
    notebook.insert("I'm here");
    notebook.search('here');
    notebook.search("I'm here");
    notebook.remove(1);
    notebook.remove(1);
    notebook.setTrueEraser(true);
    notebook.copyClean();
    assert.deepEqual(notebook.log.slice(3), [
      { sql: "INSERT INTO letters(body) VALUES ('I''m here')", result: '1 row' },
      { sql: "SELECT id, body FROM letters WHERE body = 'here'", result: '0 rows' },
      { sql: "SELECT id, body FROM letters WHERE body = 'I''m here'", result: '1 row' },
      { sql: 'DELETE FROM letters WHERE id = 1', result: '1 row' },
      { sql: 'DELETE FROM letters WHERE id = 1', result: '0 rows' },
      { sql: 'PRAGMA secure_delete = ON', result: '1' },
      { sql: 'VACUUM', result: 'ok' },
    ]);
  });

  it('refuses before writing, and says why', () => {
    const notebook = engine.open();
    const refused = (text: string, reason: string): void => {
      const before = notebook.file();
      assert.equal(refusal(notebook.sheet(), text), reason);
      assert.throws(() => notebook.insert(text), (error) => error instanceof NotebookError && error.reason === reason);
      assert.deepEqual(notebook.file(), before);
    };
    refused('', 'empty');
    refused('é'.repeat(TEXT_LIMIT / 2) + '.', 'too-long');
    for (let i = 0; i < 3; i++) notebook.insert('x'.repeat(TEXT_LIMIT));
    refused('One more note that does not fit.', 'page-full');
    assert.equal(notebook.insert('Still fits.').row, 4);
  });
});
