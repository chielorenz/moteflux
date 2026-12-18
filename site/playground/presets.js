// The preset menus: the looks of the library and the user's own up top, the motions in their section.
import * as presets from '../../src/presets.ts';
import { $ } from '../shared/dom.js';
import { apply, fill, options, snapshot, upgrade } from './settings.js';
import { label } from './shapes.js';
import { STORAGE_KEY, load, store } from './storage.js';

const menu = $('#preset');
const motionMenu = $('#motion-preset');
/** A preset is a motion or a look: a motion sets no particle. */
const isMotion = values => !('particle' in values);
const named = kind => new Map(Object.entries(presets).filter(([, values]) => isMotion(values) === (kind === 'motion')));
const looks = named('look');
const motions = named('motion');

const OWN_KEY = `${STORAGE_KEY}:configs`;
/** The user's presets also keep the targets, but not the debug toggles. */
const own = new Map(Object.entries(load(OWN_KEY)).map(([name, values]) => [name, upgrade(values)]));
const saveOwn = () => store(OWN_KEY, Object.fromEntries(own));
/** Name of the user's preset on screen, until something is edited. */
let chosen = '';

const custom = () => Object.assign(new Option('Custom', ''), { disabled: true });

function list() {
  const group = (title, names, prefix, text = label) => {
    const element = Object.assign(document.createElement('optgroup'), { label: title });
    element.append(...names.map(name => new Option(text(name), `${prefix}:${name}`)));
    return element;
  };
  menu.replaceChildren(custom(), group('Looks', [...looks.keys()], 'look'));
  if (own.size) menu.append(group('Yours', [...own.keys()].sort(), 'mine', name => name));
  motionMenu.replaceChildren(custom(), ...[...motions.keys()].map(name => new Option(label(name), name)));
  showPreset();
}

/** The first preset whose every value the settings have. */
const matching = (list, current) => [...list].find(([, values]) => Object.entries(values).every(([key, value]) => current[key] === value))?.[0];

/** Selects the look and the motion the settings match, if any. */
export function showPreset() {
  const current = options();
  const look = matching(looks, current);
  menu.value = chosen ? `mine:${chosen}` : look ? `look:${look}` : '';
  motionMenu.value = matching(motions, current) ?? '';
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
    else apply(looks.get(name));
    showPreset();
    onChoose(mine);
  });
  motionMenu.addEventListener('change', event => {
    event.stopPropagation();
    chosen = '';
    apply(motions.get(motionMenu.value));
    showPreset();
    onChoose(false);
  });
  for (const element of [menu, motionMenu]) element.addEventListener('input', event => event.stopPropagation());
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
