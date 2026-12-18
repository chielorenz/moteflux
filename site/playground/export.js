// Taking the result away: the settings alone, or a whole project around them.
import { defaults } from '../../src/index.ts';
import * as particleShapes from '../../src/particles.ts';
import * as patterns from '../../src/patterns.ts';
import * as presets from '../../src/presets.ts';
import * as custom from '../shared/custom.js';
import customSource from '../shared/custom.js?raw';
import { $, $$ } from '../shared/dom.js';
import { configFile } from './frameworks.js';
import { canRun, openInStackBlitz, projectFiles } from './project.js';
import { changedOptions, stageLayout } from './settings.js';
import { STORAGE_KEY, load, store } from './storage.js';
import { zip } from './zip.js';

// ---- The scene: what frameworks.js writes

const CUSTOM_TYPES = { stripes: 'PatternFunction', crescent: 'DrawParticle', ballDrop: 'EasingFunction' };
const nameIn = (module, value) => Object.keys(module).find(name => module[name] === value);
/** A function of shared/custom.js as written there: a build would rename what is inside it. */
const sourceOf = name => customSource.match(new RegExp(`(?<=export )const ${name} = [\\s\\S]*?\\n};`))[0];

const READY_MADE = Object.entries(presets).map(([name, values]) => ({ name, from: 'moteflux/presets', values }));
// A preset is a motion or a look: a motion sets no particle.
const MOTIONS = READY_MADE.filter(({ values }) => !('particle' in values));
const LOOKS = READY_MADE.filter(preset => !MOTIONS.includes(preset));
/** What the settings can start from: nothing, a look, a motion, or a look with another motion. */
const STARTS = [[], ...LOOKS.map(look => [look]), ...MOTIONS.map(motion => [motion]), ...LOOKS.flatMap(look => MOTIONS.map(motion => [look, motion]))];

/** The ready-made values that leave the least to write, and the options that differ from them. */
function shortest() {
  const ways = STARTS.map(presets => ({ presets, changed: changedOptions(Object.assign({}, defaults, ...presets.map(({ values }) => values))) }));
  const lines = ({ presets, changed }) => presets.length + changed.length;
  // Of two as short, the first: the one with fewer names to know.
  return ways.reduce((best, way) => (lines(way) < lines(best) ? way : best));
}

function describe() {
  const imports = [];
  const functions = [];
  const write = (key, value) => {
    const own = nameIn(custom, value);
    if (own) {
      functions.push({ name: own, type: CUSTOM_TYPES[own], source: sourceOf(own) });
      return own;
    }
    // Ready-made particles and patterns are imported by name from their modules.
    const name = nameIn({ particle: particleShapes, pattern: patterns }[key] ?? {}, value);
    if (name) {
      imports.push({ name, from: `moteflux/${key}s` });
      return name;
    }
    if (typeof value === 'string') return `'${value.replace(/'/g, "\\'")}'`;
    return String(typeof value === 'number' ? Number(value.toFixed(4)) : value);
  };
  const { presets, changed } = shortest();
  imports.push(...presets.map(({ name, from }) => ({ name, from })));
  // Each option under the section of the panel it is in, as the panel orders them.
  const section = key => document.getElementById(key)?.closest('fieldset')?.querySelector('legend')?.textContent;
  const options = [
    ...presets.map(({ name }) => ({ text: `...${name}` })),
    ...changed.map(([key, value]) => ({ text: `${key}: ${write(key, value)}`, section: section(key) })),
  ];
  return { scrolls: stageLayout() !== 'still', options, imports, functions };
}

// ---- Copying

const status = $('#copy-status');
const timers = new Map();

/** Copies, and says so on the button for a moment. */
async function copy(button, text) {
  const label = button.dataset.label ??= button.textContent;
  let message = 'Copied';
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    message = 'Copy failed';
  }
  button.textContent = status.textContent = message;
  clearTimeout(timers.get(button));
  timers.set(button, setTimeout(() => { button.textContent = label; }, 1800));
}

