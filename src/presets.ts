import { defaults, type Preset } from './dom/options';
import { cross, ring } from './particles';
import { halton, hex, jitter } from './patterns';

export type { Preset } from './dom/options';

/**
 * Ready-made pieces of config, to spread into your own. Each is a motion (how the particles travel)
 * or a look (what they are, and how they behave at rest), and sets every option of its kind, so
 * one replaces another of its kind whole. Take one of each, or either alone:
 *
 * ```js
 * import { bubbles, wander } from 'moteflux/presets';
 * moteflux({ ...bubbles, ...wander, navigation: 'snap' });
 * ```
 *
 * Plain objects: a bundler drops the ones a page does not import. To name them in
 * `data-morph-preset`, register them: `import * as presets from 'moteflux/presets'`,
 * then `moteflux({ presets })`.
 */

// ---- Motions: duration, easing, stagger, drift, spring, bounce and idle.

/** A motion: the defaults, a quick ease out with a little stagger and sway. */
export const standard: Preset = {
  duration: defaults.duration, easing: defaults.easing, stagger: defaults.stagger, drift: defaults.drift,
  spring: defaults.spring, bounce: defaults.bounce, idle: defaults.idle,
};

/** A motion that overshoots and settles, like a ball on a spring. */
export const bouncy: Preset = {
  duration: 650, easing: 'cubic-bezier(0.25, 1, 0.5, 1)', stagger: 0.6, drift: 0.095, spring: 145, bounce: 0.6, idle: 1.6,
};

/** A motion short and straight, every particle together, still at rest. */
export const rigid: Preset = {
  duration: 330, easing: 'cubic-bezier(0.25, 1, 0.5, 1)', stagger: 0.3, drift: 0.01, spring: 185, bounce: 0, idle: 0,
};

/** A motion of slow, loose paths and a wide sway at rest. */
export const float: Preset = {
  duration: 1260, easing: 'cubic-bezier(0.25, 1, 0.5, 1)', stagger: 1, drift: 0.13, spring: 42, bounce: 0.2, idle: 2.8,
};

/** A motion straight in, with an elastic overshoot. */
export const jelly: Preset = {
  duration: 500, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', stagger: 0.2, drift: 0, spring: 160, bounce: 0.6, idle: 0.6,
};

/** A motion where particles leave one by one on wide bows, and keep drifting at rest. */
export const wander: Preset = {
  duration: 1800, easing: 'ease-in-out', stagger: 1.6, drift: 0.15, spring: 28, bounce: 0.2, idle: 5,
};

/** A motion in straight lines at a constant speed, every particle together, with no spring. */
export const linear: Preset = {
  duration: 700, easing: 'linear', stagger: 0, drift: 0, spring: 0, bounce: 0, idle: 0,
};

/** A motion slow and scattered, on wide bows, with a bounce. */
export const scatter: Preset = {
  duration: 1500, easing: 'ease-in-out', stagger: 2, drift: 0.18, spring: 45, bounce: 0.5, idle: 5,
};

// ---- Looks: the particles, their trail, the element at rest and the pointer.

/** Every option of look at its default (read from `defaults`): a look changes only some. */
const look: Preset = {
  count: defaults.count, spacing: defaults.spacing, particle: defaults.particle, dotSize: defaults.dotSize,
  spin: defaults.spin, trail: defaults.trail, trailLength: defaults.trailLength, trailShare: defaults.trailShare,
  pattern: defaults.pattern, solid: defaults.solid, fadeIn: defaults.fadeIn, fadeOut: defaults.fadeOut,
  pointer: defaults.pointer, pointerRadius: defaults.pointerRadius, pointerForce: defaults.pointerForce,
};

// A call marked pure, unlike a spread, lets every bundler drop the looks a page does not import.
const compose = (part: Preset): Preset => Object.assign({}, look, part);

/** A look of rings on a hex lattice, as bubbles. Made for `float`. */
export const bubbles = /* @__PURE__ */ compose({
  particle: ring, count: 224, dotSize: 9, pattern: hex, solid: false, pointer: 'hover',
});

/** A look of crosses on a grid, as on a drawing board. Made for `linear`. */
export const blueprint = /* @__PURE__ */ compose({
  particle: cross, count: 256, dotSize: 8, solid: false, pointer: 'off',
});

/** A look of a few soft dots, loosely placed. Made for `wander`. */
export const fireflies = /* @__PURE__ */ compose({
  count: 320, dotSize: 3.5, pattern: jitter, solid: false, pointer: 'hover',
});

/** A look of a dense cloud of fine dots, scattered. Made for `scatter`. */
export const swarm = /* @__PURE__ */ compose({
  count: 2000, dotSize: 2.2, pattern: halton, solid: false,
});
