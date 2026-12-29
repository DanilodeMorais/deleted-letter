import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import init from '@sqlite.org/sqlite-wasm';
import { PAGE_SIZE, type Sheet, type Span } from '../../src/contracts.ts';
import { BROKEN, findInFile, liveGlyphs, residueGlyphs, surviving } from '../../src/db/glyphs.ts';
import { PageError, foresee, readSheet, sheetOf, varint, varintSize } from '../../src/db/page.ts';
import { STORIES, begin } from '../../src/db/story.ts';
import { bytes, engine, randomFrom } from './engine.ts';

const { oo1, capi } = await init();
const utf8 = new TextEncoder();

function open(...setup: string[]) {
  const db = new oo1.DB(':memory:', 'c');
  for (const sql of ['pragma page_size = 1024', ...setup]) db.exec(sql);
  // Another table first, so that nothing may assume page 2.
  db.exec('create table other(x); create table letters(id integer primary key, body text not null)');
  const value = (sql: string): unknown => db.selectValue(sql);
  return {
    value,
    run: (sql: string, ...bind: (string | number)[]) => void db.exec(bind.length > 0 ? { sql, bind } : { sql }),
    rows: () => db.selectArrays('select id, body from letters order by id') as [number, string][],
    file: () => capi.sqlite3_js_db_export(db),
    sheet: () => sheetOf(capi.sqlite3_js_db_export(db), 'letters'),
    close: () => db.close(),
  };
}

/** Covers the page once: sorted, touching, never empty. */
function checkCover({ spans }: Sheet): void {
  let at = 0;
  for (const { kind, start, end } of spans) {
    assert.equal(start, at, kind);
    assert.ok(end > start, `${kind} at ${start} is empty`);
    at = end;
  }
  assert.equal(at, PAGE_SIZE);
}

const textOf = ({ bytes: page, spans }: Sheet): [number, string][] => spans.filter(({ kind }) => kind === 'text')
  .map(({ row, start, end }): [number, string] => [row!, new TextDecoder().decode(page.subarray(start, end))]).sort(([a], [b]) => a - b);

const isLeaf = (file: Uint8Array, page: number): boolean => file[(page - 1) * PAGE_SIZE] === 0x0d;

function spills(file: Uint8Array): boolean {
  try { sheetOf(file, 'letters'); return false; } catch (error) {
    assert.match(String(error), /spills to other pages/);
    return true;
  }
}

const ALPHABETS = ['abcdefghij klmno, pqrstuvwxyz.', 'áéíóúãõç âêô ñ', '😀👩‍👧🌧 ❤️漢字', '0123456789#!$%&\'"', 'C!E%G)I-'].map((letters) => Array.from(letters));

