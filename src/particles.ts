/**
 * Ready-made particles: SVG markup in a unit square. Each is drawn in one color, so it takes the
 * color of the element it forms; set `dotSize` large enough for the shape to read (6 px or more).
 *
 * ```js
 * import { ring } from 'moteflux/particles';
 * moteflux({ particle: ring, dotSize: 9 });
 * ```
 *
 * Plain strings: a bundler drops the ones a page does not import. To name them in
 * `data-morph-particle`, register them: `import * as particles from 'moteflux/particles'`,
 * then `moteflux({ particles })`.
 */

const shape = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-.5 -.5 1 1">${body}</svg>`;

/** The default: a disc drawn by the shader, sharp at any size. */
export const circle = 'circle';
/** A filled square. */
export const square = /* @__PURE__ */ shape('<rect x="-.42" y="-.42" width=".84" height=".84"/>');
/** A filled triangle, pointing up. */
export const triangle = /* @__PURE__ */ shape('<path d="M0-.46.5.4h-1z"/>');
/** A filled hexagon, pointing up. */
export const hexagon = /* @__PURE__ */ shape('<path d="M0-.5.433-.25v.5L0 .5-.433.25v-.5z"/>');
/** A circle outline. */
export const ring = /* @__PURE__ */ shape('<circle r=".36" fill="none" stroke="#000" stroke-width=".2"/>');
/** A diagonal cross, like an ×. */
export const cross = /* @__PURE__ */ shape('<path transform="rotate(45)" d="M-.12-.48h.24v.96h-.24zM-.48-.12h.96v.24h-.96z"/>');
