/** The story, from top to bottom. What the paper shows always comes from the file SQLite has just exported. */
import { COLUMNS, type Groove, type InkMark, type Note, type Notebook, type Sheet } from '../contracts.ts';
import type { Engine } from '../db/notebook.ts';
import { findInFile, surviving } from '../db/glyphs.ts';
import { NOTE_LIMIT, TABLE, TEXT_LIMIT } from '../db/limits.ts';
import { sheetOf } from '../db/page.ts';
import { type Story, begin, notesFor } from '../db/story.ts';
import { effort } from '../hand/draw.ts';
import type { Words } from '../words/shape.ts';
import { around } from '../paper/coverage.ts';
import type { Desk } from './desk.ts';
import { byteLength, characters, fitting, inkOf } from './letter.ts';
import { type Place, groovesOf, halfway, lineOf, rows } from './marks.ts';
import type { Panel } from './panel.ts';
import type { Run } from './run.ts';

export interface World {
  readonly desk: Desk;
  readonly panel: Panel;
  readonly words: Words;
  readonly story: Story;
  readonly still: () => boolean;
  engine(): Promise<Engine>;
  /** The page of the file, for the part below the story. Without one, there is no notebook yet. `before`: it stays as it was before really deleting. */
  onSheet(sheet?: Sheet, before?: boolean): void;
  /** The sheet around this row. */
  savePicture(row: number): Promise<void>;
  share(): Promise<'copied' | 'sent' | 'failed'>;
  /** Address of the author's page. */
  readonly author: string;
  showHow(): void;
}

/** The notebook with the letter in it, and where the letter is, or was. */
interface Kept {
  readonly notebook: Notebook;
  readonly letter: Note;
  readonly at: Place;
  /** Rows written with the pen on the sheet that is being rubbed. */
  readonly inked: Set<number>;
  /** What was written over the letter, in order. */
  readonly notes: string[];
}

const FOUND = 0.8;
/** Letters below this many bytes are gone after a note or two. */
const SHORT = 90;
/** How long somebody rubs without finding more of the letter before the page says where it is, in milliseconds. */
const LOST = 1500, PAUSED = 3200;
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const last = (notebook: Notebook): Notebook['log'][number] | undefined => notebook.log.at(-1);