describe('page reader against random work', () => {
  let wrong = 0;
  let read = 0;

  it('names every byte, agrees with SELECT, foresees SQLite, and finds the text that was left', () => {
    const random = randomFrom(20261229);
    const seen: Record<string, number> = {};
    const count = (what: string): void => { seen[what] = (seen[what] ?? 0) + 1; };
    let cutCharacters = 0;
    wrong = read = 0;

    for (let round = 0; round < 400; round++) {
      const db = open();
      // High ids make labels longer. Zero spreads ids over one, two and three bytes.
      const firstId = [1, 1, 120, 16380][round % 4]!;
      const longest = [12, 40, 90, 300][random(4)]!;
      /** Who wrote each byte: the text it belongs to, learned while the text was in use. */
      const writer: ({ text: Uint8Array; index: number } | null)[] = Array(PAGE_SIZE).fill(null);
      let last = db.sheet();
      const write = (): string => {
        const letters = ALPHABETS[random(ALPHABETS.length)]!;
        return Array.from({ length: 1 + random(longest) }, () => letters[random(letters.length)]).join('');
      };

      for (let step = 0; step < 40; step++) {
        const rows = db.rows();
        const action = rows.length === 0 ? 0 : random(10);
        if (action < 5) {
          const text = write();
          const place = foresee(last, bytes(text));
          if (rows.length === 0) db.run('insert into letters values(?, ?)', firstId, text);
          else db.run('insert into letters(body) values(?)', text);
          const fits = rows.length === 0 && firstId > 1 ? null : place;
          const file = db.file();
          if (fits) assert.equal(place === 'full', !isLeaf(file, last.pageNumber) || spills(file), `said ${place}`);
          if (!isLeaf(file, last.pageNumber) || spills(file)) { count('full'); break; }
          if (fits) { count(place); checkPlace(last, db.sheet(), place); }
        } else if (action < 9) db.run('delete from letters where id = ?', rows[random(rows.length)]![0]);
        else {
          const [id, old] = rows[random(rows.length)]!;
          // Same size half of the time: SQLite then writes in place.
          db.run('update letters set body = ? where id = ?', random(2) ? old.split('').reverse().join('') : write(), id);
          if (!isLeaf(db.file(), last.pageNumber) || spills(db.file())) break;
        }

        const sheet = db.sheet();
        checkCover(sheet);
        assert.deepEqual(textOf(sheet), db.rows());
        assert.equal(db.value('pragma integrity_check'), 'ok');
        assert.ok(surviving(sheet, db.rows()[0]?.[1] ?? '').live || db.rows().length === 0);

        for (const { kind, start, end } of sheet.spans) {
          for (let i = start; i < end; i++) {
            if (kind === 'text') writer[i] = { text: sheet.bytes.subarray(start, end), index: i - start };
            else if (kind === 'label' || kind === 'torn-label' || kind === 'page-header' || kind === 'cell-pointer') writer[i] = null;
            else if (sheet.bytes[i] !== last.bytes[i]) writer[i] = null;
            if (kind === 'never-used') assert.equal(sheet.bytes[i], 0);
          }
          count(kind);
        }
        cutCharacters += checkLeftovers(sheet, writer);
        last = sheet;
      }
      db.close();
    }
    if (process.env['SHOW']) console.log(seen, { cutCharacters, wrong, read });
    for (const what of ['hole', 'blank', 'tidy', 'full', 'torn-label', 'residue', 'fragment', 'never-used']) assert.ok(seen[what]! > 20, `${what}: ${seen[what]}`);
    assert.ok(cutCharacters > 20, `${cutCharacters} cut characters`);
    assert.ok(wrong < read / 5000, `${wrong} wrong in ${read}`);
  });

  function checkPlace(before: Sheet, after: Sheet, place: string): void {
    const fresh = after.spans.find(({ kind, row }) => kind === 'label' && !before.spans.some((old) => old.row === row))!;
    const owner = before.spans.find(({ start, end }) => fresh.start >= start && fresh.start < end)!;
    const free = (span: Span): boolean => ['never-used', 'residue', 'torn-label'].includes(span.kind);
    if (place === 'hole' || place === 'blank') assert.ok(free(owner), `${place}: wrote on ${owner.kind}`);
    // Packing cleans: nothing readable stays.
    if (place === 'tidy') assert.deepEqual(residueGlyphs(after), []);
  }

  /** Compares the glyphs found by reading labels with what is known from having watched every write. */
  function checkLeftovers(sheet: Sheet, writer: readonly ({ text: Uint8Array; index: number } | null)[]): number {
    const glyphs = residueGlyphs(sheet);
    const found = new Set<number>();
    let cut = 0;
    for (const { text, offset, bytes: size } of glyphs) {
      for (let i = offset; i < offset + size; i++) {
        assert.ok(!found.has(i), 'one byte in two glyphs');
        found.add(i);
      }
      if (text === BROKEN) cut++;
      else assert.deepEqual(sheet.bytes.subarray(offset, offset + size), utf8.encode(text));
    }
    // Old labels are recognized by their own arithmetic. After dozens of overwrites a few are cut so short that
    // one byte of them passes for a letter, or the last bytes of a text for noise. Counted here, and kept rare.
    for (let i = 0; i < PAGE_SIZE; i++) {
      if (found.has(i) && !writer[i]) wrong++;
    }
    read += found.size;
    for (const { kind, start, end } of sheet.spans) {
      let missed = 0;
      for (let i = start; i <= end; i++) {
        if (i < end && kind === 'residue' && writer[i] && !found.has(i)) missed++;
        // A note that fits almost exactly leaves the last 1 to 3 bytes of the old text alone: too little to call text.
        else { if (missed > 3) wrong += missed; missed = 0; }
      }
    }
    return cut;
  }
});