$('#copy-config').addEventListener('click', event => copy(event.currentTarget, configFile(describe()).text));

// ---- The dialog

const TAB_KEY = `${STORAGE_KEY}:export`;
const dialog = $('#export');
const tabs = $$('[data-export]');
const list = $('#export-files');
const note = $('#export-note');
const projectButtons = [$('#download'), $('#open-project')];
const fileName = $('#export-name');
const code = $('#export-code');
const copyFile = $('#copy-file');
let tab = load(TAB_KEY).name;
if (!tabs.some(({ dataset }) => dataset.export === tab)) tab = 'config';
/** What the open tab holds, by path. */
let files = {};
let colors;
let runs = 0;


/** Colors the file on show. Until the colors have loaded, or if they cannot, it stays plain. */
async function color(path, content) {
  try {
    colors ??= await import('./colors.js');
  } catch (error) {
    console.warn('Could not load the code colors:', error);
    return;
  }
  if (files[path] === content && fileName.textContent === path) code.replaceChildren(...colors.colored(path, content));
}

function showFile(path) {
  const content = files[path];
  for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.path === path));
  fileName.textContent = path;
  code.textContent = content;
  color(path, content);
  code.parentElement.scrollTo(0, 0);
}

/** The files in their folders. The library's own build is one line: it is there to run, not to read. */
function listFiles(main) {
  const folders = Map.groupBy(Object.keys(files), path => path.split('/').slice(0, -1).join('/'));
  // What is written for you comes first, then the editor's settings.
  const order = ['src', '', '.vscode'];
  const shown = order.filter(folder => folders.has(folder)).map(folder => {
    const paths = folders.get(folder).sort((a, b) => (b === main) - (a === main));
    const group = document.createElement('div');
    if (folder) group.append(Object.assign(document.createElement('p'), { textContent: `${folder}/` }));
    group.append(...paths.map(path => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: path.split('/').pop() });
      button.dataset.path = path;
      button.addEventListener('click', () => showFile(path));
      return button;
    }));
    return group;
  });
  if (folders.has('moteflux')) {
    const library = document.createElement('div');
    library.append(Object.assign(document.createElement('p'), { textContent: 'moteflux/', title: 'The library itself' }));
    shown.push(library);
  }
  list.replaceChildren(...shown);
}

async function showTab(name) {
  const run = ++runs;
  tab = name;
  store(TAB_KEY, { name });
  for (const button of tabs) button.setAttribute('aria-pressed', String(button.dataset.export === name));
  const alone = name === 'config';
  let main;
  let next;
  if (alone) {
    const { path, text } = configFile(describe());
    [main, next] = [path, { [path]: text }];
  } else {
    [main, next] = await projectFiles(name, describe());
  }
  if (run !== runs) return;
  files = next;
  list.hidden = alone;
  for (const button of projectButtons) button.hidden = alone || !canRun;
  note.textContent = alone ? 'Only the settings you changed. Pass it to moteflux(config) in your own project.'
    : 'A small page with your settings, ready to run.';
  dialog.classList.toggle('is-config', alone);
  listFiles(main);
  showFile(main);
}

$('#open-export').addEventListener('click', async () => {
  await showTab(tab);
  dialog.showModal();
});
$('#close-export').addEventListener('click', () => dialog.close());
// The dialog's own box covers all but its backdrop.
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
for (const button of tabs) button.addEventListener('click', () => showTab(button.dataset.export));
copyFile.addEventListener('click', () => copy(copyFile, files[fileName.textContent]));

$('#download').addEventListener('click', async () => {
  const folder = `moteflux-${tab}`;
  const archive = await zip(Object.fromEntries(Object.entries(files).map(([path, content]) => [`${folder}/${path}`, content])));
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(archive), download: `${folder}.zip` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
});
$('#open-project').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    openInStackBlitz(tab, ...await projectFiles(tab, describe()));
  } finally {
    button.disabled = false;
  }
});
