import { LENGTH } from './lead.ts';

/** A pencil or a pen, drawn over the paper. */
export interface Tool {
  /** x and y in CSS pixels of its parent; square is the size of one square, angle comes from paper.angle(). */
  move(x: number, y: number, square: number, angle: number, down: boolean): void;
  hide(): void;
  destroy(): void;
}

/** Seen from above, lying on its side. One unit is one square of the paper; the tip is at 0, 0 and the wood goes along x. */
const PENCIL = `
<defs><filter id="pencil-soft" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation=".34"/></filter>
<linearGradient id="pencil-metal" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8d949c"/><stop offset=".22" stop-color="#eef2f5"/><stop offset=".45" stop-color="#b3bac2"/><stop offset=".8" stop-color="#7c848d"/><stop offset="1" stop-color="#5b626b"/></linearGradient>
<linearGradient id="pencil-lead" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#565c64"/><stop offset=".35" stop-color="#8b929b"/><stop offset="1" stop-color="#2c3036"/></linearGradient>
<linearGradient id="pencil-pink" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e58d93"/><stop offset=".3" stop-color="#f6b3b5"/><stop offset="1" stop-color="#b9626c"/></linearGradient></defs>
<path data-shadow d="M.2 .1 6 -.75H22.4V.95H6Z" fill="#1c2634" opacity=".42" filter="url(#pencil-soft)"/>
<path d="M0 0C.9-.2 2.4-.42 3.7-.52V.52C2.4 .42 .9 .2 0 0Z" fill="url(#pencil-lead)"/>
<path d="M3.5-.5 6.7-.98H7.1V.98H6.7L3.5 .5C3.75 .2 3.75-.2 3.5-.5Z" fill="#e7c79c"/><path d="M3.55 .1 6.7 .3H7.1V.98H6.7L3.5 .5Z" fill="#b98d5c" opacity=".55"/><path d="M4.3-.42 6.5-.66M4.7 .02 6.3 .05M4.2 .38 6.4 .66" stroke="#b58b5b" stroke-width=".05" opacity=".7" fill="none"/>
<path d="M6.35-.93C7-.9 6.9-.5 6.3-.38 7.05-.2 7.05 .2 6.3 .4 6.95 .5 7 .9 6.35 .93L6.7 1H19V-1H6.7Z" fill="#f2b51d"/>
<path d="M6.35-.93C7-.9 6.9-.5 6.3-.38H19V-1H6.7Z" fill="#ffd75a"/><path d="M6.3 .4C6.95 .5 7 .9 6.35 .93L6.7 1H19V.4Z" fill="#c9860c"/>
<path d="M7.4-.72H18.8" stroke="#fff3c4" stroke-width=".1" opacity=".85"/>
<path d="M19-1.04H21.1V1.04H19Z" fill="url(#pencil-metal)"/><path d="M19.35-1.04V1.04M19.65-1.04V1.04M20.5-1.04V1.04M20.8-1.04V1.04" stroke="#4d545c" stroke-width=".09" opacity=".55"/>
<path d="M21.1-.95H22.5C23.3-.95 23.5-.5 23.5 0S23.3 .95 22.5 .95H21.1Z" fill="url(#pencil-pink)"/>`;

/** A blue ballpoint. Same units, thinner than the pencil. */
const PEN = `
<defs><filter id="pen-soft" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation=".3"/></filter>
<linearGradient id="pen-metal" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#9aa3ad"/><stop offset=".3" stop-color="#f3f6f8"/><stop offset="1" stop-color="#68717b"/></linearGradient>
<linearGradient id="pen-body" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5877d6"/><stop offset=".28" stop-color="#2f50b4"/><stop offset="1" stop-color="#17296c"/></linearGradient></defs>
<path data-shadow d="M.2 .1 4.6 -.6H18V.75H4.6Z" fill="#1c2634" opacity=".36" filter="url(#pen-soft)"/>
<path d="M0 0 .5-.13 2.9-.42V.42L.5 .13Z" fill="url(#pen-metal)"/><path d="M2.8-.42 4.8-.7V.7L2.8 .42Z" fill="#c3cad3"/>
<path d="M4.7-.7H16.6C17.3-.7 17.6-.4 17.6 0S17.3 .7 16.6 .7H4.7Z" fill="url(#pen-body)"/><path d="M5-.36H16.4" stroke="#b9c8f6" stroke-width=".12" opacity=".8"/>
<path d="M12.4-.78H12.9V.78H12.4Z" fill="url(#pen-metal)"/>`;

export const createPencil = (parent: HTMLElement): Tool => createTool(parent, PENCIL, LENGTH / 2);
export const createPen = (parent: HTMLElement): Tool => createTool(parent, PEN, 0);

/** `back` is how far behind the point given to move() the tip is: a pencil rubs with the middle of its lead. */
function createTool(parent: HTMLElement, drawing: string, back: number): Tool {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-1 -3 26 7');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = drawing;
  Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', transformOrigin: '0 0', willChange: 'transform', opacity: '0', transition: 'opacity .2s', overflow: 'visible' });
  parent.append(svg);
  const shadow = svg.querySelector<SVGElement>('[data-shadow]');
  let size = 0;
  return {
    move(x, y, square, angle, down) {
      if (size !== square) { size = square; svg.style.width = `${26 * square}px`; svg.style.height = `${7 * square}px`; }
      // The hand holds the middle of the lead; up in the air, the shadow goes further away.
      const lift = down ? 0 : 0.5;
      const local = (u: number, v: number): string => `translate(${(-u * square).toFixed(1)}px,${(-v * square).toFixed(1)}px)`;
      svg.style.transform = `translate(${x.toFixed(1)}px,${(y - lift * square).toFixed(1)}px) rotate(${angle.toFixed(4)}rad) ${local(back + 1, 3)}`;
      // Light from the upper left: on the paper the shadow always falls to the lower right, whatever the angle.
      const far = 0.35 + lift, sx = far * Math.cos(0.7 - angle), sy = far * Math.sin(0.7 - angle) + 0.25;
      shadow?.setAttribute('transform', `translate(${sx.toFixed(2)} ${sy.toFixed(2)})`);
      svg.style.opacity = '1';
    },
    hide() { svg.style.opacity = '0'; },
    destroy() { svg.remove(); },
  };
}
