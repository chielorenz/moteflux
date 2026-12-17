import { defaults, type MorphOptions } from './dom/options';

/**
 * How particles move, and nothing else: each motion sets every option of motion, so switching
 * from one to another leaves nothing behind, and none of look or navigation.
 *
 * ```js
 * import { bouncy } from 'moteflux/motions';
 * moteflux({ ...bouncy, particle: ring });
 * ```
 *
 * Plain objects: a bundler drops the ones a page does not import. To name them in
 * `data-morph-preset`, register them: `import * as motions from 'moteflux/motions'`,
 * then `moteflux({ presets: motions })`.
 */
export type Motion = Pick<MorphOptions, 'duration' | 'easing' | 'stagger' | 'drift' | 'spring' | 'bounce' | 'idle'>;

/** The defaults (read from `defaults`): a quick ease out, a little stagger and sway. */
export const standard: Motion = {
  duration: defaults.duration, easing: defaults.easing, stagger: defaults.stagger, drift: defaults.drift,
  spring: defaults.spring, bounce: defaults.bounce, idle: defaults.idle,
};

/** Overshoots and settles, like a ball on a spring. */
export const bouncy: Motion = {
  duration: 650, easing: 'cubic-bezier(0.25, 1, 0.5, 1)', stagger: 0.6, drift: 0.095, spring: 145, bounce: 0.6, idle: 1.6,
};

/** Short and straight, every particle together, still at rest. */
export const rigid: Motion = {
  duration: 330, easing: 'cubic-bezier(0.25, 1, 0.5, 1)', stagger: 0.3, drift: 0.01, spring: 185, bounce: 0, idle: 0,
};

/** Slow, loose paths and a wide sway at rest. */
export const float: Motion = {
  duration: 1260, easing: 'cubic-bezier(0.25, 1, 0.5, 1)', stagger: 1, drift: 0.13, spring: 42, bounce: 0.2, idle: 2.8,
};

/** Straight in, with an elastic overshoot. */
export const jelly: Motion = {
  duration: 500, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', stagger: 0.2, drift: 0, spring: 160, bounce: 0.6, idle: 0.6,
};

/** Particles leave one by one on wide bows, and keep drifting at rest. */
export const wander: Motion = {
  duration: 1800, easing: 'ease-in-out', stagger: 1.6, drift: 0.15, spring: 28, bounce: 0.2, idle: 5,
};