describe('page reader', () => {
  it('reads numbers of any size', () => {
    for (const [value, ...encoded] of [[0, 0], [127, 127], [128, 0x81, 0], [269, 0x82, 0x0d], [16384, 0x81, 0x80, 0]] as [number, ...number[]][]) {
      assert.deepEqual(varint(new Uint8Array(encoded), 0), { value, size: encoded.length });
      assert.equal(varintSize(value), encoded.length);
    }
    assert.equal(varint(new Uint8Array([0x81, 0x80]), 0), null);
  });

  it('gives one glyph per character a person sees, with its bytes', () => {
    const notebook = engine.open();
    const { row } = notebook.insert('Olá, 👩‍👧 e avó 🌧');
    notebook.insert('depois');
    const expected = [['O', 1], ['l', 1], ['á', 2], [',', 1], [' ', 1], ['👩‍👧', 11], [' ', 1], ['e', 1], [' ', 1], ['a', 1], ['v', 1], ['ó', 2], [' ', 1], ['🌧', 4]];
    const pairs = (glyphs: readonly { text: string; bytes: number }[]): unknown => glyphs.map(({ text, bytes: size }) => [text, size]);
    assert.deepEqual(pairs(liveGlyphs(notebook.sheet()).slice(-expected.length)), expected);
    notebook.remove(row);
    assert.deepEqual(pairs(residueGlyphs(notebook.sheet())), expected);
  });

  it('marks a character cut in the middle, and does not count it as surviving', () => {
    const letter = 'Saudade de vocês 😀!';
    // A record is its text plus 5 bytes of label, and takes the end of the hole: 1 more byte of note, 1 less of letter.
    for (const [eaten, broken, left] of [[1, 0, 'Saudade de vocês 😀'], [2, 3, 'Saudade de vocês '], [4, 1, 'Saudade de vocês '], [5, 0, 'Saudade de vocês '], [7, 0, 'Saudade de você'], [8, 1, 'Saudade de voc'], [9, 0, 'Saudade de voc']] as const) {
      const notebook = engine.open();
      const { row } = notebook.insert(letter);
      notebook.insert('after');
      notebook.remove(row);
      if (eaten < 6) {
        // No record is this small, so the border of the leftovers is moved by hand.
        const sheet = notebook.sheet();
        check({ ...sheet, spans: sheet.spans.map((span) => (span.end === PAGE_SIZE ? { ...span, end: PAGE_SIZE - eaten } : span)) });
      } else {
        notebook.insert('n'.repeat(eaten - 5));
        check(notebook.sheet());
      }
      function check(sheet: Sheet): void {
        const glyphs = residueGlyphs(sheet);
        assert.equal(glyphs.filter(({ text }) => text !== BROKEN).map(({ text }) => text).join(''), left);
        assert.deepEqual(glyphs.filter(({ text }) => text === BROKEN).map(({ bytes: size }) => size), broken ? [broken] : []);
        assert.equal(surviving(sheet, letter).largest?.text, left);
      }
    }
  });

  it('does not take a newer note, or a deleted one, for the letter', () => {
    const notebook = engine.open();
    const { row } = notebook.insert('Domingo eu volto para casa.');
    notebook.insert('Domingo eu volto ao mercado.');
    notebook.setTrueEraser(true);
    notebook.remove(row);
    assert.equal(surviving(notebook.sheet(), 'Domingo eu volto para casa.').largest, null);
    assert.equal(findInFile(notebook.file(), 'Domingo eu volto').length, 1);
  });

  it('knows the longest text a page of this size can hold', () => {
    for (const [size, place] of [[985, 'blank'], [986, 'full']] as const) {
      const db = open();
      assert.equal(foresee(db.sheet(), size), place);
      db.run('insert into letters(body) values(?)', 'x'.repeat(size));
      assert.equal(spills(db.file()), place === 'full');
    }
  });

  it('refuses pages it does not understand', () => {
    const db = open();
    db.run('insert into letters(body) values(?)', 'x'.repeat(3000));
    assert.throws(() => db.sheet(), PageError);
    assert.throws(() => readSheet(new Uint8Array(PAGE_SIZE), 2), PageError);
    assert.throws(() => sheetOf(new Uint8Array(4096), 'letters'), PageError);
    assert.throws(() => sheetOf(open().file(), 'nothing'), PageError);
  });
});

