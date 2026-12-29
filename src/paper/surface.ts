import type { Paper } from '../contracts.ts';
import type { DrawMark, Mark } from './marks.ts';
import type { Place } from './geometry.ts';

export interface PaperOptions {
  readonly drawMark: DrawMark;
  /** Where the grid goes, in CSS pixels of the canvas. By default the sheet fills it. */
  readonly place?: (width: number, height: number) => Place;
  /** Colour of the table, only for picture(). */
  readonly desk?: string;
  /** Widths of a groove and of a pen stroke, in squares. */
  readonly groove?: number;
  readonly pen?: number;
  /** Goes on from what another paper was showing. */
  readonly memory?: Memory;
}

/** All that is needed to draw the same pad on another canvas. */
export interface Memory { readonly ink: readonly Mark[]; readonly grooves: readonly Mark[]; readonly topped: boolean; readonly graphite: Float32Array }

export interface LivePaper extends Paper {
  readonly kind: 'webgl2' | 'canvas';
  /** From a pointer event to sheet units. Values outside 0 to 1 are beyond the printed grid. */
  toSheet(clientX: number, clientY: number): [x: number, y: number];
  /** Moves the eye: the grid goes to this place until the next resize(). The drawing keeps its detail, so any frame is cheap. */
  look(at: Place): void;
  memory(): Memory;
  /** The corner of the printed grid and the size of one square, in CSS pixels of the canvas. */
  place(): Place;
  /** How the lead lies now, in radians, from the tip to the eraser. For the drawn pencil. */
  angle(): number;
  /** The sheet as it is now. By default whole, in the middle of PICTURE. */
  picture(frame?: Frame): Promise<Blob>;
  /** What it is doing, for measuring: frames drawn, usual wait for one in milliseconds, real pixels per CSS pixel. */
  readonly state: { readonly frames: number; readonly pace: number; readonly ratio: number; readonly stamps: number };
}

/** A picture of another size, or of a part of the sheet. In pixels. */
export interface Frame { readonly w: number; readonly h: number; readonly place: Place }

/** What there is to draw now. */
export interface View {
  readonly ink: readonly Mark[];
  readonly grooves: readonly Mark[];
  /** Every deposit since the sheet was clean. */
  readonly graphite: Float32Array;
  /** How many times it was cleaned. */
  readonly cleanings: number;
  readonly topped: boolean;
  /** The sheet on top is the old sheet below, torn off with its graphite. */
  readonly rubbed: boolean;
  /** 0 with the top sheet on the pad, up to 1 with the sheet gone. */
  readonly tear: number;
  readonly fade: number;
}

/** One way of drawing the pad. Everything else is shared. */
export interface Surface {
  readonly kind: LivePaper['kind'];
  /** The canvas has a new size in pixels; place is already in those pixels. */
  layout(place: Place): void;
  /** The same drawing at another place and size. */
  aim(place: Place): void;
  draw(view: View): void;
  /** The pad over the colour already on the canvas. */
  picture(view: View, onto: CanvasRenderingContext2D, place: Place): void;
  destroy(): void;
}
