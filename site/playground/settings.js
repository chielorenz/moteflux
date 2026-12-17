// The settings form: its fields as library options and back, remembered across reloads.
import { defaults } from '../../src/index.ts';
import * as particleShapes from '../../src/particles.ts';
import * as patterns from '../../src/patterns.ts';
import { ballDrop, crescent, stripes } from '../shared/custom.js';
import { $, $$ } from '../shared/dom.js';
import { label } from './shapes.js';
import { STORAGE_KEY, forget, load, store } from './storage.js';
import { cards } from './targets.js';

/** Bump when the default targets change. */
const TARGETS = 5;

/** Every control's id is an option name. */
export const controls = $$('[data-option]');
const control = id => controls.find(field => field.id === id);
/** Menus that choose between options rather than set one. */
export const sizing = $('#sizing');
export const trailMode = $('#trailMode');
const layoutMenu = $('#layout');
/** How the stage shows the shapes: `still`, or scrolling with them `pinned` or down a `page`. */
export const stageLayout = () => (control('navigation').value === 'manual' ? 'still' : layoutMenu.value);

// What the menus offer by name: the library's own modules, then a function written here.
const particles = new Map([...Object.entries(particleShapes), ['crescent', crescent]]);
const layouts = new Map([...Object.entries(patterns), ['stripes', stripes]]);
const easings = new Map([['ballDrop', ballDrop]]);
const PATTERN_LABELS = { spiral: 'Spiral (sunflower)', halton: 'Scatter (Halton)', jitter: 'Jittered grid' };
for (const [id, known, custom] of [['particle', particles, 'crescent'], ['pattern', layouts, 'stripes']]) {
  control(id).append(...[...known.keys()].map(name =>
    new Option(name === custom ? `Custom: ${name}` : (id === 'pattern' && PATTERN_LABELS[name]) || label(name), name)));
}

const nameIn = (known, value) => [...known].find(([, entry]) => entry === value)?.[0];

/** The form as library options. */
export function options() {
  const result = {};
  for (const field of controls) {
    result[field.id] = field.type === 'checkbox' ? field.checked : field.type === 'range' ? field.valueAsNumber : field.value;
  }
  result.easing = easings.get(result.easing) ?? result.easing;
  result.particle = particles.get(result.particle) ?? 'circle';
  result.pattern = layouts.get(result.pattern) ?? patterns.grid;
  // These sliders only count when their menu says so.
  if (sizing.value !== 'spacing') result.spacing = 0;
  if (trailMode.value !== 'fade') result.trail = trailMode.value === 'path' ? Infinity : 0;
  return result;
}

/** A particle the menu does not have yet (from a link) joins it. */
function particleName(particle) {
  const known = nameIn(particles, particle) ?? (particles.has(particle) ? particle : undefined);
  if (known) return known;
  const name = `custom ${particles.size}`;
  particles.set(name, particle);
  control('particle').append(new Option('From the link', name));
  return name;
}

/** Shows library options in the form. */
export function apply(settings) {
  for (const [key, value] of Object.entries(settings)) {
    const field = control(key);
    if (!field) continue;
    if (key === 'spacing' || key === 'trail') {
      if (key === 'spacing') sizing.value = value > 0 ? 'spacing' : 'count';
      else trailMode.value = value === Infinity ? 'path' : value > 0 ? 'fade' : 'off';
      // Turned off, the slider keeps its last value, ready for when it is chosen again.
      if (value > 0 && value !== Infinity) field.value = value;
    } else if (key === 'pattern') {
      // Links carry the name.
      const name = typeof value === 'function' ? nameIn(layouts, value) : value;
      if (layouts.has(name)) field.value = name;
    } else if (key === 'particle') field.value = particleName(value);
    else if (key === 'easing') field.value = nameIn(easings, value) ?? value;
    else if (field.type === 'checkbox') field.checked = value;
    else field.value = value;
  }
}

