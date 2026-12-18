import { clamp } from '../src/core/math.ts';
import { scrollProgress } from '../src/core/timeline.ts';
import { moteflux, defaults } from '../src/index.ts';
import * as particleShapes from '../src/particles.ts';
import * as patterns from '../src/patterns.ts';
import { bouncy, float, jelly, rigid, standard, wander } from '../src/presets.ts';
import { crescent, stripes } from './shared/custom.js';
import { $, $$ } from './shared/dom.js';
import { draggable, nudgeable, placeInside, positionInside } from './shared/drag.js';
import { highlight } from './shared/highlight.js';
import { listenTheme, syncThemeArt } from './shared/theme.js';

function markCurrent(elements, index) {
  elements.forEach((element, position) => {
    element.classList.toggle('is-current', position === index);
  });
}

function copyButton(button, value, ready) {
  const states = [...button.querySelector('.copy-states').children];
  const status = $('#copy-status');
  let timer;
  let reset;
  let resetAt;
  let remaining;
  let latest = 0;

  function show(index, message) {
    markCurrent(states, index);
    button.setAttribute('aria-label', states[index].dataset.label);
    button.toggleAttribute('data-copy-failed', index === 2);
    status.textContent = message;
  }

  function syncResetTimer() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      remaining = Math.max(0, resetAt - performance.now());
    }
    if (!reset) return;
    resetAt = performance.now() + remaining;
    timer = setTimeout(() => {
      timer = undefined;
      reset();
      reset = undefined;
    }, remaining);
  }

  button.addEventListener('click', async () => {
    const request = ++latest;
    clearTimeout(timer);
    timer = reset = undefined;
    let copied = false;
    try {
      await navigator.clipboard.writeText(value());
      copied = true;
    } catch {}
    const group = await ready;
    if (request !== latest) return;

    if (copied) {
      show(1, 'Installation command copied');
      if (group.index === 1) group.seek(0);
      void group.goTo(1);
    } else {
      show(2, 'Copy failed');
      group.seek(0);
    }
    reset = () => {
      show(0, '');
      group.seek(0);
    };
    remaining = copied && morph.enabled ? 3200 : 1700;
    syncResetTimer();
  });

  return syncResetTimer;
}

const preview = $('.code-preview pre code');
preview.replaceChildren(...highlight(preview.textContent));
const installCopy = $('#copy-install');

// Before the library reads the images.
syncThemeArt();

const landingLook = { ...defaults, count: 2500, dotSize: 2.8, duration: 1040, idle: 0, pointerRadius: 48 };
// Every ready-made pattern can be named in data-morph-pattern on this page (the Grain section does).
const morph = moteflux({ ...landingLook, navigation: 'manual', root: $('main'), patterns });
// The header mark is its own instance, drawn on a canvas inside the sticky header so its
// particles show above the header background. It has a single state: the pointer breaks it
// into particles and they gather again when the pointer leaves.
const header = $('.site-header');
const brand = moteflux({
  navigation: 'manual', root: header, container: header,
  count: 420, dotSize: 1.7, pointer: 'hover', pointerRadius: 26, pointerForce: 70, idle: 0,
});
const syncCopyResetTimer = copyButton(installCopy, () => $('#install-command').textContent, morph.group('install-copy'));
const showHeaderLine = () => header.classList.toggle('is-scrolled', scrollY > 0);
showHeaderLine();
window.addEventListener('scroll', showHeaderLine, { passive: true });
listenTheme(() => {
  void morph.refresh();
  void brand.refresh();
});

const [travel, titleTarget, titleMedium] = await Promise.all(
  ['travel', 'title-target', 'title-medium'].map(name => morph.group(name)),
);

