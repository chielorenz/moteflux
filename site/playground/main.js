// The playground: puts the settings, the targets and the transport around one morph group.
import { defaults, moteflux } from '../../src/index.ts';
import { $ } from '../shared/dom.js';
import { draggable, nudgeable } from '../shared/drag.js';
import { listenTheme } from '../shared/theme.js';
import './export.js';
import './help.js';
import { leavePreset, listenPresets, showPreset } from './presets.js';
import {
  apply, controls, forgetSettings, options, restoreSettings, saveSettings, sizing, trailMode, updateControls,
} from './settings.js';
import './stats.js';
import { GROUP, listenTargets, resetTargets, syncColors, syncTargets } from './targets.js';
import {
  allowLoop, follow, layOut, rewind, showSnapZones, showState, startLoop, stopLoop,
} from './transport.js';

const stage = $('.stage');
const disk = $('.obstacle-disk');
const form = $('#parameters');
const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');

let group = null;
let unsubscribeReady;

/** Everything on the page that shows the settings. */
function showSettings() {
  updateControls();
  showPreset();
  showSnapZones();
}

function configure() {
  $('.scroll-preview').classList.toggle('shows-others', $('#outlines').checked);
  disk.hidden = !$('#ball').checked;
  showSettings();
  group?.configure(options());
}

// The pointer's own push is off while something else is dragged, so only that acts.
const pausePointer = () => group?.configure({ pointer: 'off' });
const resumePointer = () => group?.configure({ pointer: options().pointer });

function updateAvailability() {
  allowLoop(group?.ready && motion.matches);
  const status = $('#status');
  status.hidden = morph.enabled;
  status.textContent = motion.matches ? 'WebGL is not available here, so there are no particles to show.'
    : 'Your system asks for reduced motion, so the particles are off.';
}

function use(next) {
  unsubscribeReady?.();
  group = next;
  follow(group);
  unsubscribeReady = group.on('ready', updateAvailability);
}

let runs = 0;
let pending;
const soon = action => {
  clearTimeout(pending);
  pending = setTimeout(action, 160);
};

/** Builds the group again from the targets on the cards. */
async function rebuild() {
  clearTimeout(pending);
  const run = ++runs;
  // A target that was not morphing yet (e.g. a word turned into an SVG) would show up bare.
  stage.classList.add('is-building');
  syncTargets();
  await morph.refresh();
  const next = await morph.group(GROUP);
  // Membership may not change (an edited word): build explicitly.
  await next.rebuild();
  if (run !== runs) return;
  use(next);
  configure();
  updateAvailability();
  showState();
  stage.classList.remove('is-building');
}

/** Another navigation may need another layout, which the library then measures. */
async function changeNavigation() {
  if (layOut()) {
    stopLoop();
    await morph.refresh();
  }
  configure();
  showState();
}

// ---- Start

restoreSettings();
syncColors();
syncTargets();
layOut();
configure();
// DOM edits are pushed with rebuild()/refresh().
const morph = moteflux({ observe: false, ...options() });

listenPresets(async targetsChanged => {
  syncColors();
  configure();
  saveSettings();
  if (targetsChanged) await rebuild();
  // A preset of yours may bring its navigation.
  await changeNavigation();
});
use(await morph.group(GROUP));
updateAvailability();
showState();
// Hidden until now, so the targets never flash before the particles take over.
stage.classList.remove('is-building');
// The loop starts on its own, unless animations are paused.
if (group.ready && motion.matches) startLoop();

// ---- Changes

for (const control of controls) {
  control.addEventListener(control.type === 'range' ? 'input' : 'change', () => {
    if (control.id === 'navigation') return void changeNavigation();
    // Both change how many particles there are, which rebuilds the group.
    if (control.id !== 'count' && control.id !== 'spacing') return configure();
    showSettings();
    soon(configure);
  });
}
$('#layout').addEventListener('change', changeNavigation);
for (const field of [sizing, trailMode, $('#outlines')]) field.addEventListener('change', configure);
$('#ball').addEventListener('change', () => {
  configure();
  morph.refresh();
});
// Runs after the fields' own listeners, so what is saved is what is on screen.
for (const type of ['input', 'change']) {
  document.addEventListener(type, () => {
    leavePreset();
    saveSettings();
  });
}

listenTargets({
  onEdit: () => rebuild().then(saveSettings),
  onTyping: () => soon(rebuild),
  onDrawStart() {
    stopLoop();
    // Pushed particles would hide the canvas.
    pausePointer();
  },
  onDrawEnd() {
    resumePointer();
    // A canvas is read when its group builds: build again to take the new strokes.
    void group?.rebuild();
  },
});
draggable(disk, stage, { onStart: pausePointer, onEnd: resumePointer });
nudgeable(disk, stage);

// The particles carry the colors they were drawn with, so a new theme rebuilds them.
listenTheme(() => {
  syncColors();
  saveSettings();
  void rebuild();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  void rebuild();
});
form.addEventListener('reset', () => {
  // The fields take their first values after this event.
  requestAnimationFrame(async () => {
    stopLoop();
    apply(defaults);
    resetTargets();
    forgetSettings();
    leavePreset();
    layOut();
    await rebuild();
    rewind();
  });
});
motion.addEventListener('change', () => {
  if (!motion.matches) stopLoop();
  updateAvailability();
});
