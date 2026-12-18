/**
 * The `data-morph-*` attributes, as types: for editors to suggest them, with their values, on the
 * elements of your markup. `moteflux/attributes/react` and `moteflux/attributes/vue` add them to
 * the elements of those frameworks; for others, extend their element attributes with
 * `MorphAttributes`. Plain HTML, and Svelte, whose tools leave `data-*` attributes unchecked,
 * get them from `moteflux/attributes/html-data.json`.
 */
import type { MorphOptions } from './dom/options';

/** What an attribute can hold for an option: text, or what a framework turns into the same text. */
type Value<Key extends keyof MorphOptions> =
  MorphOptions[Key] extends number ? number | `${number}` | 'Infinity'
  : MorphOptions[Key] extends boolean ? boolean | 'true' | 'false'
  // Functions and objects cannot be written in an attribute: only their names.
  : Extract<MorphOptions[Key], string>;

/**
 * Any of the options but `pattern`, for the whole group, on any one of its elements: `dotSize`
 * becomes `data-morph-dot-size`. Set each one once; `configure()` wins over them.
 */
export interface MorphOptionAttributes {
  // Particles
  /** Particles per group, when `spacing` is 0: smaller targets of the group are then denser. */
  'data-morph-count'?: Value<'count'>;
  /**
   * CSS px between neighboring particles, the same for every target of the group, which
   * gets as many particles as its largest target needs (and replaces `count`). 0 turns it off.
   */
  'data-morph-spacing'?: Value<'spacing'>;
  /**
   * What each particle looks like: `'circle'`, SVG markup, an image URL, or the name of a particle
   * registered with `moteflux({ particles })`.
   */
  'data-morph-particle'?: Value<'particle'>;
  /** Dot diameter in CSS pixels. */
  'data-morph-dot-size'?: Value<'dotSize'>;
  /** Rotate each particle by its own random angle. */
  'data-morph-spin'?: Value<'spin'>;
  /**
   * ms a moving particle's trace takes to fade behind it; 0 leaves none. With `Infinity` the whole
   * path since the last state stays, and fades once the next one is reached.
   */
  'data-morph-trail'?: Value<'trail'>;
  /** With `trail: Infinity`, how much of the path stays behind the particle: 1 all of it, 0 none. */
  'data-morph-trail-length'?: Value<'trailLength'>;
  /** How many of the particles leave a trail: 1 all of them, 0 none. */
  'data-morph-trail-share'?: Value<'trailShare'>;

  // Motion
  /** goTo duration in ms, however many states it skips. */
  'data-morph-duration'?: Value<'duration'>;
  /** Curve of each particle: a CSS timing function. */
  'data-morph-easing'?: Value<'easing'>;
  /** Spread of departures and arrivals; 0 moves every particle together. 0…2. */
  'data-morph-stagger'?: Value<'stagger'>;
  /** Largest sideways bow of the paths, in stage units (the viewport is 2 wide). */
  'data-morph-drift'?: Value<'drift'>;
  /** Stiffness of the spring that pulls particles along their path; 0 turns it (and the pointer) off. */
  'data-morph-spring'?: Value<'spring'>;
  /** How much the spring overshoots, 0…0.9; 0 never does. */
  'data-morph-bounce'?: Value<'bounce'>;

  // Navigation
  /**
   * What changes the state: `'scrub'` follows the scroll, `'snap'` follows it and completes a
   * state when near, `'manual'` leaves it to `goTo()` and `seek()`.
   */
  'data-morph-navigation'?: Value<'navigation'>;
  /** Distance from a state that snaps to it, with `navigation: 'snap'`. */
  'data-morph-snap-radius'?: Value<'snapRadius'>;
  /** Fraction of the viewport height where the next element completes its morph. */
  'data-morph-anchor'?: Value<'anchor'>;
  /** Fraction of the viewport height to scroll before a morph starts. */
  'data-morph-hold'?: Value<'hold'>;
  /**
   * While morphing from a shape in view to one scrolled out of it (or out of the container), pull
   * the target inside, so it forms where it can be seen. A morph whose two shapes are alike (both
   * in view, both out of it) happens where they are.
   */
  'data-morph-keep-in-view'?: Value<'keepInView'>;

  // At rest
  /** Show the real element once the particles have formed it. */
  'data-morph-solid'?: Value<'solid'>;
  /** ms of the crossfade from particles to element. */
  'data-morph-fade-in'?: Value<'fadeIn'>;
  /** ms of the crossfade from element back to particles; shorter, so morphs start promptly. */
  'data-morph-fade-out'?: Value<'fadeOut'>;
  /** Largest idle sway in CSS pixels; 0 lets the loop sleep. */
  'data-morph-idle'?: Value<'idle'>;

  // Pointer
  /**
   * When the mouse or a finger pushes the particles away: `'off'`, `'move'` (while it moves) or
   * `'hover'` (while it is over them).
   */
  'data-morph-pointer'?: Value<'pointer'>;
  /** How far from the pointer the particles feel it, in CSS pixels. */
  'data-morph-pointer-radius'?: Value<'pointerRadius'>;
  /** How hard the pointer pushes them. */
  'data-morph-pointer-force'?: Value<'pointerForce'>;
}

/** Every attribute moteflux reads. */
export interface MorphAttributes extends MorphOptionAttributes {
  /** Puts the element in a group: elements with the same name morph into each other. */
  'data-morph-group'?: string;
  /** Its place in the group, instead of the order of the page. */
  'data-morph-order'?: number | `${number}`;
  /**
   * The pattern of this element only, by name: `'grid'`, or one registered with
   * `moteflux({ patterns })`. For the whole group, use the `pattern` option.
   */
  'data-morph-pattern'?: 'grid' | (string & {});
  /**
   * Presets for the group, by names registered with `moteflux({ presets })`: a look, a motion, or
   * both, e.g. `"bubbles float"`. Later names win, and single options win over them all.
   */
  'data-morph-preset'?: string;
  /**
   * A CSS selector of an ancestor to clip the group's particles to. If it scrolls, the group
   * follows its scroll instead of the page's.
   */
  'data-morph-container'?: string;
  /** Makes the element solid for the particles while it is there: remove the attribute to stop. */
  'data-morph-obstacle'?: '' | true;
}
