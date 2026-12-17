// Moving between the states: the cards, the loop, the timeline and the scroll of the stage.
import { pinnedSegments, scrollSegments } from '../../src/core/timeline.ts';
import { $ } from '../shared/dom.js';
import { options, stageLayout } from './settings.js';
import { cards, elements } from './targets.js';

/** ms the loop rests on each state, and takes to scroll one page. */
const PLAY_PAUSE = 1800;
const PAGE_SCROLL = 1600;
const LAST = cards.length - 1;

const scroller = $('.scroll-preview');
const page = $('#lab-page');
const play = $('#play');
const timeline = $('#timeline');
const marker = $('.timeline-marker');

let group = null;
let unsubscribe = [];
let playing = false;
let playTimer;
let playDirection = 1;
let scrollFrame;

/** Follows a group: the library gives a handle for it once it has found its elements. */
export function follow(next) {
  for (const stop of unsubscribe) stop();
  group = next;
  unsubscribe = [group.on('progress', showState), group.on('change', showState)];
}

/** Mirrors the morph, whatever drives it. */
export function showState() {
  const progress = group?.progress ?? 0;
  const destination = group?.index ?? 0;
  for (const [index, { button }] of cards.entries()) button.setAttribute('aria-pressed', String(index === destination));
  for (const [index, element] of elements.entries()) element.classList.toggle('is-current', index === Math.round(progress));
  timeline.value = progress;
  // Counted from 1, like the cards.
  marker.value = (1 + progress).toFixed(2);
  marker.style.setProperty('--position', progress / LAST);
}

/** On the timeline: the zone around each state where it snaps. */
export function showSnapZones() {
  const { navigation, snapRadius } = options();
  const marks = $('.snap-marks');
  marks.hidden = navigation !== 'snap';
  marks.replaceChildren(...cards.map((_, index) => {
    const from = Math.max(0, index - snapRadius);
    const to = Math.min(LAST, index + snapRadius);
    const mark = document.createElement('span');
    mark.style.left = `${(from + to) / 2 / LAST * 100}%`;
    mark.style.width = `${(to - from) / LAST * 100}%`;
    return mark;
  }));
}

/** Lays the stage out for its navigation. Returns whether it changed. */
export function layOut() {
  const layout = stageLayout();
  if (scroller.dataset.layout === layout) return false;
  scroller.dataset.layout = layout;
  page.classList.toggle('is-long', layout === 'page');
  scroller.scrollTop = layout === 'still' ? 0 : scrollFor(group?.index ?? 0);
  return true;
}

/** Where to scroll for a (fractional) state: the ranges the library itself goes by, read backwards. */
function scrollFor(state) {
  if (state <= 0) return 0;
  const { anchor, hold } = options();
  const view = scroller.clientHeight;
  const maxScroll = scroller.scrollHeight - view;
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
  const segments = stageLayout() === 'pinned' ? pinnedSegments(cards.length, 0, maxScroll)
    : scrollSegments(elements.map(element => element.getBoundingClientRect().top - origin), view * anchor, view * hold, maxScroll);
  const { start, end } = segments[Math.ceil(state) - 1];
  return start + (end - start) * (state - Math.ceil(state) + 1);
}

/** Scrolls like a reader would, so the library follows every position on the way. Returns its ms. */
function animateScroll(index) {
  cancelAnimationFrame(scrollFrame);
  const from = scroller.scrollTop;
  const to = scrollFor(index);
  const ms = PAGE_SCROLL * Math.sqrt(Math.abs(to - from) / scroller.clientHeight);
  const start = performance.now();
  const frame = now => {
    const t = Math.min(1, Math.max(0, now - start) / Math.max(1, ms));
    scroller.scrollTop = from + (to - from) * (t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3);
    if (t < 1) scrollFrame = requestAnimationFrame(frame);
  };
  scrollFrame = requestAnimationFrame(frame);
  return ms;
}

/** Returns roughly how many ms the move takes. */
function goTo(index) {
  const { navigation, duration } = options();
  const morphTime = index === group?.index ? 0 : duration;
  // With a scroll navigation the scroll drives the morph: move it and let the library follow.
  if (navigation !== 'manual') return Math.max(animateScroll(index), morphTime);
  group?.goTo(index);
  showState();
  return morphTime;
}

/** The loop walks to the last state and back, one step at a time. */
function nextState() {
  const next = group.index + playDirection;
  if (next < 0 || next > LAST) playDirection = -playDirection;
  return group.index + playDirection;
}

function playAfter(ms) {
  playTimer = setTimeout(() => playAfter(goTo(nextState()) + PLAY_PAUSE), ms);
}

function showPlaying(next) {
  clearTimeout(playTimer);
  cancelAnimationFrame(scrollFrame);
  playing = next;
  play.querySelector('span').textContent = playing ? 'Pause' : 'Play';
  play.setAttribute('aria-label', playing ? 'Pause the loop' : 'Play the loop');
  play.setAttribute('aria-pressed', String(playing));
}

export const stopLoop = () => showPlaying(false);
export function startLoop(wait = PLAY_PAUSE) {
  showPlaying(true);
  playDirection = 1;
  playAfter(wait);
}
export const allowLoop = allowed => { play.disabled = !allowed; };

/** Back to the first state, at once. */
export function rewind() {
  scroller.scrollTop = 0;
  group.seek(0);
}

play.addEventListener('click', () => (playing ? stopLoop() : startLoop(0)));
for (const [index, { button }] of cards.entries()) {
  button.addEventListener('click', () => {
    stopLoop();
    goTo(index);
  });
}
timeline.addEventListener('input', () => {
  stopLoop();
  const state = timeline.valueAsNumber;
  // Without scroll navigation the timeline drives the morph directly; otherwise it scrolls.
  if (options().navigation === 'manual') group?.seek(state);
  else scroller.scrollTo({ top: scrollFor(state), behavior: 'instant' });
});
// The arrow keys step through the states while the stage has focus.
scroller.addEventListener('keydown', event => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const index = (group?.index ?? 0) + (step ?? 0);
  if (!step || index < 0 || index > LAST) return;
  event.preventDefault();
  stopLoop();
  goTo(index);
});
// The reader takes over the scroll, where there is one.
for (const type of ['wheel', 'touchmove']) {
  scroller.addEventListener(type, () => {
    if (options().navigation !== 'manual') stopLoop();
  }, { passive: true });
}
