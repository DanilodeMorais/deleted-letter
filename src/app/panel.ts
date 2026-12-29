/** The words, the small line of SQL and the things to press. One thing to do at a time. */
import type { Notebook } from '../contracts.ts';
import { paint } from '../hand/draw.ts';
import type { Say, Words } from '../words/shape.ts';
import { characters } from './letter.ts';
import type { Run } from './run.ts';

export interface Offer {
  /** The obvious one. */
  readonly go?: readonly [id: string, label: string];
  readonly side?: readonly (readonly [id: string, label: string, href?: string])[];
  /** Paper notes, by position; a used one leaves its place empty. */
  readonly notes?: readonly (string | undefined)[];
  readonly ways?: boolean;
  /** A tap on the paper means the same as this one. */
  readonly paper?: string;
  /** These do something and leave the offer as it is. After anything else the desk is clear until the next offer. */
  readonly stay?: Readonly<Record<string, () => void | Promise<void>>>;
}

export interface Panel {
  say(say: Say, letter?: string): void;
  sql(entry: Notebook['log'][number] | undefined): void;
  line(code: string, result: string): void;
  /** Changes only the smaller sentence. */
  more(text: string): void;
  /** What is written on the paper, for who cannot see it. */
  onPaper(text: string): void;
  /** A small confirmation, only for who listens to the page. */
  whisper(text: string): void;
  /** Shows what can be done and waits for one of them. */
  offer(run: Run, offer: Offer): Promise<string>;
  /** Takes everything away until the next offer. */
  nothing(): void;
  relabel(id: string, label: string): void;
  /** A real text field. Resolves with the text, or with undefined when the person goes back. */
  ask(run: Run, field: Field): Promise<string | undefined>;
}

export interface Field {
  readonly label: string; readonly hint: string; readonly send: string; readonly back: string; readonly note?: string;
  readonly value: string;
  /** Cuts what does not fit. */
  fit(text: string): string;
  room(text: string): number;
  /** Said while the text could be better, in place of the note. */
  advice?(text: string): string;
  onChange(text: string): void;
}

/** No line ends with a word of one letter. */
export const joined = (text: string): string => text.replace(/(?<=^|\s)(\p{L}) /gu, '$1\u00a0');

/** A tap meant for the button that was here a moment ago. */
const REFLEX = 380;
/** The person hears about the limit only when it is near. */
const NEAR = 30;

const shorten = (text: string, most: number): string => {
  const all = characters(text);
  if (all.length <= most) return text;
  const part = Math.floor((most - 1) / 2);
  // Whole words, unless a single word is all there is.
  const head = all.slice(0, part + 1).join('').replace(/(?<=\S)\s+\S*$/, ''), tail = all.slice(-part - 1).join('').replace(/^\S*\s+(?=\S)/, '');
  return `${characters(head).slice(0, part).join('')}…${characters(tail).slice(-part).join('')}`;
};

