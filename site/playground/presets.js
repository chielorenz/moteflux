// The preset menu: the motions and looks of the library, and the user's own.
import * as motions from '../../src/motions.ts';
import * as looks from '../../src/presets.ts';
import { $ } from '../shared/dom.js';
import { apply, fill, options, snapshot, upgrade } from './settings.js';
import { label } from './shapes.js';
import { STORAGE_KEY, load, store } from './storage.js';

const menu = $('#preset');
/** Ready-made settings by menu value: motions change motion only, looks change everything but navigation. */
const builtIns = new Map([
  ...Object.entries(motions).map(([name, value]) => [`motion:${name}`, value]),
  ...Object.entries(looks).map(([name, value]) => [`look:${name}`, value]),
]);

const OWN_KEY = `${STORAGE_KEY}:configs`;
/** The user's presets also keep the targets, but not the debug toggles. */
const own = new Map(Object.entries(load(OWN_KEY)).map(([name, values]) => [name, upgrade(values)]));
const saveOwn = () => store(OWN_KEY, Object.fromEntries(own));
/** Name of the user's preset on screen, until something is edited. */
let chosen = '';

function list() {
  const group = (title, names, prefix, text = label) => {
    const element = Object.assign(document.createElement('optgroup'), { label: title });
    element.append(...names.map(name => new Option(text(name), `${prefix}:${name}`)));
    return element;
  };
  const custom = new Option('Custom', '');
  custom.disabled = true;
  menu.replaceChildren(custom, group('Motions', Object.keys(motions), 'motion'), group('Looks', Object.keys(looks), 'look'));
  if (own.size) menu.append(group('Yours', [...own.keys()].sort(), 'mine', name => name));
  showPreset();
}

/** Selects the preset the settings match, if any. */
export function showPreset() {
  const current = options();
  // A look sets everything, so it is the closer match; a motion matches on motion alone.
  const match = [...builtIns].reverse().find(([, values]) => Object.entries(values).every(([key, value]) => current[key] === value));
  menu.value = chosen ? `mine:${chosen}` : match?.[0] ?? '';
  $('#delete-config').disabled = !chosen;
}

/** The settings were edited: they are no longer the user's preset. */
export function leavePreset() {
  chosen = '';
  showPreset();
}

/** `onChoose` runs after a preset filled the form, told whether the targets changed too. */
export function listenPresets(onChoose) {
  list();
  menu.addEventListener('change', event => {
    // The page saves and leaves the preset on any other change: here that would undo the choice.
    event.stopPropagation();
    const [kind, ...rest] = menu.value.split(':');
    const name = rest.join(':');
    const mine = kind === 'mine';
    chosen = mine ? name : '';
    if (mine) fill(own.get(name));
    else apply(builtIns.get(menu.value));
    onChoose(mine);
  });
  menu.addEventListener('input', event => event.stopPropagation());
  $('#save-config').addEventListener('click', () => {
    const name = prompt('Name this preset', chosen)?.trim();
    if (!name || (own.has(name) && name !== chosen && !confirm(`Replace “${name}”?`))) return;
    const { outlines, 'show-stats': stats, ...values } = snapshot();
    own.set(name, values);
    saveOwn();
    chosen = name;
    list();
  });
  $('#delete-config').addEventListener('click', () => {
    if (!confirm(`Delete “${chosen}”?`)) return;
    own.delete(chosen);
    saveOwn();
    chosen = '';
    list();
  });
}
