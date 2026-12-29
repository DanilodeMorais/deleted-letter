/** Emoji and alphabets the hand cannot draw: the device's own picture, reduced to one ink. */
const FINE = 64;
const known = new Map<string, HTMLCanvasElement | null>();

function stamp(text: string): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FINE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.font = `${FINE * 0.8}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, FINE / 2, FINE * 0.54);
  const image = ctx.getImageData(0, 0, FINE, FINE), { data } = image;
  let seen = 0;
  for (let i = 0; i < data.length; i += 4) {
    const light = (0.3 * (data[i] ?? 0) + 0.59 * (data[i + 1] ?? 0) + 0.11 * (data[i + 2] ?? 0)) / 255, alpha = (data[i + 3] ?? 0) / 255;
    if (alpha > 0.5) seen++;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = 255 * alpha * Math.min(1, Math.max(0, 1.35 - light * 1.45));
  }
  if (!seen) return null;
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** False when the device has no picture for it either. */
export function stamped(ctx: CanvasRenderingContext2D, text: string, size: number, squares: number): boolean {
  if (!known.has(text)) known.set(text, stamp(text));
  const mask = known.get(text);
  if (!mask) return false;
  const tinted = document.createElement('canvas');
  tinted.width = tinted.height = FINE;
  const paint = tinted.getContext('2d');
  if (!paint) return false;
  paint.drawImage(mask, 0, 0);
  paint.globalCompositeOperation = 'source-in';
  paint.fillStyle = ctx.strokeStyle;
  paint.fillRect(0, 0, FINE, FINE);
  const side = size * (squares > 1 ? 1.25 : 1.1);
  ctx.drawImage(tinted, (size * squares - side) / 2, (size - side) / 2, side, side);
  return true;
}