/** Opens with a letter being written. Resolves only when somebody wants to do it again with their own words. */
export async function tell(run: Run, world: World, { own, again }: { readonly own: boolean; readonly again: boolean }): Promise<void> {
  const { desk, panel, words, story, still } = world;
  let open: Notebook[] = [], ended = false;
  run.signal.addEventListener('abort', () => { for (const notebook of open) notebook.close(); open = []; });

  desk.letRub(false);
  desk.putPencilAway();
  panel.sql(undefined);
  panel.onPaper('');
  world.onSheet();
  // What was on the pad before goes away as paper does.
  if (again) { panel.nothing(); await run.after(desk.paper.turn([], { reduced: still() })); }
  const text = await writeLetter();
  const kept = await keep(text);
  panel.say(words.saved);
  await panel.offer(run, { go: ['remove', words.remove] });
  const backup = kept.notebook.file();
  await remove(kept);
  await uncover(kept);
  await writeOver(kept);
  await reallyDelete(kept);
  await copies(backup, kept);

  // 1. Write.
  async function writeLetter(): Promise<string> {
    let current = story.letter;
    panel.say(words.write);
    panel.nothing();
    if (own) return (await askLetter('')) ?? await example();
    return example();

    async function example(): Promise<string> {
      panel.say(words.write);
      current = story.letter;
      panel.onPaper(current);
      desk.paper.write([]);
      const writing = writeWith(inkOf(current), 2500, (marks) => desk.paper.write(marks));
      // It fails when the story starts over, and then nobody is waiting for it.
      writing.catch(() => undefined);
      await run.wait(still() ? 0 : 900);
      for (;;) {
        const choice = await panel.offer(run, { go: ['keep', words.keep], side: [['mine', words.mine]], paper: 'mine' });
        run.hurry();
        await writing;
        if (choice === 'keep') return current;
        const mine = await askLetter(current === story.letter ? '' : current);
        if (mine) return mine;
        panel.say(words.write);
        desk.paper.write(inkOf(current));
      }
    }
  }

  async function askLetter(value: string): Promise<string | undefined> {
    panel.say(words.writeMine);
    desk.close(isNarrow());
    desk.paper.write(inkOf(value));
    let shown: InkMark[] = [];
    const mine = await panel.ask(run, {
      label: words.field, hint: words.hint, send: words.keep, back: words.useExample, note: words.privacy, value,
      fit: (typed) => fitting(typed),
      advice: (typed) => (typed.trim() && byteLength(typed) < SHORT ? words.short : ''),
      room: (typed) => TEXT_LIMIT - byteLength(typed),
      onChange(typed) {
        const marks = inkOf(typed), newest = marks.at(-1);
        if (newest && marks.length > shown.length) desk.penAt(newest, 1); else desk.putPenAway();
        shown = marks;
        desk.paper.write(marks);
      },
    });
    desk.putPenAway();
    desk.close(false);
    if (mine) panel.onPaper(mine);
    return mine;
  }

  /** The pen goes over the marks at the speed each letter asks for. */
  async function writeWith(marks: readonly InkMark[], ms: number, show: (marks: InkMark[]) => void): Promise<void> {
    let sum = 0;
    const ends = marks.map(({ text: letter, seed }) => (sum += 0.35 + effort(letter, seed)));
    let shown = -1;
    await run.animate(still() ? 0 : ms, (t) => {
      const now = t * sum, index = ends.findIndex((end) => end > now), done = index < 0 ? marks.length : index;
      const mark = marks[done];
      if (mark) desk.penAt(mark, (now - (ends[done - 1] ?? 0)) / ((ends[done] ?? 1) - (ends[done - 1] ?? 0)));
      if (done !== shown) { shown = done; show(marks.slice(0, done)); }
    });
    desk.putPenAway();
  }

  /** Puts the letter in a real notebook, between ordinary notes. */
  async function keep(body: string, eraser = false): Promise<Kept> {
    const notebook = await openNotebook();
    const letter = begin(notebook, story, body);
    // By its turn and not by its words, which may be part of another note.
    const inserted = notebook.log.filter(({ sql }) => sql.startsWith('INSERT'))[story.before.length];
    if (eraser) notebook.setTrueEraser(true);
    panel.sql(eraser ? last(notebook) : inserted);
    const span = notebook.sheet().spans.find(({ row, kind }) => row === letter.row && kind === 'text')!;
    const made: Kept = { notebook, letter, at: { start: span.start, end: span.end, row: letter.row }, inked: new Set(), notes: [] };
    press(made);
    return made;
  }

  async function openNotebook(): Promise<Notebook> {
    for (;;) {
      const engine = world.engine();
      // Nobody needs to read "opening" when it is already open.
      const slow = setTimeout(() => { if (!run.signal.aborted) panel.say({ line: words.opening }); }, 250);
      try {
        const notebook = (await run.after(engine)).open();
        open.push(notebook);
        return notebook;
      } catch (error) {
        if (run.signal.aborted) throw error;
        clearTimeout(slow);
        panel.say(words.failed);
        await panel.offer(run, { go: ['retry', words.retry] });
      } finally { clearTimeout(slow); }
    }
  }

  function grooves({ notebook, at, inked }: Kept): Groove[] {
    const sheet = notebook.sheet();
    if (!ended) world.onSheet(sheet);
    return groovesOf(sheet, at, inked);
  }
  function press(kept: Kept): void { desk.paper.press(grooves(kept)); }

  // 2. Delete.
  async function remove({ notebook, letter, ...rest }: Kept): Promise<void> {
    panel.say({ line: words.removed });
    panel.onPaper('');
    notebook.remove(letter.row);
    panel.sql(last(notebook));
    press({ notebook, letter, ...rest });
    await run.after(desk.paper.tear({ reduced: still() }));
    await run.wait(450);
    panel.say({ line: words.searching });
    await run.wait(650);
    const found = notebook.search(letter.text);
    panel.sql(last(notebook));
    // Somebody may have written the same words as one of the other notes.
    panel.say(found.length ? words.same(found.length) : words.none);
    await run.wait(1700);
  }

  /** Squares of the letter that hold something to see. */
  function lettersOf({ notebook, letter, at }: Kept): number[] {
    const { runs } = surviving(notebook.sheet(), letter.text, at.start, true);
    return runs.flatMap(({ text: piece, offset }) => {
      let square = offset;
      return characters(piece).flatMap((each) => { const own = square; square += byteLength(each); return each.trim() ? [own] : []; });
    });
  }

  // 3. The pencil.
  async function uncover(kept: Kept): Promise<void> {
    const { at } = kept, squares = lettersOf(kept);
    const column = at.start % COLUMNS, row = Math.floor(at.start / COLUMNS);
    const width = Math.min(3.4, COLUMNS - column), corner = { x: column / COLUMNS, y: (row - 0.25) / COLUMNS, w: width / COLUMNS, h: 1.5 / COLUMNS };
    const touch = matchMedia('(pointer: coarse)').matches;
    panel.say(touch ? { line: words.pencil.line, more: words.pencilTouch } : words.pencil);
    await run.after(desk.bring([corner.x, corner.y + corner.h], 650, run.signal));
    await run.after(desk.rub(corner, { duration: 620, pressure: 0.7, signal: run.signal }));
    desk.letRub(true);

    const seen = (): boolean => desk.paper.covered(squares) >= FOUND;
    let most = desk.paper.covered(squares), since = performance.now(), touched = false, alone = false, where = row;
    const uncovered = new Promise<void>((done) => {
      desk.onRub = ([, y]) => {
        const now = performance.now(), share = desk.paper.covered(squares);
        if (!touched) { touched = true; since = now; }
        if (share > most + 0.01) { most = share; since = now; }
        where = Math.floor(y * COLUMNS);
        if (share >= FOUND) done();
      };
    });
    const help = setInterval(() => {
      const now = performance.now();
      if (alone) return;
      const lower = where < row, higher = where > Math.floor((at.end - 1) / COLUMNS);
      if (now - since < (touched && (lower || higher) ? LOST : PAUSED)) return;
      since = now;
      if (!touched) return desk.beckon();
      panel.more(lower ? words.lower : higher ? words.higher : words.here);
      const next = squares.find((square) => desk.paper.covered([square]) < 0.5) ?? at.start;
      desk.guide([(next % COLUMNS + 0.5) / COLUMNS, (Math.floor(next / COLUMNS) + 1) / COLUMNS]);
    }, 250);
    /** The pencil does it, unless a hand stops it. Then it can be asked again. */
    async function byItself(): Promise<void> {
      for (;;) {
        await panel.offer(run, { side: [['rub', words.rubForMe]] });
        panel.nothing();
        alone = true;
        const whole = await run.after(desk.rub(rows(at.start, at.end, 2, 2), { duration: 1900, signal: run.signal }));
        alone = false;
        since = performance.now();
        if (whole || seen()) return;
      }
    }
    try { await Promise.race([run.after(uncovered), byItself()]); } finally { clearInterval(help); desk.onRub = undefined; }
    panel.nothing();
    desk.letRub(false);
    // Nobody rubs every corner. The pencil finishes the lines that were found.
    const lines = rows(at.start, at.end, 1, 1), missing = Array.from({ length: lines.h * COLUMNS * COLUMNS }, (_, i) => lines.y * COLUMNS * COLUMNS + i).filter((square) => desk.paper.covered([square]) < 0.5);
    if (missing.length) await run.after(desk.rub(around(missing), { duration: 250 + missing.length * 6, seed: 2, signal: run.signal }));
    await readLine(kept);
    panel.say({ line: words.found }, kept.letter.text);
    await panel.offer(run, { go: ['over', words.over] });
  }

  /** The eye comes close to the first line of what is left. */
  async function readLine({ notebook, letter, at }: Kept): Promise<void> {
    const { largest } = surviving(notebook.sheet(), letter.text, at.start, true);
    if (!largest) return;
    desk.letRub(false);
    await desk.read(lineOf(largest.offset, largest.offset + largest.bytes), run);
    desk.letRub(true);
  }

  // 4. Write over it.
  async function writeOver(kept: Kept): Promise<void> {
    const papers: (string | undefined)[] = [...notesFor(story, kept.letter.text)];
    let mine = '';
    panel.say(words.choose);
    for (let turn = 0; turn < 3;) {
      const choice = await panel.offer(run, { notes: papers, side: [['mine', words.otherNote]] });
      let body = choice;
      if (choice === 'mine') {
        const typed = await panel.ask(run, {
          label: words.noteField, hint: words.noteHint, send: words.writeNote, back: words.back, value: mine,
          fit: (note) => fitting(note.replaceAll('\n', ' '), (each) => byteLength(each) <= NOTE_LIMIT),
          room: (note) => NOTE_LIMIT - byteLength(note),
          onChange(note) { mine = note; },
        });
        if (!typed) continue;
        body = typed;
        mine = '';
      }
      panel.nothing();
      const index = papers.indexOf(choice);
      if (index >= 0) papers[index] = undefined;
      const gone = await oneMore(kept, body, turn++);
      if (gone) break;
    }
    const { largest } = surviving(kept.notebook.sheet(), kept.letter.text, kept.at.start, true);
    // The picture speaks for a moment before anything else is offered.
    await run.wait(still() ? 0 : 1500);
    const save = async (): Promise<void> => {
      panel.relabel('save', words.saving);
      const said = await world.savePicture(Math.floor(largest!.offset / COLUMNS)).then(() => words.ready, () => words.saveFailed);
      await tellFor('save', said, words.save);
    };
    await panel.offer(run, { go: ['how', words.how], side: largest ? [['save', words.save]] : [], stay: { save } });
  }

  /** What happened, for a moment, on the button that was pressed. */
  async function tellFor(id: string, said: string, label: string): Promise<void> {
    panel.relabel(id, said);
    panel.whisper(said);
    await sleep(1600);
    panel.relabel(id, label);
    panel.whisper('');
  }

  /** Writes a note where SQLite put it. True when nothing of the letter can be read any more. */
  async function oneMore(kept: Kept, body: string, turn: number): Promise<boolean> {
    const { notebook, letter, at, inked, notes } = kept;
    const left = (): string => surviving(notebook.sheet(), letter.text, at.start, true).largest?.text ?? '';
    const before = groovesOf(notebook.sheet(), at, inked);
    desk.letRub(false);
    desk.putPencilAway();
    panel.say({ line: words.writing });
    const note = notebook.insert(body);
    inked.add(note.row);
    notes.push(body);
    panel.sql(last(notebook));
    const after = grooves(kept), cell = notebook.sheet().spans.filter(({ row }) => row === note.row);
    const place: Place = { start: cell[0]!.start, end: cell.at(-1)!.end };
    const ink = after.filter(({ square }) => square >= place.start && square < place.end).sort((a, b) => a.square - b.square);
    // Marks of the label too: they also take the place of what was there. The first note teaches the rule, the others can be quicker.
    await writeWith(ink, Math.min(2600, 700 + ink.length * 42) * (turn ? 0.7 : 1), (marks) => {
      const newest = marks.at(-1);
      desk.paper.press(halfway(before, after, place, newest ? newest.square + (newest.squares ?? 1) : place.start));
    });
    desk.paper.press(after);
    const area = rows(Math.min(at.start, place.start), Math.max(at.end, place.end), 0, 1);
    desk.setDown(area.y + area.h, run.signal);
    const rest = left();
    if (rest && turn === 2) await readLine(kept);
    desk.letRub(true);
    if (!rest) panel.say(words.gone);
    else panel.say({ line: place.start >= at.end || place.end <= at.start ? words.untouched : words.left[turn]! }, rest);
    return !rest;
  }

  // 5. Really delete.
  async function reallyDelete(kept: Kept): Promise<void> {
    panel.say(words.ways);
    // From here on the pages are clean, and the one worth looking at is this.
    ended = true;
    world.onSheet(kept.notebook.sheet(), true);
    let way = await panel.offer(run, { ways: true });
    let source = kept, onDesk = true, copied = false;
    for (;;) {
      panel.nothing();
      desk.letRub(false);
      let clean: boolean;
      if (way === 'eraser') clean = await withEraser(kept);
      else {
        // A notebook that was copied clean has nothing left to show, so the same steps make another one.
        if (copied) source = await sameAgain(kept);
        if (!onDesk) await putBack(source);
        clean = await copyClean(source);
        copied = true;
      }
      onDesk = false;
      panel.say(clean ? words.nothing : { line: words.stillThere });
      desk.letRub(true);
      const choice = await panel.offer(run, { go: ['copies', words.copies], side: [['other', words.otherWay]] });
      if (choice === 'copies') return;
      way = way === 'eraser' ? 'clean' : 'eraser';
    }
  }

  async function sameAgain({ letter, at, notes }: Kept): Promise<Kept> {
    const notebook = await openNotebook(), same = begin(notebook, story, letter.text);
    notebook.remove(same.row);
    return { notebook, letter: same, at, notes, inked: new Set(notes.map((note) => notebook.insert(note).row)) };
  }

  /** The sheet with what the notes left returns to the desk, to be seen before it goes. */
  async function putBack(kept: Kept): Promise<void> {
    panel.say({ line: words.earlier });
    panel.sql(undefined);
    desk.putPencilAway();
    await run.after(desk.paper.lay(grooves(kept), { reduced: still() }));
    const area = rows(kept.at.start, kept.at.end, 2, 2);
    await run.after(desk.bring([0.02, area.y + area.h], 350, run.signal));
    await run.after(desk.rub(area, { duration: 800, seed: 3, signal: run.signal }));
    await run.wait(700);
  }

  /** Turning the eraser on afterwards would not clean what is already there, so this needs a new notebook. */
  async function withEraser({ letter }: Kept): Promise<boolean> {
    panel.say(words.eraserFirst);
    panel.sql(undefined);
    desk.putPencilAway();
    await run.after(desk.paper.turn([], { reduced: still() }));
    desk.paper.write([]);
    await writeWith(inkOf(letter.text), 1700, (marks) => desk.paper.write(marks));
    const fresh = await keep(letter.text, true);
    await run.wait(900);
    panel.say({ line: words.eraserOn });
    fresh.notebook.remove(fresh.letter.row);
    panel.sql(last(fresh.notebook));
    press(fresh);
    await run.after(desk.paper.tear({ reduced: still() }));
    return look(fresh);
  }

  async function copyClean(kept: Kept): Promise<boolean> {
    panel.say({ line: words.copying });
    desk.putPencilAway();
    kept.notebook.copyClean();
    panel.sql(last(kept.notebook));
    const copied: Kept = { ...kept, inked: new Set() };
    await run.after(desk.paper.turn(grooves(copied), { reduced: still() }));
    return look(copied);
  }

  /** The pencil goes over everything that is written. True when nothing of the letter is there. */
  async function look(kept: Kept): Promise<boolean> {
    await run.wait(350);
    panel.say({ line: words.rubbing });
    const sheet = kept.notebook.sheet(), first = sheet.spans.find(({ kind }) => kind === 'label')?.start ?? 0;
    const area = rows(Math.min(first, kept.at.start), COLUMNS * COLUMNS, 1);
    await run.after(desk.bring([0.02, area.y + area.h * 0.4], 450, run.signal));
    await run.after(desk.rub(area, { duration: 2300, seed: 9, signal: run.signal }));
    // Beside the lowest rows it would cover the line under the paper.
    desk.setDown(0.4, run.signal);
    return !surviving(sheet, kept.letter.text, kept.at.start, true).largest;
  }

  // 6. And a copy? Its page goes to the desk, read from the bytes kept before the deletion.
  async function copies(backup: Uint8Array, { letter, at }: Kept): Promise<void> {
    const sheet = sheetOf(backup, TABLE), [found = 0] = findInFile(backup, letter.text);
    panel.say({ line: words.copyMade });
    panel.line(words.backupLine, words.atByte(found.toLocaleString(words.locale)));
    desk.letRub(false);
    desk.putPencilAway();
    await run.after(desk.paper.lay(groovesOf(sheet, at, new Set()), { reduced: still() }));
    const area = rows(at.start, at.end, 2, 2);
    await run.after(desk.bring([0.02, area.y + area.h], 450, run.signal));
    await run.after(desk.rub(area, { duration: 1900, seed: 4, signal: run.signal }));
    desk.setDown(area.y + area.h, run.signal);
    // The first note had taken the last line. Here it is again.
    const end = Math.floor((at.end - 1) / COLUMNS) * COLUMNS;
    await desk.read(lineOf(Math.max(at.start, end), at.end), run);
    desk.letRub(true);
    panel.say(words.backup);
    panel.onPaper(letter.text);
    await run.wait(still() ? 0 : 1300);
    const share = async (): Promise<void> => {
      const done = await world.share();
      if (done !== 'sent') await tellFor('share', done === 'copied' ? words.copied : words.notCopied, words.share);
    };
    await panel.offer(run, { go: ['again', words.again], side: [['how', words.howItWorks], ['share', words.share], ['who', words.who, world.author]], stay: { how: world.showHow, share } });
  }
}

/** One column: the paper above, the words around it. */
const isNarrow = (): boolean => matchMedia('(max-aspect-ratio: 5/4), (max-width: 559px)').matches;