const titleGroups = [titleTarget, titleMedium];
// Each headline morph puts together a random motion and particle, as anyone can with
// the motions of moteflux/presets and moteflux/particles. Count and timing stay those in the markup (a new count
// would rebuild the group, and the timer paces the morphs), the sampling pattern stays fixed, and
// the real word returns at rest so the headline stays crisp.
const titleMotions = [standard, bouncy, rigid, float, jelly, wander];
const titleParticles = Object.values(particleShapes);
let lastTitleParticle = -1;
const titleOwn = new Map(titleGroups.map(group => {
  const { morphCount, morphDuration } = group.elements[0].dataset;
  return [group, { count: Number(morphCount), duration: Number(morphDuration) }];
}));
let lastTitleMotion = -1;

const pick = (list, last) => {
  let index;
  do index = Math.floor(Math.random() * list.length); while (list.length > 1 && index === last);
  return index;
};

function randomTitleLook(group) {
  lastTitleMotion = pick(titleMotions, lastTitleMotion);
  lastTitleParticle = pick(titleParticles, lastTitleParticle);
  const particle = titleParticles[lastTitleParticle];
  const shaped = particle !== particleShapes.circle;
  return {
    ...titleMotions[lastTitleMotion],
    ...titleOwn.get(group),
    particle,
    spin: shaped && Math.random() < .5,
    // Shapes need a few pixels to read.
    dotSize: shaped ? 5.5 + Math.random() * 3.5 : defaults.dotSize,
    pointerRadius: landingLook.pointerRadius,
    solid: true,
  };
}

let nextTitleGroup = 0;
let titleVisible = false;
let titleTimer;

function scheduleTitleMorph() {
  clearTimeout(titleTimer);
  if (!morph.enabled || !titleVisible || document.hidden) return;

  titleTimer = setTimeout(() => {
    const group = titleGroups[nextTitleGroup];
    const next = (group.index + 1) % group.elements.length;
    markCurrent(group.elements, next);
    void group.configure(randomTitleLook(group)).then(() => group.goTo(next));
    nextTitleGroup = (nextTitleGroup + 1) % titleGroups.length;
    scheduleTitleMorph();
  }, 1650);
}

const titleObserver = new IntersectionObserver(([entry]) => {
  titleVisible = entry.intersectionRatio >= .25;
  scheduleTitleMorph();
}, { threshold: .25 });
titleObserver.observe($('#hero-title'));
document.addEventListener('visibilitychange', scheduleTitleMorph);

const heroElements = $$('#hero-stage [data-morph-group]');
const firstMark = travel.elements.indexOf($('#scroll-mark'));

let atFirstMark = false;
let heroHoldUntil = 0;
let departure = 0;

const heroButtons = $$('.hero-controls button');
const heroCredit = $('#hero-credit');
let heroIndex = 0;

function showHeroState(index) {
  heroIndex = index;
  markCurrent(heroElements, index);
  heroCredit.hidden = !heroElements[index].matches('img');
  heroButtons.forEach((button, position) => {
    const current = position === index;
    button.setAttribute('aria-pressed', String(current));
    heroElements[position].setAttribute('aria-hidden', String(!current));
  });
}

for (const button of heroButtons) {
  button.addEventListener('click', () => {
    const index = Number(button.dataset.state);
    heroHoldUntil = scrollY + 80;
    atFirstMark = false;
    showHeroState(index);
    void travel.goTo(index);
  });
}
showHeroState(0);
$('.hero-controls').hidden = false;

const story = $('.story');
const stage = $('.story-stage');
const rail = $('.scroll-rail');
const railMarker = $('.rail-marker');
const railProgress = $('#rail-progress');
const deckRail = $('.deck-rail');
const deckProgress = $('#deck-progress');
const slides = $$('.story-slide');
const chapters = $$('.scroll-chapter');
const firstStoryState = travel.elements.indexOf(slides[0].querySelector('.story-art'));
let segments = [];
let railLine = { start: 0, end: 1 };
let deckStart = 0;
let slideLength = 1;

