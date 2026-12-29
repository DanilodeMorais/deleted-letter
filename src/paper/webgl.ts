import { PAPER, type Place } from './geometry.ts';
import { ROWS, curl } from './curl.ts';
import { type GL, type Program, type Target, image, program, target } from './gl.ts';
import { STAMP } from './lead.ts';
import { type Drawn, type Mark, createDrawn } from './marks.ts';
import type { PaperOptions, Surface, View } from './surface.ts';
import * as code from './shaders.ts';

/** Graphite keeps its own size, so that a change of screen or of quality never touches what was rubbed. */
const GRAPHITE = 26;
/** Where the eye is, in squares. */
const EYE = [16, 15, 128] as const;

/** Everything about the sheets that depends on the size on screen. */
interface Sheets { readonly size: number; readonly pulp: Target; readonly top: Target; readonly low: Target; press(which: 'top' | 'low', marks: readonly Mark[]): void; free(): void }

/** back is called when a lost graphics card returns and everything has to be drawn again. */
export function createWebgl(canvas: HTMLCanvasElement, gl: GL, { drawMark, groove, pen }: Required<Pick<PaperOptions, 'drawMark' | 'groove' | 'pen'>>, back: () => void): Surface {
  let sent = 0, cleaned = 0, place: Place = { x: 0, y: 0, square: 1 };
  let parts: ReturnType<typeof build> | undefined;
  let sheets: Sheets | undefined;

  function build() {
    const cover = (fragment: string): Program => program(gl, code.COVER, fragment);
    const vao = gl.createVertexArray(), empty = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [[0, 4, 0], [1, 1, 16]].forEach(([at = 0, count = 0, offset = 0]) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, count, gl.FLOAT, false, STAMP * 4, offset); gl.vertexAttribDivisor(at, 1); });
    gl.bindVertexArray(empty);
    return {
      pulp: cover(code.PULP), press: cover(code.PRESS), pad: cover(code.PAD), blur: cover(code.BLUR), shade: cover(code.SHADE),
      stamps: program(gl, code.STAMPS, code.LEAD), sheet: program(gl, code.SHEET, code.FACE), vao, empty, buffer,
      graphite: target(gl, Math.round(PAPER.w * GRAPHITE), Math.round(PAPER.h * GRAPHITE), 1),
      air: undefined as [Target, Target] | undefined,
    };
  }

  const cover = (): void => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function createSheets(size: number): Sheets {
    const { pulp: make, press } = parts!;
    const w = Math.round(PAPER.w * size), h = Math.round(PAPER.h * size);
    const pulp = target(gl, w, h), top = target(gl, w, h), low = target(gl, w, h), raw = image(gl);
    pulp.bind();
    make.use({ size });
    cover();
    const drawn: Partial<Record<'top' | 'low', Drawn>> = {};
    const fresh = { top: true, low: true };
    return {
      size, pulp, top, low,
      press(which, marks) {
        const canvas = drawn[which] ??= createDrawn(size, w, h, drawMark, which === 'top' ? pen : groove, { clears: which === 'low' });
        const region = canvas.set(marks) ?? (fresh[which] ? { x: 0, y: 0, w: 1, h: 1 } : undefined);
        if (!region) return;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, raw);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, canvas.canvas);
        (which === 'top' ? top : low).bind();
        press.use({ size, texel: [1 / w, 1 / h] }, { drawn: raw, pulp: pulp.texture });
        if (!fresh[which]) { gl.enable(gl.SCISSOR_TEST); gl.scissor(region.x, region.y, region.w, region.h); }
        cover();
        gl.disable(gl.SCISSOR_TEST);
        fresh[which] = false;
      },
      free() { for (const each of [pulp, top, low]) each.free(); gl.deleteTexture(raw); },
    };
  }

  function resize(): void {
    if (!parts) return;
    if (sheets && Math.abs(sheets.size - place.square) < 1e-6) return;
    sheets?.free();
    sheets = createSheets(place.square);
    parts.air?.forEach((each) => each.free());
    parts.air = undefined;
  }

  function graphite({ graphite: log, cleanings }: View): void {
    if (!parts) return;
    if (cleaned !== cleanings) { cleaned = cleanings; sent = 0; parts.graphite.bind(); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    if (sent === log.length) return;
    parts.graphite.bind();
    gl.enable(gl.BLEND);
    // Each deposit takes its share of what is still white, so the sheet never gets fully black.
    gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE);
    parts.stamps.use({});
    gl.bindVertexArray(parts.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, parts.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, log.subarray(sent), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (log.length - sent) / STAMP);
    gl.bindVertexArray(parts.empty);
    gl.disable(gl.BLEND);
    sent = log.length;
  }

  /** Draws the pad on whatever is bound. down is -1 on screen, where y goes up. */
  function scene(to: { bind(): void; w: number; h: number }, sheets: Sheets, origin: Place, down: 1 | -1, { topped, rubbed, tear: t, fade }: View): void {
    if (!parts) return;
    const { w, h } = to, { square: size } = origin;
    const flat = [2 * size / w, 2 * size / h * down], shift = [2 * origin.x / w - 1, (2 * origin.y / h - 1) * down];
    const view = [...flat, ...shift];
    const flying = topped && t > 0;
    const bent = flying ? curl(t) : undefined;
    const box = [PAPER.x, PAPER.y, PAPER.w, PAPER.h];
    const images = (marks: Target): Record<string, WebGLTexture> => ({ pulp: sheets.pulp.texture, marks: marks.texture, lead: parts!.graphite.texture });
    const sheet = (top: 0 | 1, fall: number): void => {
      parts!.sheet.use({
        view, box, eye: EYE, size, top, fall, fade: top ? fade : 1, flying: top && bent ? 1 : 0, rubbed: Number(rubbed) === top ? 1 : 0,
        axis: top && bent ? [bent.nx, bent.ny, bent.start, bent.end] : [0, 0, 0, 0], fly: [bent?.turn ?? 0, 0],
        ...(bent ? { 'side[0]': bent.side } : {}),
      }, images(top ? sheets.top : sheets.low));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, ROWS * 2);
    };

    if (bent) {
      const small = Math.min(1, 420 / Math.max(w, h));
      const [near, far] = parts.air ??= [target(gl, Math.round(w * small), Math.round(h * small), 1), target(gl, Math.round(w * small), Math.round(h * small), 1)];
      near.bind();
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      sheet(1, 1);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
      for (const [from, into, way] of [[near, far, [1, 0]], [far, near, [0, 1]]] as const) {
        const reach = (0.1 + 0.22 * t) * size * small;
        into.bind();
        parts.blur.use({ way: [way[0] * reach / near.w, way[1] * reach / near.h] }, { image: from.texture });
        cover();
      }
    }

    to.bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    parts.pad.use({ view, size, pixels: [w, h] });
    cover();
    sheet(0, 0);
    if (bent && parts.air) { parts.shade.use({}, { image: parts.air[0].texture }); cover(); }
    if (topped) sheet(1, 0);
    gl.disable(gl.BLEND);
  }

  const screen = { get w() { return canvas.width; }, get h() { return canvas.height; }, bind() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } };

  function prepare(sheets: Sheets, view: View): void {
    sheets.press('low', view.grooves);
    if (view.topped) sheets.press('top', view.ink);
    graphite(view);
  }

  const lost = (event: Event): void => { event.preventDefault(); parts = undefined; sheets = undefined; };
  const found = (): void => { parts = build(); sent = 0; resize(); back(); };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', found);
  parts = build();

  return {
    kind: 'webgl2',
    layout(next) { place = next; resize(); },
    aim(next) { place = next; },
    draw(view) {
      if (!parts || !sheets || gl.isContextLost()) return;
      prepare(sheets, view);
      // Whole pixels, so that the grain and the printed lines stay sharp.
      const whole = (at: number, edge: number): number => Math.round(at + edge * place.square) - edge * place.square;
      scene(screen, sheets, { x: whole(place.x, PAPER.x), y: whole(place.y, PAPER.y), square: place.square }, -1, view);
    },
    picture(view, onto, at) {
      if (!parts || gl.isContextLost()) throw new Error('No picture now');
      const { width: w, height: h } = onto.canvas;
      const own = createSheets(at.square), into = target(gl, w, h);
      prepare(own, view);
      scene(into, own, at, 1, view);
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      own.free(); into.free();
      over(onto, pixels);
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', found);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** Colours that were multiplied by their alpha, over what is already there. */
function over(ctx: CanvasRenderingContext2D, pixels: Uint8Array): void {
  const { width, height } = ctx.canvas, under = ctx.getImageData(0, 0, width, height), { data } = under;
  for (let i = 0; i < data.length; i += 4) {
    const rest = 1 - (pixels[i + 3] ?? 0) / 255;
    for (let c = i; c < i + 3; c++) data[c] = (pixels[c] ?? 0) + (data[c] ?? 0) * rest;
  }
  ctx.putImageData(under, 0, 0);
}
