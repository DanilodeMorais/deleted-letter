/**
 * Takes the pictures the page needs from the page itself, running in Chrome: node tools/pictures.ts
 * One for links, one for readers without JavaScript and one for the README. Run it when the story or the paper changes, then build again.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Tab, openChrome, pause } from '../tests/e2e/lib/chrome.ts';
import { SIDE, press, toTheThirdNote } from '../tests/e2e/lib/story.ts';
import { words as en } from '../src/words/en.ts';
import { words as pt } from '../src/words/pt.ts';
import { serve } from './serve.ts';

const ROOT = join(import.meta.dirname, '..'), OUT = join(ROOT, 'src/assets/pictures'), MEDIA = join(ROOT, 'media');
const WIDTH = 1200, HEIGHT = 630;
/** Rows of the sheet at the top of the picture for links. The line that stayed is row 20, and two notes fit below it. */
const FIRST = 5.6;

const save = (folder: string, name: string, data: string): Promise<void> => writeFile(join(folder, name), Buffer.from(data, 'base64'));

/** The sheet on the screen, very close, with the title written on its empty half. */
async function forLinks(tab: Tab, title: string): Promise<string> {
  const [x, y, w] = await tab.run<[number, number, number]>("(() => { const b = document.querySelector('.rubbing').getBoundingClientRect(); return [b.x, b.y, b.width]; })()");
  const square = w / 33.7;
  const { data } = await tab.send('Page.captureScreenshot', { format: 'png', clip: { x: x + 0.35 * square, y: y + (FIRST + 2.2) * square, width: w - 0.7 * square, height: (w - 0.7 * square) * HEIGHT / WIDTH, scale: 1 } });
  return tab.run<string>(`(async () => {
    const image = new Image();
    image.src = 'data:image/png;base64,${String(data)}';
    await image.decode();
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = ${WIDTH}; canvas.height = ${HEIGHT};
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, ${WIDTH}, ${HEIGHT});
    await document.fonts.load('600 150px "Barlow Condensed"');
    ctx.font = '600 164px "Barlow Condensed"';
    ctx.fillStyle = '#1b2430';
    ${JSON.stringify(title)}.split('\\n').forEach((line, i) => ctx.fillText(line, 58, 168 + i * 152));
    return canvas.toDataURL('image/jpeg', 0.88).split(',')[1];
  })()`);
}

await mkdir(OUT, { recursive: true });
await mkdir(MEDIA, { recursive: true });
const site = await serve(0), chrome = await openChrome();
try {
  for (const words of [en, pt]) {
    const { lang } = words, tab = await chrome.tab({ width: 1600, height: 1000, ratio: 2 });
    await tab.open(site.url + (lang === 'pt' ? 'pt/' : ''));
    await toTheThirdNote(tab);
    await pause(1500);
    await save(OUT, `share-${lang}.jpg`, await forLinks(tab, words.pictureTitle));
    const { data } = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 86, clip: { x: 0, y: 0, width: 1600, height: 984, scale: 0.5 } });
    await save(MEDIA, `story-${lang}.jpg`, String(data));

    // The same file a visitor gets from "save this picture".
    await tab.run('void (URL.createObjectURL = (blob) => { window.saved = blob; return "#"; })');
    await press(tab, SIDE);
    await tab.until('window.saved', 'the picture');
    await save(OUT, `sheet-${lang}.jpg`, await tab.run<string>(`(async () => {
      const image = await createImageBitmap(window.saved), canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
    })()`));
    await tab.close();
  }
} finally {
  await chrome.close();
  await site.close();
}
