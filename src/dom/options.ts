import { clamp } from '../core/math';
import { grid, type PatternFunction } from '../core/patterns';
import { DEFAULT_EASING, type Easing } from './easing';
import type { ParticleSource } from './sprite';

const POINTER_MODES = ['off', 'move', 'hover'] as const;
const NAVIGATIONS = ['scrub', 'snap', 'manual'] as const;

/** When the pointer pushes the particles away: never, while it moves, or while it is over them. */
export type PointerMode = (typeof POINTER_MODES)[number];
/** What changes the state: the scroll (following it, or snapping near states) or only goTo/seek. */
export type Navigation = (typeof NAVIGATIONS)[number];

/** The options of a group. Every one has a default, in `defaults`. */
export interface MorphOptions {
  // Particles
  /** Particles per group, when `spacing` is 0: smaller targets of the group are then denser. */
  count: number;
  /**
   * CSS px between neighboring particles, the same for every target of the group, which
   * gets as many particles as its largest target needs (and replaces `count`). 0 turns it off.
   */
  spacing: number;
  /**
   * What each particle looks like: `'circle'`, SVG markup, an image URL or element, a canvas, a
   * drawing function, or the name of a particle registered with `moteflux({ particles })`.
   */
  particle: ParticleSource;
  /** Dot diameter in CSS pixels. */
  dotSize: number;
  /** Rotate each particle by its own random angle. */
  spin: boolean;
  /**
   * ms a moving particle's trace takes to fade behind it; 0 leaves none. With `Infinity` the whole
   * path since the last state stays, and fades once the next one is reached.
   */
  trail: number;
  /** With `trail: Infinity`, how much of the path stays behind the particle: 1 all of it, 0 none. */
  trailLength: number;
  /** How many of the particles leave a trail: 1 all of them, 0 none. */
  trailShare: number;
  /**
   * Layout of the points inside each target: a function placing them (see `moteflux/patterns`), or
   * the name of a pattern registered with `moteflux({ patterns })`. `data-morph-pattern` sets it per element.
   */
  pattern: PatternFunction | 'grid' | (string & {});

  // Motion
  /** goTo duration in ms, however many states it skips. */
  duration: number;
  /** Curve of each particle: a CSS timing function or `(t) => number`. */
  easing: Easing;
  /** Spread of departures and arrivals; 0 moves every particle together. 0…2. */
  stagger: number;
  /** Largest sideways bow of the paths, in stage units (the viewport is 2 wide). */
  drift: number;
  /** Stiffness of the spring that pulls particles along their path; 0 turns it (and the pointer) off. */
  spring: number;
  /** How much the spring overshoots, 0…0.9; 0 never does. */
  bounce: number;

  // Navigation
  /**
   * What changes the state: `'scrub'` follows the scroll, `'snap'` follows it and completes a
   * state when near, `'manual'` leaves it to `goTo()` and `seek()`.
   */
  navigation: Navigation;
  /** Distance from a state that snaps to it, with `navigation: 'snap'`. */
  snapRadius: number;
  /** Fraction of the viewport height where the next element completes its morph. */
  anchor: number;
  /** Fraction of the viewport height to scroll before a morph starts. */
  hold: number;
  /**
   * While morphing from a shape in view to one scrolled out of it (or out of the container), pull
   * the target inside, so it forms where it can be seen. A morph whose two shapes are alike (both
   * in view, both out of it) happens where they are.
   */
  keepInView: boolean;

  // At rest
  /** Show the real element once the particles have formed it. */
  solid: boolean;
  /** ms of the crossfade from particles to element. */
  fadeIn: number;
  /** ms of the crossfade from element back to particles; shorter, so morphs start promptly. */
  fadeOut: number;
  /** Largest idle sway in CSS pixels; 0 lets the loop sleep. */
  idle: number;

  // Pointer
  /**
   * When the mouse or a finger pushes the particles away: `'off'`, `'move'` (while it moves) or
   * `'hover'` (while it is over them).
   */
  pointer: PointerMode;
  /** How far from the pointer the particles feel it, in CSS pixels. */
  pointerRadius: number;
  /** How hard the pointer pushes them. */
  pointerForce: number;
}