const commandStage = $('#command-stage');
const commandStates = [...commandStage.querySelectorAll('[data-morph-group]')];
const firstCommandState = travel.elements.indexOf(commandStates[0]);
const commandNames = $$('.command-names > h3');
const commandName = index => commandNames[index].textContent;
const commandPrev = $('#command-prev');
const commandNext = $('#command-next');
let commandIndex = 0;
let commandDeparture = 0;
let commandArrival = 0;
let commandEntryOffset = 0;
let inCommand = false;

function showCommandState() {
  markCurrent(commandStates, commandIndex);
  markCurrent(commandNames, commandIndex);
  commandStates.forEach((element, index) => {
    element.setAttribute('aria-hidden', String(index !== commandIndex));
  });
  const count = commandNames.length;
  commandPrev.setAttribute('aria-label', `Show ${commandName((commandIndex - 1 + count) % count)}`);
  commandNext.setAttribute('aria-label', `Show ${commandName((commandIndex + 1) % count)}`);
  $('#command-count').textContent = commandIndex + 1;
}

function showCommand(index) {
  if (index === commandIndex) return;
  commandEntryOffset = Math.min(commandEntryOffset, scrollY - commandArrival);
  inCommand = true;
  commandIndex = index;
  showCommandState();
  void travel.goTo(firstCommandState + commandIndex);
}

const stepCommand = step => showCommand((commandIndex + step + commandStates.length) % commandStates.length);

$('#command-total').textContent = commandStates.length;

showCommandState();
commandPrev.addEventListener('click', () => stepCommand(-1));
commandNext.addEventListener('click', () => stepCommand(1));
$('.command-nav').hidden = false;

// The same particles travel from the hero through the chapters, deck, and manual demo.
function measureRoute() {
  const view = document.documentElement.clientHeight;
  const center = element => {
    const rect = element.getBoundingClientRect();
    return rect.top + scrollY + rect.height / 2;
  };
  const firstChapter = chapters[0].getBoundingClientRect();
  const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const examplesTop = $('#examples').getBoundingClientRect().top + scrollY - header;
  const pin = story.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(stage).top) || 0);
  const pinnedDistance = Math.max(0, story.offsetHeight - stage.offsetHeight);
  const [firstArrival, secondArrival] = chapters.map(chapter => center(chapter) - view / 2);

  departure = Math.max(24, Math.min(examplesTop, firstChapter.top + scrollY - view * .7));
  segments = [
    // In step with the rail: the particles leave the first chapter at 1.00 and form the second at 2.00.
    { start: firstArrival, end: secondArrival },
    // Whole a little before the deck pins, so its first slide arrives as the real image.
    { start: secondArrival + .17 * view, end: pin - .2 * view },
  ];
  railLine = { start: center(chapters[0]), end: center(chapters[1]) };
  const marker = railMarker.offsetHeight;
  rail.style.top = `${railLine.start - marker / 2 - rail.parentElement.getBoundingClientRect().top - scrollY}px`;
  rail.style.height = `${railLine.end - railLine.start + marker}px`;
  // The pinned scroll is split evenly between the slides (see slideAt).
  deckStart = pin;
  slideLength = Math.max(1, pinnedDistance / slides.length);
  commandDeparture = pin + pinnedDistance;
  commandArrival = Math.max(commandDeparture + 1, center(commandStage) - view * .60);
  followScroll();
}

/** The slide of a scroll position inside the pinned deck. */
const slideAt = position => clamp(Math.floor((position - deckStart) / slideLength), 0, slides.length - 1);

/** The number on a marker: 1 at the start of the line. */
const readout = crossed => (1 + crossed).toFixed(2);

/** The two rails: from the first chapter to the second, and one stretch per slide under the deck. */
function showRails() {
  // The marker is stuck at the middle of the viewport.
  const middle = scrollY + document.documentElement.clientHeight / 2;
  railProgress.value = readout(scrollProgress([railLine], middle));

  const crossed = clamp((scrollY - deckStart) / (slideLength * slides.length), 0, 1);
  deckRail.style.setProperty('--deck-progress', crossed.toFixed(4));
  // Here the number is the slide, and the text follows the scroll at once.
  const slide = slideAt(scrollY);
  deckProgress.value = slide + 1;
  markCurrent(slides, slide);
  slides[1].classList.toggle('is-shown', slide === 1);
}

