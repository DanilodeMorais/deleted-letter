/** The picture somebody takes home: the sheet as it is, around the letter, with a title and the address. Made and kept on the device. */
import { PAPER } from '../paper/geometry.ts';
import type { LivePaper } from '../paper/paper.ts';
import type { Words } from '../words/shape.ts';

export const ADDRESS = 'danilodemorais.github.io/deleted-letter';
const AUTHOR = 'Danilo de Morais';
export const KEEPSAKE = { w: 1080, h: 1080 } as const;
/** The strip of paper: from one side of the picture to the other, under the title. */
const TOP = 336, BOTTOM = 976, SIDE = 60;

export async function makePicture(paper: LivePaper, words: Words, row: number): Promise<Blob> {
  const { w, h } = KEEPSAKE, tall = BOTTOM - TOP;
  const square = w / (PAPER.w - 0.9);
  // The letter a little above the middle, without going past the ends of the sheet.
  const first = Math.min(PAPER.y + PAPER.h - 0.3 - tall / square, Math.max(PAPER.y + 0.3, row - 8));
  const strip = await createImageBitmap(await paper.picture({ w, h: tall, place: { square, x: (w - 32 * square) / 2, y: -first * square } }));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.fillStyle = '#d9dfe6';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.shadowColor = 'rgb(28 38 52 / .35)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 5;
  ctx.drawImage(strip, 0, TOP);
  ctx.restore();
  await Promise.all([document.fonts.load('600 80px "Barlow Condensed"'), document.fonts.load('500 30px Barlow')]);
  const lines = words.pictureTitle.split('\n');
  ctx.fillStyle = '#1b2430';
  ctx.textBaseline = 'alphabetic';
  let size = 152;
  do ctx.font = `600 ${size -= 2}px "Barlow Condensed", sans-serif`; while (Math.max(...lines.map((line) => ctx.measureText(line).width)) > w - 2 * SIDE && size > 60);
  lines.forEach((line, i) => ctx.fillText(line, SIDE - 4, 148 + i * 138));
  ctx.font = '600 38px "Barlow Condensed", sans-serif';
  ctx.fillText(AUTHOR, SIDE, h - 40);
  ctx.font = '500 27px Barlow, sans-serif';
  ctx.fillStyle = '#3f4c5e';
  ctx.textAlign = 'right';
  ctx.fillText(ADDRESS, w - SIDE, h - 40);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('No picture'))), 'image/png'));
}

/** On a phone, its own sheet: from there the picture goes to the photos or to a chat. Anywhere else, or if the phone says no, a download. */
export async function hand(blob: Blob, name: string): Promise<void> {
  const files = [new File([blob], name, { type: blob.type })];
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files })) {
    try { return await navigator.share({ files }); }
    catch (reason) { if (reason instanceof DOMException && reason.name === 'AbortError') return; }
  }
  download(blob, name);
}

function download(blob: Blob, name: string): void {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