/** Options a preset can set: every one but those of navigation, which belong to the page. */
export type Preset = Partial<Omit<MorphOptions, 'navigation' | 'snapRadius' | 'anchor' | 'hold' | 'keepInView'>>;

/** The value of every option when nothing sets it. */
export const defaults: MorphOptions = {
  count: 1024,
  spacing: 0,
  particle: 'circle',
  dotSize: 3.1,
  spin: false,
  trail: 0,
  trailLength: 1,
  trailShare: 1,
  pattern: grid,
  duration: 720,
  easing: DEFAULT_EASING,
  stagger: 0.6,
  drift: 0.065,
  spring: 100,
  bounce: 0.05,
  navigation: 'scrub',
  snapRadius: 0.12,
  anchor: 0.24,
  hold: 0.18,
  keepInView: true,
  solid: true,
  fadeIn: 520,
  fadeOut: 144,
  idle: 1.2,
  pointer: 'move',
  pointerRadius: 100,
  pointerForce: 82,
};

/** Options that only accept some strings. */
export const choices: Partial<Record<string, readonly string[]>> = { navigation: NAVIGATIONS, pointer: POINTER_MODES };

/** Values that attributes (and string options) can name: what an instance was given to `moteflux()`. */
export interface Registries {
  patterns: Readonly<Record<string, PatternFunction>>;
  particles: Readonly<Record<string, ParticleSource>>;
}

/** Always available by name: the default pattern. */
export const BASE_REGISTRIES: Registries = { patterns: { grid }, particles: {} };

const camel = (key: string) => `morph${key[0].toUpperCase()}${key.slice(1)}`;
const kebab = (key: string) => key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

/** Options a group takes from its members' attributes: all but `pattern`, which each element sets for itself. */
export const ATTRIBUTE_OPTIONS = Object.keys(defaults).filter(key => key !== 'pattern') as (keyof MorphOptions)[];

/** Reads `data-morph-*` options from an element. `data-morph-pattern` is its own, and not read here. */
export function readDataOptions(element: HTMLElement | SVGElement): Partial<MorphOptions> {
  const data = element.dataset;
  const options: Partial<MorphOptions> = {};
  const record = options as Record<string, unknown>;
  // The type of each default says how to parse its attribute; invalid values are ignored.
  for (const key of ATTRIBUTE_OPTIONS) {
    const fallback = defaults[key];
    const value = data[camel(key)];
    if (!value) continue;
    if (typeof fallback === 'number') {
      if (Number.isFinite(Number(value)) || (key === 'trail' && value === 'Infinity')) record[key] = Number(value);
    } else if (typeof fallback === 'boolean') {
      if (value === 'true' || value === 'false') record[key] = value === 'true';
    } else if (choices[key]?.includes(value) ?? true) {
      record[key] = value;
    }
  }
  return options;
}

/**
 * What a group's members say about the whole group: a preset by name, a container and single
 * options. Any member can hold an attribute, so reordering the page changes nothing. When two
 * members give different values, the first in the group wins and a warning names both.
 */
export function readGroupAttributes(name: string, elements: readonly (HTMLElement | SVGElement)[]) {
  const options: Partial<MorphOptions> = {};
  const record = options as Record<string, unknown>;
  const from: Record<string, number> = {};
  /** Attributes that are text as written: names and selectors. */
  const words: Record<string, string> = {};
  const disagree = (attribute: string, first: number, other: number) => {
    const value = (index: number) => elements[index].getAttribute(attribute);
    warnOnce(`Group "${name}" has ${attribute}="${value(first)}" on its element ${first + 1} and "${value(other)}" on its element ${other + 1}: using "${value(first)}". Set it on one element.`);
  };
  for (const [index, element] of elements.entries()) {
    for (const key of ['preset', 'container']) {
      const value = element.dataset[camel(key)];
      if (!value) continue;
      if (!(key in words)) {
        words[key] = value;
        from[key] = index;
      } else if (value !== words[key]) {
        disagree(`data-morph-${key}`, from[key], index);
      }
    }
    for (const [key, value] of Object.entries(readDataOptions(element))) {
      if (!(key in record)) {
        record[key] = value;
        from[key] = index;
      } else if (!Object.is(record[key], value)) {
        disagree(`data-morph-${kebab(key)}`, from[key], index);
      }
    }
  }
  return { preset: words.preset as string | undefined, options };
}

