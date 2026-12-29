/** The steps of the story, as a person takes them. */
import { type Tab, pause } from './chrome.ts';

/** True when the element is there and nothing around it is hidden. */
export const seen = (selector: string): string => `(() => { const it = document.querySelector(${JSON.stringify(selector)}); return it && !it.closest('[hidden]') && !it.disabled; })()`;
export const GO = '.acts > .go', SIDE = '.side .quiet';
/** The app ignores a press that comes too soon after the buttons change, as people's second taps do. */
const REFLEX = 400;

export async function press(tab: Tab, selector: string, limit = 15_000): Promise<void> {
  await tab.until(seen(selector), selector, limit);
  await pause(REFLEX);
  await tab.click(selector);
}
/** What a person reads: spaces that never break are still spaces. */
const PLAIN = "((s) => document.querySelector(s).textContent.replaceAll('\\u00a0', ' '))";
export const says = (tab: Tab): Promise<string> => tab.run<string>(`${PLAIN}('.line')`);
export const reads = (tab: Tab): Promise<string> => tab.run<string>(`${PLAIN}('.more')`);
export const sql = (tab: Tab): Promise<string> => tab.run<string>("document.querySelector('.sql').textContent");
export const until = (tab: Tab, line: string, limit = 15_000): Promise<void> => tab.until(`${PLAIN}('.line') === ${JSON.stringify(line)}`, `the line "${line}"`, limit);

/** Rubs with a finger or a mouse, up and down, from left to right, between two rows of the sheet. */
export async function rub(tab: Tab, { from, to, touch }: { readonly from: number; readonly to: number; readonly touch: boolean }): Promise<void> {
  const [x, y, w] = await tab.run<[number, number, number]>("(() => { const b = document.querySelector('.rubbing').getBoundingClientRect(); return [b.x, b.y, b.width]; })()");
  const square = w / 33.7, aside = touch ? [14, 42] as const : [0, 0] as const;
  const points: [number, number][] = [];
  for (let i = 0; i < 26; i++) for (let step = 0; step <= 6; step++) {
    const t = i % 2 ? 1 - step / 6 : step / 6;
    points.push([x + (1.85 + i * 1.2 + t * 2.4) * square + aside[0], y + (to + 2.2 - t * (to - from)) * square + aside[1]]);
  }
  await (touch ? tab.touch(points) : tab.drag(points));
}

/** To the moment after the third note. */
export async function toTheThirdNote(tab: Tab): Promise<void> {
  for (const next of [GO, GO, SIDE, GO, '.note:nth-child(1)', '.note:nth-child(2)', '.note:nth-child(3)']) await press(tab, next);
  await tab.until(seen(GO), 'the third note', 15_000);
}