/**
 * The default easing brakes hard near the end: tied to the scroll, the shape would be nearly whole
 * halfway and then sit still, so scrolling back would seem to start late. This evens it out.
 */
function evenScrub(progress) {
  const from = Math.floor(progress);
  return from + 1 - Math.sqrt(1 - (progress - from));
}

/** The scroll, not a timed morph, moved the particles last. */
let scrubbed = false;

function followScroll(rebuilt = false) {
  if (!morph.enabled || !segments.length) return;
  showRails();
  const arrival = Math.max(segments.at(-1).end, commandArrival + commandEntryOffset);
  const commandIsInView = scrollY >= arrival - .5;
  const commandState = firstCommandState + commandIndex;
  if (commandIsInView) {
    atFirstMark = false;
    if (rebuilt) travel.seek(commandState);
    else if (!inCommand) void travel.goTo(commandState);
    inCommand = true;
    return;
  }
  inCommand = false;
  if (scrollY < Math.max(departure, heroHoldUntil)) {
    atFirstMark = false;
    if (rebuilt || travel.index !== heroIndex) void travel.goTo(heroIndex);
    return;
  }

  const progress = scrollProgress(segments, scrollY);
  if (progress === 0) {
    if (!atFirstMark || rebuilt) void travel.goTo(firstMark);
    atFirstMark = true;
    return;
  }
  atFirstMark = false;
  // The deck: the first slide holds its plate and the last one the next, whole wherever the scroll
  // stops; in the one between, the scroll carries the particles from one to the other.
  if (scrollY >= deckStart && scrollY <= commandDeparture) {
    const along = (scrollY - deckStart) / slideLength;
    if (along > 1 && along < 2) {
      scrubbed = true;
      travel.seek(firstStoryState + evenScrub(along - 1));
      return;
    }
    const state = firstStoryState + (along >= 2 ? 1 : 0);
    // Next to it already, the scroll just lets go: a timed morph would bow the paths again, a visible bounce.
    if (rebuilt || (scrubbed && Math.abs(travel.progress - state) < 1)) travel.seek(state);
    else {
      scrubbed = false;
      void travel.goTo(state);
    }
    return;
  }
  const handoff = clamp((scrollY - commandDeparture) / Math.max(1, arrival - commandDeparture), 0, 1);
  // Only the first carousel state neighbors the deck's last slide. From any other, scrubbing
  // would pass through the carousel states in between, so the handoff morphs straight instead.
  if (handoff > 0 && commandIndex !== 0) {
    void travel.goTo(handoff > .75 ? commandState : firstCommandState - 1);
    return;
  }
  scrubbed = true;
  travel.seek(handoff > 0 ? firstCommandState - 1 + handoff : firstMark + evenScrub(progress));
}

travel.on('ready', () => followScroll(true));

let stopped = false;

// ---- The deck's first slide: the real element arrives, a line goes down and turns it into particles.
// Never both at once: the element is cut above the line, the particles' canvas below it. From then on
// the plate stays in particles, until the page scrolls back above the deck.
const scanArt = slides[0].querySelector('.story-art');
const scanLine = $('.scan-line');
const SCAN = { wait: 350, duration: 820, from: .06, to: .94 };
let scanned = false;
let scanFrame = 0;
let heading = travel.index;
let appliedLook = '';