export function createPanel(root: HTMLElement, words: Words): Panel {
  const find = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const say = find('.say'), line = find('.line'), more = find('.more'), sql = find('.sql'), acts = find('.acts');
  const go = find<HTMLButtonElement>('.go'), side = find('.side'), notes = find('.notes'), ways = find('.ways');
  const paper = find('.on-paper'), whisper = find('.whisper'), stage = find('.stage');
  const form = find<HTMLFormElement>('.own'), field = find<HTMLTextAreaElement>('.own textarea');
  let shownAt = 0, returning = false;
  /** Stops listening to the offer before this one. */
  let forget = (): void => undefined;

  const button = (id: string, label: string): HTMLButtonElement => Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: label, value: id });
  const pressable = (): HTMLElement | undefined => [...acts.querySelectorAll<HTMLElement>('button, textarea, a')].find((each) => !each.closest('[hidden]') && !(each as HTMLButtonElement).disabled);
  /** The place of the buttons keeps the keyboard while there are none. */
  const wait = (): void => { returning = true; acts.focus({ preventScroll: true }); };
  acts.addEventListener('keydown', (event) => { if (event.key === 'Tab' && !event.shiftKey && !pressable()) event.preventDefault(); });

  function nothing(): void {
    forget();
    if (acts.contains(document.activeElement)) wait();
    go.hidden = side.hidden = notes.hidden = ways.hidden = form.hidden = true;
    root.classList.remove('writing');
  }

  function show(): void {
    shownAt = performance.now();
    acts.classList.remove('fresh');
    void acts.offsetWidth;
    acts.classList.add('fresh');
    // Whoever was here with the keyboard stays here.
    if (returning && (document.activeElement === document.body || acts.contains(document.activeElement))) pressable()?.focus({ preventScroll: true });
    returning = false;
  }

  function drawNotes(texts: readonly (string | undefined)[]): void {
    notes.replaceChildren(...texts.map((text) => {
      const note = button(text ?? '', '');
      note.className = 'note';
      note.disabled = text === undefined;
      if (text) { note.append(handwritten(text)); note.setAttribute('aria-label', text); }
      return note;
    }));
  }

  /** In one column the sentence has the room between the title and the paper. A long one is set smaller, and the paper stays where it is. */
  function fitSay(): void {
    const bar = find('.bar').getBoundingClientRect(), stage = find('.stage').getBoundingClientRect();
    for (let size = 1; size > 0.6; size -= 0.06) {
      say.style.setProperty('--fit', size.toFixed(2));
      if (stage.left < bar.right - 1 && say.offsetHeight > stage.top - bar.bottom) continue;
      return;
    }
  }
  new ResizeObserver(fitSay).observe(root);
  document.fonts.ready.then(fitSay, () => undefined);

  function write(what: string, result: string): void {
    const code = document.createElement('code'), after = document.createElement('span');
    code.textContent = what;
    after.textContent = `→ ${result}`;
    sql.replaceChildren(code, after);
  }

  return {
    say({ line: big, more: small = '' }, letter) {
      line.textContent = joined(big);
      more.textContent = joined(letter === undefined ? small : `“${shorten(letter, 150).trim()}”`);
      more.classList.toggle('letter', letter !== undefined);
      say.classList.toggle('quote', letter !== undefined && characters(letter).length <= 40);
      fitSay();
      say.classList.remove('new');
      void say.offsetWidth;
      say.classList.add('new');
    },
    sql(entry) {
      if (!entry) { sql.replaceChildren(); return; }
      const narrow = matchMedia('(max-width: 600px)').matches, plain = narrow ? entry.sql.replace('id, body FROM letters', '…').replace('letters(body) VALUES', 'letters …') : entry.sql;
      const rows = /^(\d+) rows?$/.exec(entry.result);
      write(plain.replace(/'((?:[^']|'')*)'/g, (_, text: string) => `'${shorten(text, narrow ? 14 : 25)}'`), rows ? words.rows(Number(rows[1])) : entry.result);
    },
    line: write,
    more(text) { if (more.textContent !== text) more.textContent = text; },
    onPaper(text) { paper.textContent = text ? words.onPaper(text) : ''; },
    whisper(text) { whisper.textContent = text; },
    nothing,
    relabel(id, label) { const found = [...side.querySelectorAll('button')].find(({ value }) => value === id); if (found) found.textContent = label; },
    offer(run, { go: main, side: quiet = [], notes: papers, ways: both = false, paper: onPaper, stay = {} }) {
      nothing();
      go.hidden = !main;
      if (main) { [go.value, go.textContent] = main; }
      side.hidden = !quiet.length;
      side.replaceChildren(...quiet.map(([id, label, href]) => (href ? Object.assign(document.createElement('a'), { className: 'quiet', textContent: label, href }) : button(id, label))));
      notes.hidden = !papers;
      if (papers) drawNotes(papers);
      ways.hidden = !both;
      show();
      return run.after(new Promise((done) => {
        const listening = new AbortController(), { signal } = listening, busy = new Set<string>();
        const choose = (id: string): void => { nothing(); done(id); };
        const early = (): boolean => performance.now() - shownAt < REFLEX;
        forget = () => listening.abort();
        acts.addEventListener('click', (event) => {
          const pressed = (event.target as Element).closest('button');
          if (!pressed || pressed.type === 'submit' || early()) return;
          const id = pressed.value, here = stay[id];
          if (!here) return choose(id);
          if (busy.has(id)) return;
          busy.add(id);
          void Promise.resolve(here()).finally(() => busy.delete(id));
        }, { signal });
        if (onPaper) stage.addEventListener('click', () => { if (!early()) choose(onPaper); }, { signal });
      }));
    },
    ask(run, { label, hint, send, back, note = '', value, fit, room, advice, onChange }) {
      nothing();
      form.hidden = false;
      root.classList.add('writing');
      const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!, leave = form.querySelector<HTMLButtonElement>('.back')!, status = form.querySelector<HTMLElement>('.status')!;
      form.querySelector('label')!.textContent = label;
      field.placeholder = hint;
      submit.textContent = send;
      leave.textContent = back;
      field.value = value;
      let composing = false, warned = false, full = false;
      const change = (): void => {
        if (composing) return;
        const kept = fit(field.value);
        if (kept !== field.value) { const at = field.selectionStart; field.value = kept; field.setSelectionRange(at, at); }
        const left = room(kept);
        status.textContent = left <= NEAR ? words.room(left) : advice?.(kept) || note;
        // Said once when it is near and once when it is over, not at every letter.
        if (left <= NEAR !== warned || (left <= 0) !== full) { warned = left <= NEAR; full = left <= 0; whisper.textContent = warned ? words.room(left) : ''; }
        status.classList.toggle('near', left <= NEAR);
        submit.disabled = !kept.trim();
        onChange(kept);
      };
      shownAt = performance.now();
      returning = false;
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
      return run.after(new Promise<string | undefined>((done) => {
        const listening = new AbortController(), { signal } = listening;
        const end = (text: string | undefined): void => {
          if (performance.now() - shownAt < REFLEX) return;
          listening.abort();
          wait();
          root.classList.remove('writing');
          done(text);
        };
        run.signal.addEventListener('abort', () => listening.abort());
        field.addEventListener('compositionstart', () => { composing = true; }, { signal });
        field.addEventListener('compositionend', () => { composing = false; change(); }, { signal });
        field.addEventListener('input', change, { signal });
        field.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') end(undefined);
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) form.requestSubmit();
        }, { signal });
        leave.addEventListener('click', () => end(undefined), { signal });
        form.addEventListener('submit', (event) => { event.preventDefault(); const text = fit(field.value).trim(); if (text) end(text); }, { signal });
        change();
      }));
    },
  };
}

const NOTE_COLUMNS = 10, NOTE_ROWS = 7;

/** A few words on a small piece of the same paper, in the same hand. */
function handwritten(text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), size = 13 * Math.min(3, Math.max(2, devicePixelRatio || 1));
  canvas.width = (NOTE_COLUMNS + 1) * size;
  canvas.height = NOTE_ROWS * size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && characters(`${last} ${word}`).length <= NOTE_COLUMNS) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
  }
  ctx.strokeStyle = '#2444a8';
  const top = (NOTE_ROWS - lines.length * 1.6) / 2 + 0.2;
  lines.forEach((words, row) => characters(words).forEach((letter, column) => paint(ctx, letter, { x: (column + 0.6) * size, y: (top + row * 1.6) * size, size, seed: row * 40 + column, squares: 1, pressure: true, pen: size * 0.095 })));
  return canvas;
}
