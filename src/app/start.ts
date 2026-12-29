/** Puts the pieces together and tells the story, again and again if asked. */
import type { Engine } from '../db/notebook.ts';
import { STORIES } from '../db/story.ts';
import type { Words } from '../words/shape.ts';
import { createDesk } from './desk.ts';
import { createExplorer } from './explore.ts';
import { ADDRESS, hand, makePicture } from './keepsake.ts';
import { PORTFOLIO } from '../page/links.ts';
import { createPanel } from './panel.ts';
import { type Run, Stopped, startRun } from './run.ts';
import { tell } from './story.ts';

export function start(words: Words): void {
  if (typeof WebAssembly !== 'object') { document.documentElement.classList.add('no-story'); return; }
  const root = document.querySelector<HTMLElement>('#desk')!;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const still = (): boolean => calm.matches;
  const desk = createDesk(root, root.querySelector<HTMLElement>('.stage')!, still);
  const panel = createPanel(root, words);
  const explore = createExplorer(document.querySelector<HTMLElement>('#sheet')!, words);

  let loading: Promise<Engine> | undefined;
  const engine = (): Promise<Engine> => {
    loading ??= import('../db/notebook.ts').then(({ loadEngine }) => loadEngine(new URL(root.dataset['wasm']!, document.baseURI)));
    // A failed attempt must not be the answer for ever.
    loading.catch(() => { loading = undefined; });
    return loading;
  };
  // The first picture comes first. The database has the seconds of the writing to arrive.
  requestAnimationFrame(() => setTimeout(() => void engine().catch(() => undefined), 60));

  const how = document.querySelector<HTMLElement>('#how')!;
  let run: Run | undefined, told = 0, stop = new AbortController(), pressedAt = 0;
  async function play(own: boolean): Promise<void> {
    stop.abort();
    stop = new AbortController();
    const mine = run = startRun(stop.signal);
    try {
      await tell(mine, {
        desk, panel, words, story: STORIES[words.lang], still, engine, onSheet: explore,
        savePicture: async (row) => hand(await makePicture(desk.paper, words, row), words.pictureFile),
        share, author: PORTFOLIO + (words.lang === 'pt' ? 'pt/' : ''),
        showHow: () => { how.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' }); how.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true }); },
      }, { own, again: told++ > 0 });
      void play(true);
    } catch (error) {
      if (!(error instanceof Stopped)) throw error;
    }
  }

  async function share(): Promise<'copied' | 'sent' | 'failed'> {
    const url = `https://${ADDRESS}/${words.lang === 'pt' ? 'pt/' : ''}`;
    if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) {
      // Closing the list of apps is an answer too.
      try { await navigator.share({ title: words.title, text: words.shareText, url }); } catch { /* Nothing was sent. */ }
      return 'sent';
    }
    try { await navigator.clipboard.writeText(url); return 'copied'; } catch { return 'failed'; }
  }

  // A tap on nothing in particular means "go on". The second half of a double tap does not.
  const hurry = (): void => { if (performance.now() - pressedAt > 450) run?.hurry(); };
  root.addEventListener('pointerdown', (event) => { if (!(event.target as Element).closest('button, a, textarea, .rubbing')) hurry(); });
  root.addEventListener('click', (event) => { if ((event.target as Element).closest('button')) pressedAt = performance.now(); }, true);
  addEventListener('keydown', (event) => { if ((event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') && !(event.target as Element).closest('button, a, textarea, [tabindex="0"]')) hurry(); });

  root.querySelector('.restart')!.addEventListener('click', () => void play(false));

  // With a keyboard on the screen, some phones keep the page tall and only move it. The desk takes what is really visible.
  const seen = window.visualViewport;
  const fitView = (): void => { if (seen) root.style.setProperty('--view', `${Math.round(seen.height)}px`); };
  seen?.addEventListener('resize', () => { fitView(); if (root.classList.contains('writing')) scrollTo(0, 0); });
  fitView();

  void play(false);
}