/** Everywhere the real element takes over at rest, except on the first plate once scanned. */
function syncLook() {
  const onPlate = heading === firstStoryState;
  const solid = !onPlate || (!scanned && !scanFrame);
  // The pointer would break the element into particles before the line does.
  const pointer = onPlate && !scanned ? 'off' : landingLook.pointer;
  // The journey between the two plates shows its paths, until the second one has formed.
  const trail = scanned && scrollY <= commandDeparture ? Infinity : 0;
  const look = `${solid} ${pointer} ${trail}`;
  if (look === appliedLook) return;
  appliedLook = look;
  // Wider curves for the journey; at rest on a plate the change does not show.
  void travel.configure({ solid, pointer, trail, trailLength: .7, trailShare: .07, drift: trail ? .14 : landingLook.drift });
}

function cutAt(share) {
  const plate = scanArt.getBoundingClientRect();
  const line = plate.top + plate.height * share;
  scanArt.style.clipPath = `inset(${share * 100}% 0 0)`;
  for (const canvas of $$('body > .morph-canvas')) {
    canvas.style.clipPath = `inset(0 0 ${Math.max(0, canvas.getBoundingClientRect().bottom - line)}px)`;
  }
  scanLine.style.top = `${share * 100}%`;
}

function stopScan() {
  if (!scanFrame) return;
  cancelAnimationFrame(scanFrame);
  scanFrame = 0;
  scanLine.hidden = true;
  // Hidden at once, before the cut goes: fading out as usual, the whole element would flash back.
  scanArt.style.transition = 'none';
  scanArt.classList.remove('is-scanning');
  void getComputedStyle(scanArt).opacity;
  scanArt.style.clipPath = '';
  scanArt.style.transition = '';
  for (const canvas of $$('body > .morph-canvas')) canvas.style.clipPath = '';
}

function startScan() {
  const start = performance.now() + SCAN.wait;
  scanArt.classList.add('is-scanning');
  const frame = now => {
    const time = (now - start) / SCAN.duration;
    if (time >= 1) {
      stopScan();
      scanned = true;
      syncLook();
      syncDiagrams();
      return;
    }
    scanLine.hidden = time < 0;
    cutAt(SCAN.from + (SCAN.to - SCAN.from) * Math.max(0, time));
    scanFrame = requestAnimationFrame(frame);
  };
  cutAt(SCAN.from);
  scanFrame = requestAnimationFrame(frame);
}

function syncScan() {
  if (!morph.enabled || scrollY < deckStart - 2) {
    stopScan();
    scanned = false;
  } else if (scrollY > deckStart + slideLength) {
    stopScan();
    scanned = true;
  } else if (!scanned && !scanFrame && scanArt.hasAttribute('data-morph-shown')) {
    startScan();
  }
  syncLook();
}

travel.on('change', index => {
  heading = index;
  syncLook();
});

// ---- Motions: one tile per motion, turning a triangle into a square and a circle, all at the same
// moment. The look is the same everywhere, without the idle sway, so
// only the travel differs. The last tile is a motion of the page's own: a plain object, like any of them.
const motionLook = {
  spacing: 6, dotSize: defaults.dotSize, particle: particleShapes.circle, pattern: patterns.grid, solid: false, idle: 0,
};
// Every particle together, in five jumps along a straight path: nothing like the others. A very stiff
// spring keeps the jumps sharp (spring: 0 would too, but turns the pointer off), and a stronger
// pointer still pushes particles held that tightly.
const ownMotion = {
  duration: 900, easing: 'steps(5)', stagger: 0, drift: 0, spring: 3000, bounce: 0, idle: 0, pointerForce: 800,
};
const presetTiles = Object.entries({ standard, rigid, bouncy, wander, yours: ownMotion }).map(([name, motion]) =>
  morph.group(`motion-${name}`).then(group => group.configure({ ...motion, ...motionLook }).then(() => group)));
let presetTimer;
let presetsVisible = false;

function schedulePresetCycle() {
  clearTimeout(presetTimer);
  if (!morph.enabled || !presetsVisible || document.hidden) return;
  presetTimer = setTimeout(async () => {
    const groups = await Promise.all(presetTiles);
    for (const group of groups) {
      const next = (group.index + 1) % group.elements.length;
      markCurrent(group.elements, next);
      void group.goTo(next);
    }
    schedulePresetCycle();
  }, 2400);
}
new IntersectionObserver(([entry]) => {
  presetsVisible = entry.isIntersecting;
  schedulePresetCycle();
}, { threshold: .35 }).observe($('.motion-row'));
document.addEventListener('visibilitychange', schedulePresetCycle);