/** Shows only the controls that currently have an effect, and the value of each slider. */
export function updateControls() {
  const { navigation, spring, trail, pointer, solid } = options();
  const visible = {
    timed: navigation !== 'scrub',
    snap: navigation === 'snap',
    scroll: navigation !== 'manual',
    // The library goes by these only where the scroll moves the shapes.
    page: stageLayout() === 'page',
    spring: spring > 0,
    trail: trail > 0,
    trailFade: trailMode.value === 'fade',
    trailPath: trailMode.value === 'path',
    pointer: pointer !== 'off',
    solid,
    counted: sizing.value === 'count',
    spaced: sizing.value === 'spacing',
    spin: !['circle', 'ring'].includes(control('particle').value),
  };
  for (const element of $$('[data-when]')) element.hidden = !visible[element.dataset.when];
  for (const field of controls) {
    if (field.type !== 'range') continue;
    const { min, max, valueAsNumber: value, dataset } = field;
    field.style.setProperty('--done', `${(value - min) / (max - min) * 100}%`);
    field.nextElementSibling.value = value === 0 && dataset.zero ? dataset.zero : field.value + (dataset.unit ?? '');
  }
}

/** Options at work that differ from `base`: those of a hidden control do nothing. */
export function changedOptions(base = defaults) {
  return Object.entries(options()).filter(([key, value]) => {
    // The menu turns these two off, or beyond their slider.
    const atWork = key === 'spacing' || key === 'trail' || !control(key).closest('[hidden]');
    return atWork && (typeof value === 'number' && Number.isFinite(value) ? Math.abs(value - base[key]) > 1e-9 : value !== base[key]);
  });
}

// ---- What is remembered: every field of the page by name.

const fields = new Map([...controls, sizing, trailMode, layoutMenu, $('#outlines'), $('#show-stats'), $('#ball')].map(field => [field.id, field]));
for (const [index, card] of cards.entries()) {
  fields.set(`shape${index}`, card.type).set(`word${index}`, card.word).set(`color${index}`, card.color);
}

export function snapshot() {
  return Object.fromEntries([...fields].map(([key, field]) => [key, field.type === 'checkbox' ? field.checked : field.value]));
}

export function fill(values) {
  for (const [key, value] of Object.entries(values)) {
    const field = fields.get(key);
    if (!field) continue;
    if (field.type === 'checkbox') field.checked = value === true;
    else if (!field.options || [...field.options].some(option => option.value === value)) field.value = value;
  }
}

/** Settings saved by an older playground, in today's fields. */
export function upgrade({ fade, ...values }) {
  // One crossfade was split in two.
  if (fade !== undefined) values = { fadeIn: fade, fadeOut: String(fade * .6), ...values };
  // The trail had no menu: its slider turned it off.
  if (values.trail !== undefined && !values.trailMode) values.trailMode = Number(values.trail) > 0 ? 'fade' : 'off';
  // The snap radius was a percentage.
  if (Number(values.snapRadius) >= 1) values.snapRadius = String(values.snapRadius / 100);
  if (values.easing === 'function') values.easing = 'ballDrop';
  return values;
}

export const saveSettings = () => store(STORAGE_KEY, { ...snapshot(), targets: TARGETS });
export const forgetSettings = () => forget(STORAGE_KEY);

function savedSettings() {
  const values = upgrade(load(STORAGE_KEY));
  if (values.targets === TARGETS) return values;
  // Saved with older default targets: keep the settings, take the new targets.
  return Object.fromEntries(Object.entries(values).filter(([key]) => !/^(shape|word|color)\d$/.test(key)));
}

/** Options from `?config=…`, keeping only known keys of the right type. */
function linkedOptions() {
  try {
    const value = JSON.parse(new URLSearchParams(location.search).get('config') ?? '{}');
    // A pattern travels by name.
    const fits = (key, option) => typeof option === typeof defaults[key] || (key === 'pattern' && typeof option === 'string');
    return Object.fromEntries(Object.entries(value).filter(([key, option]) => key in defaults && fits(key, option)));
  } catch {
    return {};
  }
}

/** The defaults, then what was saved; a link brings its own look over both. */
export function restoreSettings() {
  apply(defaults);
  fill(savedSettings());
  const linked = linkedOptions();
  if (Object.keys(linked).length) apply({ ...defaults, ...linked });
}