describe('the claims about SQLite', () => {
  it('leaves deleted text by default, and says so in its own settings', () => {
    const db = new oo1.DB(':memory:', 'c');
    assert.equal(db.selectValue('pragma secure_delete'), 0);
    assert.equal(db.selectValue('pragma auto_vacuum'), 0);
    assert.equal(db.selectValue('pragma page_size'), 8192);
    db.close();
  });

  it('erases with secure_delete and with VACUUM', () => {
    for (const secure of [true, false]) {
      const db = open(`pragma secure_delete = ${secure ? 'on' : 'off'}`);
      for (const text of ['first note', 'a secret, só nosso 😀', 'last note']) db.run('insert into letters(body) values(?)', text);
      db.run('delete from letters where id = 2');
      assert.equal(findInFile(db.file(), 'secret').length, secure ? 0 : 1);
      if (!secure) db.run('vacuum');
      assert.equal(findInFile(db.file(), 'secret').length, 0);
      // The eraser cleans the record, not the list of pointers: one old address of 2 bytes stays after it.
      const residue = db.sheet().spans.filter(({ kind }) => kind === 'residue');
      assert.deepEqual(residue, secure ? [{ kind: 'residue', start: 12, end: 14 }] : []);
    }
  });

  it('gives the same page as another SQLite writing a real file on disk', () => {
    const folder = new URL('../../.cache/notebook-test/', import.meta.url).pathname;
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    try {
      const disk = new DatabaseSync(`${folder}disk.db`);
      disk.exec('pragma page_size = 1024; pragma secure_delete = off; create table letters(id integer primary key, body text not null)');
      const insert = disk.prepare('insert into letters(body) values(?)');
      const { letter, before, after, notes, remains } = STORIES.pt;
      for (const text of [...before, letter, ...after]) insert.run(text);
      disk.exec(`delete from letters where id = ${before.length + 1}`);
      for (const text of notes) insert.run(text);
      disk.close();

      const notebook = engine.open();
      notebook.remove(begin(notebook, STORIES.pt).row);
      for (const text of notes) notebook.insert(text);

      const file = new Uint8Array(readFileSync(`${folder}disk.db`));
      assert.deepEqual(sheetOf(file, 'letters'), notebook.sheet());
      assert.equal(surviving(sheetOf(file, 'letters'), letter).largest?.text, remains[2]);

      // And the exported bytes are a database that another SQLite opens and approves.
      writeFileSync(`${folder}export.db`, notebook.file());
      const reopened = new DatabaseSync(`${folder}export.db`);
      assert.deepEqual({ ...reopened.prepare('pragma integrity_check').get() }, { integrity_check: 'ok' });
      assert.equal(reopened.prepare('select count(*) as n from letters').get()?.['n'], notebook.all().length);
      reopened.close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
