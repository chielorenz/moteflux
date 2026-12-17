import { defaults, type Preset } from './dom/options';
import { float, rigid, wander } from './motions';
import { cross, ring } from './particles';
import { halton, hex, jitter } from './patterns';

export type { Preset } from './dom/options';

/**
 * Looks: a motion, a particle and a pattern put together. Each sets every option of look and
 * motion, so switching from one to another leaves nothing behind, and none of navigation.
 *
 * ```js
 * import { fireflies } from 'moteflux/presets';
 * moteflux({ ...fireflies, navigation: 'snap' });
 * ```
 *
 * They are compositions you can write yourself, e.g. `{ ...float, particle: ring, pattern: hex }`.
 * To name them in `data-morph-preset`, register them: `import * as presets from 'moteflux/presets'`,
 * then `moteflux({ presets })`.
 */

/** Every option of look at its default (read from `defaults`); motions bring the rest. */
const look = {
  count: defaults.count, spacing: defaults.spacing, particle: defaults.particle, dotSize: defaults.dotSize,
  spin: defaults.spin, trail: defaults.trail, trailLength: defaults.trailLength, trailShare: defaults.trailShare, pattern: defaults.pattern, solid: defaults.solid, fadeIn: defaults.fadeIn,
  fadeOut: defaults.fadeOut, pointer: defaults.pointer, pointerRadius: defaults.pointerRadius,
  pointerForce: defaults.pointerForce,
} satisfies Preset;

// A call marked pure, unlike a spread, lets every bundler drop the presets a page does not import.
const compose = (...parts: Preset[]): Preset => Object.assign({}, look, ...parts);

/** Rings on a hex lattice, floating like bubbles. */
export const bubbles = /* @__PURE__ */ compose(float, {
  particle: ring, count: 224, dotSize: 9, pattern: hex, solid: false, pointer: 'hover',
});

/** Crosses on a grid, moving in straight lines at a constant speed, with no spring. */
export const blueprint = /* @__PURE__ */ compose(rigid, {
  particle: cross, count: 256, dotSize: 8, duration: 700, easing: 'linear', stagger: 0, drift: 0, spring: 0,
  solid: false, pointer: 'off',
});

/** A few soft dots, loosely placed, that never quite settle. */
export const fireflies = /* @__PURE__ */ compose(wander, {
  count: 320, dotSize: 3.5, pattern: jitter, solid: false, pointer: 'hover',
});

/** A dense cloud of fine dots, scattered, with a bounce. */
export const swarm = /* @__PURE__ */ compose(wander, {
  count: 2000, dotSize: 2.2, pattern: halton, duration: 1500, stagger: 2, drift: 0.18, spring: 45, bounce: 0.5, solid: false,
});