/** Allowed range of numeric options; the others only need to be finite and not negative. */
const ranges: Partial<Record<keyof MorphOptions, readonly [number, number]>> = {
  trailLength: [0, 1], trailShare: [0, 1], bounce: [0, 0.9], stagger: [0, 2], snapRadius: [0, 0.5], anchor: [0, 1], hold: [0, 1],
};

const warned = new Set<string>();
export function warnOnce(message: string) {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[moteflux] ${message}`);
}

/**
 * Replaces invalid values (wrong type, not finite, negative, unknown choice) with the default
 * and clamps ranged ones, warning once per problem. `count` must be a positive integer.
 */
export function sanitizeOptions(options: MorphOptions, registries: Registries = BASE_REGISTRIES): MorphOptions {
  const result = { ...options };
  const record = result as unknown as Record<string, unknown>;
  resolveNames(result, registries);
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = record[key];
    const range = ranges[key as keyof MorphOptions];
    if (typeof fallback === 'number') {
      const valid = typeof value === 'number' && (Number.isFinite(value) || (key === 'trail' && value === Infinity)) && value >= 0
        && (key !== 'count' || (Number.isInteger(value) && value >= 1)) && (key !== 'dotSize' || value > 0);
      if (!valid) {
        warnOnce(`Invalid ${key} ${String(value)}: using ${fallback}.`);
        record[key] = fallback;
      } else if (range) {
        record[key] = clamp(value, range[0], range[1]);
      }
    } else if (typeof fallback === 'boolean') {
      if (typeof value !== 'boolean') record[key] = fallback;
    } else if (key === 'pattern') {
      // Names were resolved above: what is left must be a function.
      if (typeof value !== 'function') record[key] = fallback;
    } else if (key === 'easing' || key === 'particle') {
      // Strings are checked where they are used (easing) or loaded (particles).
      const valid = typeof value === 'string' || typeof value === 'function' || (key === 'particle' && typeof value === 'object' && value !== null);
      if (!valid) record[key] = fallback;
    } else if (typeof value !== 'string' || !(choices[key]?.includes(value) ?? true)) {
      warnOnce(`Invalid ${key} ${String(value)}: using ${String(fallback)}.`);
      record[key] = fallback;
    }
  }
  return result;
}

/** A word, not markup, a URL or a path: in `particle`, it can only mean a registered name. */
const bareName = (value: string) => value !== 'circle' && /^[a-z][\w-]*$/i.test(value);

const hint = (kind: 'patterns' | 'particles') =>
  `Register it with moteflux({ ${kind} }), e.g. import * as ${kind} from 'moteflux/${kind}'.`;

/** The value registered under `name`, ignoring what objects inherit (`constructor`, `toString`…). */
export const registered = <T>(registry: Readonly<Record<string, T>>, name: string): T | undefined =>
  Object.hasOwn(registry, name) ? registry[name] : undefined;

/** Replaces pattern and particle names with the values registered under them. */
function resolveNames(options: MorphOptions, registries: Registries) {
  if (typeof options.pattern === 'string') {
    const name = options.pattern;
    const found = registered(registries.patterns, name) ?? registered(BASE_REGISTRIES.patterns, name);
    if (!found) warnOnce(`No pattern named "${name}": using grid. ${hint('patterns')}`);
    options.pattern = found ?? grid;
  }
  if (typeof options.particle === 'string' && Object.hasOwn(registries.particles, options.particle)) {
    options.particle = registries.particles[options.particle];
  } else if (typeof options.particle === 'string' && bareName(options.particle)) {
    warnOnce(`No particle named "${options.particle}": using circle. ${hint('particles')}`);
    options.particle = 'circle';
  }
}

/** The function registered under a pattern name, warning once when there is none. */
export function patternNamed(name: string, registries: Registries): PatternFunction | undefined {
  const found = registered(registries.patterns, name) ?? registered(BASE_REGISTRIES.patterns, name);
  if (!found) warnOnce(`No pattern named "${name}": using the group's pattern. ${hint('patterns')}`);
  return found;
}