// ---- Timers of the page that only run while particles draw.
function syncTimers() {
  syncCopyResetTimer();
  scheduleTitleMorph();
  schedulePresetCycle();
}

function turnParticlesOn() {
  if (!stopped) return;
  stopped = false;
  morph.enable();
  brand.enable();
  updateMotionControls();
}

function toggleEnabled() {
  if (morph.enabled) {
    // The header mark goes too: while it runs, <html> keeps data-morph-on and the page would
    // keep its animated layout.
    stopped = true;
    morph.disable();
    brand.disable();
    updateMotionControls();
  } else {
    turnParticlesOn();
  }
}

// ---- Fallback: what this browser offers, and a switch that shows the page without particles.
const fallbackToggle = $('#fallback-toggle');
const hasWebGL = (() => {
  try { return !!document.createElement('canvas').getContext('webgl'); } catch { return false; }
})();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const forcedColors = matchMedia('(forced-colors: active)');

function check(id, on, text) {
  const cell = $(`#${id}`);
  cell.dataset.state = on ? 'on' : 'off';
  cell.textContent = text;
}

function syncFallback() {
  check('check-webgl', hasWebGL, hasWebGL ? 'available' : 'missing → plain HTML');
  check('check-motion', !reducedMotion.matches, reducedMotion.matches ? 'reduce → plain HTML' : 'no-preference');
  check('check-forced', !forcedColors.matches, forcedColors.matches ? 'active → plain HTML' : 'none');
  check('check-enabled', morph.enabled, morph.enabled ? 'drawing' : stopped ? 'turned off' : 'off');
  fallbackToggle.hidden = !(morph.enabled || stopped);
  fallbackToggle.textContent = morph.enabled ? 'Turn the particles off' : 'Turn them back on';
  const offLabel = morph.enabled ? 'Turn the particles off' : 'Turn the particles back on';
  offButton.hidden = fallbackToggle.hidden;
  offButton.setAttribute('aria-pressed', String(!morph.enabled));
  offButton.setAttribute('aria-label', offLabel);
  offButton.title = offLabel;
}

/** Runs `action` keeping `anchor` where it is on screen: the pinned deck changes height with the particles. */
function keepInPlace(anchor, action) {
  if (!anchor) return action();
  const before = anchor.getBoundingClientRect().top;
  const restore = () => window.scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: 'instant' });
  // Turning the particles back on sets data-morph-on a little later: restore again when it does.
  const watcher = new MutationObserver(restore);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['data-morph-on'] });
  setTimeout(() => watcher.disconnect(), 1500);
  action();
  restore();
}
fallbackToggle.addEventListener('click', () => keepInPlace(fallbackToggle, toggleEnabled));

// The same switch in the header, anchored on whatever sits in the middle of the screen.
const offButton = $('#motion-off');
offButton.addEventListener('click', () => {
  const middle = document.elementsFromPoint(innerWidth / 2, innerHeight / 2)
    .find(element => element.closest('main') && !element.closest('.story'));
  keepInPlace(middle ?? $('.story'), toggleEnabled);
});
reducedMotion.addEventListener('change', syncFallback);
forcedColors.addEventListener('change', syncFallback);

// ---- Deck diagrams, over the plates of the first and the last slide.
const diagramSlides = [slides[0], slides[2]].map(slide => ({ slide, art: slide.querySelector('.story-art') }));

