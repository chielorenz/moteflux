// The "?" beside every setting: the name it has in the code and what it does, in plain words.
import { $ } from '../shared/dom.js';

/** By the id of the field. Those that are options of the library show their name too. */
const TEXTS = {
  particle: 'What each particle looks like. It can also be your own SVG, image or drawing function.',
  pattern: 'How the particles are laid out inside a shape: in rows, in a spiral, scattered…',
  sizing: 'Fixed count gives every shape the same number of particles, so small shapes are denser. Fixed spacing keeps them equally far apart, so big shapes get more.',
  count: 'How many particles there are. More of them show more detail, and cost more to draw.',
  spacing: 'The distance between two particles. The smaller it is, the more particles there are.',
  dotSize: 'The size of each particle. Close to their distance from each other, they fill the shape.',
  spin: 'Turns each particle by a random angle, so shaped ones do not all point the same way.',
  'motion-preset': 'A ready-made motion from moteflux/presets: it sets every option of this section at once. Spread it into your settings, as …wander.',
  duration: 'How long a morph takes when your code starts it, or when the scroll snaps.',
  easing: 'How the speed changes along the way: a steady pace, a soft landing, a bounce…',
  stagger: 'How spread out the departures are. At 0 all the particles leave together; higher, they leave one after the other, like a swarm.',
  drift: 'How much the paths bend to the side. At 0 they are straight lines.',
  spring: 'How tightly each particle holds to its path, as if on an elastic. Low is loose and lags behind, high is stiff. Off, they follow it exactly and the pointer cannot push them.',
  bounce: 'How far the elastic overshoots before it settles. At 0 it never does.',
  trailMode: 'What a moving particle leaves behind: nothing, a trace that fades, or its whole path, which stays until it arrives.',
  trail: 'How long the trace takes to fade. Longer times make longer trails.',
  trailLength: 'How much of the path stays visible behind the particle: 1 is all of it, 0 is none.',
  trailShare: 'How many of the particles leave a trail. At 1 all of them, at 0.1 one in ten. A few long trails read better than many.',
  navigation: 'What moves the particles from one shape to the next. With your code, a click or a timer calls goTo(). With the scroll, they follow it; with snap, they finish the shape on their own once it is near.',
  layout: 'Where the shapes are while you scroll. Pinned, they hold still side by side. Down a page, each has a screen of its own and scrolls by.',
  snapRadius: 'How near a shape the scroll has to be to snap to it. At 0.5 it is always snapping to one or the other.',
  anchor: 'How far down the screen the next shape is when it is complete: 0 is the top edge, 1 the bottom.',
  hold: 'How much to scroll before the particles leave a shape, as a part of the screen. It gives time to look at it.',
  keepInView: 'While a shape is still off screen, its particles gather inside the screen, so the morph is not lost.',
  solid: 'Once formed, the particles fade into the real text or image, sharp and selectable. Off, the particles stay.',
  fadeIn: 'How long the real element takes to appear over its particles.',
  fadeOut: 'How long it takes to turn back into particles when a morph starts.',
  idle: 'How much the particles sway while they wait. At 0 they are still, and nothing is drawn until something moves.',
  pointer: 'When the mouse or a finger pushes the particles away: never, only while it moves, or all the time it is over them.',
  pointerRadius: 'How far from the pointer the particles feel it.',
  pointerForce: 'How hard they are pushed.',
  ball: 'A disk the particles flow around. Any element can be one, with data-morph-obstacle.',
  outlines: 'Keeps the shapes that are not formed in sight, faintly. Only here, not in your code.',
  'show-stats': 'Shows the number of particles and the time each frame takes to draw. Only here, not in your code.',
};

const bubble = $('#help');
let shownFor = null;

function hide() {
  shownFor = null;
  if (bubble.matches(':popover-open')) bubble.hidePopover();
}

function show(button) {
  const field = document.getElementById(button.dataset.helpFor);
  const name = bubble.querySelector('code');
  name.hidden = !field.matches('[data-option]');
  name.textContent = field.id;
  bubble.querySelector('p').textContent = TEXTS[field.id];
  shownFor = button;
  bubble.showPopover();
  // Under the button, or over it near the bottom, and never past the sides.
  const at = button.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = bubble;
  const below = at.bottom + 8;
  bubble.style.left = `${Math.max(8, Math.min(at.left - 20, document.documentElement.clientWidth - width - 8))}px`;
  bubble.style.top = `${below + height > innerHeight - 8 ? at.top - height - 8 : below}px`;
}

function createButton(id, label) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'help', textContent: '?' });
  button.dataset.helpFor = id;
  button.setAttribute('aria-label', `What is ${label}?`);
  button.setAttribute('aria-describedby', bubble.id);
  button.addEventListener('pointerenter', ({ pointerType }) => {
    if (pointerType === 'mouse') show(button);
  });
  button.addEventListener('pointerleave', ({ pointerType }) => {
    if (pointerType === 'mouse' && document.activeElement !== button) hide();
  });
  button.addEventListener('focus', () => show(button));
  button.addEventListener('blur', hide);
  // Safari does not focus a button that is clicked.
  button.addEventListener('click', () => show(button));
  return button;
}

for (const id of Object.keys(TEXTS)) {
  const label = $(`label[for="${id}"]`) ?? document.getElementById(id).closest('label');
  const line = document.createElement('div');
  line.className = 'name';
  // The line takes the place of its label, and of the condition the label shows under.
  if (label.dataset.when) {
    line.dataset.when = label.dataset.when;
    delete label.dataset.when;
  }
  label.replaceWith(line);
  line.append(label, createButton(id, label.textContent.trim()));
}

for (const type of ['scroll', 'resize']) addEventListener(type, hide, { capture: true, passive: true });
addEventListener('keydown', event => {
  if (event.key === 'Escape') hide();
});
addEventListener('pointerdown', event => {
  if (shownFor && event.target !== shownFor) hide();
});
