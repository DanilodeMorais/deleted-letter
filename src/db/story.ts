/**
 * The texts the story starts with. The words were chosen; everything that happens to them is SQLite's doing.
 *
 * The measures are bytes, not letters (accents take two), so the page reads like ruled paper of 32 squares:
 * - an ordinary note has 27 bytes and its label 5, one full row;
 * - the example letter has 128, four full rows, and begins at the left edge;
 * - a new note takes the end of the free space, so each ready note eats exactly the last row of the letter.
 * All ready notes have the same size: what remains depends on how many were written, not on their order.
 */
import type { Note, Notebook } from '../contracts.ts';

export type Language = 'pt' | 'en';

export interface Story {
  readonly letter: string;
  /** Notes already in the notebook when the letter is written. */
  readonly before: readonly string[];
  /** Notes written after the letter. With them its space becomes a hole between records, with a torn label. */
  readonly after: readonly string[];
  /** Three ready notes to write over the deleted letter. */
  readonly notes: readonly [string, string, string];
  /** What can still be read of the example letter after one, two and three of them. Checked against the real database. */
  readonly remains: readonly [string, string, string];
  /** For letters with less room: shorter notes, that leave something of the letter for the next one to take. */
  readonly shorter: { readonly medium: readonly [string, string, string]; readonly small: readonly [string, string, string] };
}

export { NOTE_LIMIT } from './limits.ts';

export const STORIES: Readonly<Record<Language, Story>> = {
  pt: {
    letter: 'Mãe, ainda guardo o seu bilhete na mochila. Eu devia ter ligado antes. Domingo eu vou pra casa. Me espera com a luz acesa, tá?',
    before: [
      'Trocar a lâmpada do abajur',
      'Comprar ração para o gato',
      'Reunião na quarta, às 10h',
      'Buscar o casaco no conserto',
      'Imprimir os boletos do mês',
      'Regar as plantas da varanda',
      'Consertar a porta do quarto',
      'Devolver o livro da Juliana',
    ],
    after: ['Ligar para a Juliana', 'Buscar encomenda no correio'],
    notes: ['Comprar leite, pão e café', 'Pagar a conta de luz dia 10', 'Dentista na quinta às 9h30'],
    remains: [
      'Mãe, ainda guardo o seu bilhete na mochila. Eu devia ter ligado antes. Domingo eu vou pra casa.',
      'Mãe, ainda guardo o seu bilhete na mochila. Eu devia ter ligado',
      'Mãe, ainda guardo o seu bilhete',
    ],
    shorter: { medium: ['Leite e pão', 'Conta de luz', 'Dentista 9h30'], small: ['Pão', 'Luz', '9h30'] },
  },
  en: {
    letter: "Mom, I still carry your old note in my bag. I should have called sooner. I'm coming home Sunday. Leave the porch light on, okay?",
    before: [
      'New light bulb for the hall',
      'Buy cat food and cat litter',
      'Meeting on Wednesday at ten',
      'Pick up my coat on Thursday',
      'Print the photos for Daniel',
      'Water the plants on Tuesday',
      'Fix the bedroom door handle',
      "Return Julia's library book",
    ],
    after: ['Call Julia on Monday', 'Mail the package to Grandma'],
    notes: ['Buy milk, bread, and coffee', 'Pay the power bill tomorrow', 'Dentist on Thursday at 2:30'],
    remains: [
      "Mom, I still carry your old note in my bag. I should have called sooner. I'm coming home Sunday.",
      'Mom, I still carry your old note in my bag. I should have called',
      'Mom, I still carry your old note',
    ],
    shorter: { medium: ['Milk, bread', 'Power bill', 'Dentist 2:30'], small: ['Milk', 'Rent', '2:30'] },
  },
};

/** Letters of this many bytes keep a few words after three notes of 32 bytes, or of about 17, labels included. */
const LONG = 112, MEDIUM = 66;

/** The ready notes for a letter: short letters leave little room, and a note that does not fit goes somewhere else. */
export function notesFor(story: Story, letter: string): readonly [string, string, string] {
  const size = new TextEncoder().encode(letter).length;
  return size >= LONG ? story.notes : size >= MEDIUM ? story.shorter.medium : story.shorter.small;
}

/** Writes the story in an empty notebook, in the order a person would, and returns the letter. */
export function begin(notebook: Notebook, story: Story, letter = story.letter): Note {
  for (const text of story.before) notebook.insert(text);
  const note = notebook.insert(letter);
  for (const text of story.after) notebook.insert(text);
  return note;
}