// A diagram draws itself in once its plate has formed (it rests there, or the real element is
// shown); without particles they all show.
function syncDiagrams() {
  syncScan();
  for (const { slide, art } of diagramSlides) {
    const index = travel.elements.indexOf(art);
    // Only while the group sits exactly on this plate: the first step away hides it.
    const here = Math.abs(travel.progress - index) < .005;
    const formed = here && (index === firstStoryState ? scanned : art.hasAttribute('data-morph-shown'));
    slide.classList.toggle('is-shown', !morph.enabled || formed);
  }
  // The middle slide has no plate to wait for: showRails follows the scroll.
  if (!morph.enabled) slides[1].classList.add('is-shown');
}
travel.on('progress', syncDiagrams);
travel.on('settled', syncDiagrams);
new MutationObserver(syncDiagrams).observe($('.story-slides'), { subtree: true, attributeFilter: ['data-morph-shown'] });

function updateMotionControls() {
  syncFallback();
  syncDiagrams();
  syncTimers();
  atFirstMark = false;
  inCommand = false;
  measureRoute();
}

updateMotionControls();
window.addEventListener('scroll', () => {
  followScroll();
  syncDiagrams();
}, { passive: true });
window.addEventListener('resize', measureRoute);
new ResizeObserver(measureRoute).observe(document.body);
new MutationObserver(updateMotionControls).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-morph-on'],
});


// ---- Obstacles: a disk the particles cannot cross. Now and then it glides through the word to the
// other side, until someone takes it; left alone for a while, it starts again.
const obstacleStage = $('#obstacle-stage');
const disk = $('.obstacle-disk');
const obstacleGroup = morph.group('obstacle');
const GLIDE = { first: 500, every: 6200, afterTouch: 5000 };
let glideTimer = 0;
let diskInView = false;
let diskHeld = false;

const diskPosition = () => positionInside(disk, obstacleStage);

/** Stops the disk where it is: someone is moving it. */
function holdDisk() {
  const [x, y] = diskPosition();
  disk.classList.remove('is-gliding');
  placeInside(disk, x, y);
  glideLater(GLIDE.afterTouch);
}

function glideLater(wait) {
  clearTimeout(glideTimer);
  if (diskInView && !diskHeld) glideTimer = setTimeout(glideDisk, wait);
}

/** Crosses the word, to the side the disk is farther from, and rests clear of it. */
function glideDisk() {
  glideLater(GLIDE.every);
  // Not from under a pointer about to take it, nor from the keyboard.
  if (!morph.enabled || document.hidden || disk.matches(':hover, :focus-visible')) return;
  const toRight = diskPosition()[0] < .5;
  const inset = disk.offsetWidth / 2 + 22;
  const x = inset / obstacleStage.clientWidth;
  const y = inset / obstacleStage.clientHeight;
  disk.classList.add('is-gliding');
  placeInside(disk, toRight ? 1 - x : x, toRight ? 1 - y : y);
}
disk.addEventListener('transitionend', () => disk.classList.remove('is-gliding'));

// The pointer's own push is off while dragging, so only the disk acts.
const setDiskPointer = pointer => obstacleGroup.then(group => group.configure({ pointer }));
draggable(disk, obstacleStage, {
  onStart() {
    diskHeld = true;
    holdDisk();
    void setDiskPointer('off');
  },
  onEnd() {
    diskHeld = false;
    glideLater(GLIDE.afterTouch);
    void setDiskPointer(landingLook.pointer);
  },
});

nudgeable(disk, obstacleStage, holdDisk);

new IntersectionObserver(([entry]) => {
  diskInView = entry.isIntersecting;
  glideLater(GLIDE.first);
}, { threshold: .6 }).observe(obstacleStage);
disk.hidden = false;

// ---- Grain: patterns on a disk, particles on a square. The last of each row is the page's own.
void morph.group('pattern-yours').then(group => group.configure({ pattern: stripes }));

const grains = {
  triangle: particleShapes.triangle,
  square: particleShapes.square,
  cross: particleShapes.cross,
  yours: crescent,
};
for (const [name, particle] of Object.entries(grains)) {
  void morph.group(`particle-${name}`).then(group => group.configure({ particle }));
}
