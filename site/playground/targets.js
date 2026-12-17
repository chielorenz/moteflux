// The four targets of the stage: a card to edit each one, and the element the particles form.
import { $, $$ } from '../shared/dom.js';
import { isDark } from '../shared/theme.js';
import painting from '../images/gelb-rot-blau.jpg?url';
import { PLATES, SHAPES, label } from './shapes.js';

const SAMPLE = { source: painting, name: 'Painting', alt: 'Yellow–Red–Blue, an abstract painting with geometric forms by Wassily Kandinsky' };

/** The colors of the page on each theme, as base.css has them. A target in one of them follows the theme. */
const PALETTE = {
  light: { paper: '#f7f5ed', ink: '#1c1c19', red: '#d33f2a', blue: '#244cc7', yellow: '#f2b830' },
  dark: { paper: '#171714', ink: '#f5f0e2', red: '#ed6049', blue: '#7893ff', yellow: '#f2bb3d' },
};
const palette = () => PALETTE[isDark() ? 'dark' : 'light'];
const otherPalette = () => PALETTE[isDark() ? 'light' : 'dark'];

/** What the targets start as. */
const START = [
  { ordinal: 'First', type: 'orbit', word: 'one', color: 'red' },
  { ordinal: 'Second', type: 'word', word: 'motes', color: 'ink' },
  { ordinal: 'Third', type: 'landscape', word: 'three', color: 'blue' },
  { ordinal: 'Fourth', type: 'image', word: 'four', color: 'yellow' },
];
const DRAWING_SIZE = 400;
export const GROUP = 'demo';

const option = (value, text) => `<option value="${value}">${text}</option>`;
const MENU = `<optgroup label="Yours">${option('word', 'Text')}${option('image', 'Image, SVG')}${option('drawing', 'Drawing')}</optgroup>
  <optgroup label="Compositions">${[...PLATES].map(([value, { name }]) => option(value, name)).join('')}</optgroup>
  <optgroup label="Shapes">${Object.keys(SHAPES).map(name => option(name, label(name))).join('')}</optgroup>`;

/** The fields of each card, and the button that goes to its target. */
export const cards = START.map(({ ordinal, type, word, color }, index) => {
  const card = document.createElement('div');
  card.className = 'target-card';
  card.innerHTML = `<button type="button" class="destination" aria-pressed="false"><span>${index + 1}</span><strong></strong></button>
    <div class="target-edit">
      <select name="shape" form="parameters" aria-label="${ordinal} shape">${MENU}</select>
      <input type="text" name="word" form="parameters" aria-label="${ordinal} text" value="${word}" maxlength="14">
      <label class="tool">Choose<input class="sr-only" type="file" name="file" form="parameters" accept="image/*" aria-label="${ordinal} image"></label>
      <button type="button" class="tool" name="clear" title="Clear the canvas, then draw on it">Clear</button>
      <input type="color" name="color" form="parameters" aria-label="${ordinal} color" value="${PALETTE.light[color]}">
    </div>`;
  const field = name => card.querySelector(`[name="${name}"]`);
  // Also the choice a reset goes back to.
  field('shape').querySelector(`[value="${type}"]`).defaultSelected = true;
  $('#target-cards').append(card);
  return {
    type: field('shape'), word: field('word'), file: field('file'), clear: field('clear'), color: field('color'),
    button: card.querySelector('.destination'),
  };
});

const sections = cards.map(() => {
  const section = document.createElement('section');
  section.className = 'lab-section';
  $('#lab-page').append(section);
  return section;
});

/** The element of each target, replaced when its type changes. */
export const elements = [];

/** A spiral to start from: strokes are points in 0…1 canvas units. */
const spiral = () => [Array.from({ length: 90 }, (_, index) => {
  const turn = index / 90 * Math.PI * 5;
  const radius = .06 + index / 90 * .36;
  return [.5 + Math.cos(turn) * radius, .5 + Math.sin(turn) * radius];
})];
const drawings = cards.map(spiral);
const images = cards.map(() => SAMPLE);

export function targetName(index) {
  const type = cards[index].type.value;
  if (type === 'word') return elements[index].textContent;
  if (type === 'image') return images[index].name;
  return type === 'drawing' ? 'Drawing' : PLATES.get(type)?.name ?? label(type);
}

let handlers;

function paint(index) {
  const context = elements[index].getContext('2d');
  context.clearRect(0, 0, DRAWING_SIZE, DRAWING_SIZE);
  context.strokeStyle = cards[index].color.value;
  context.lineWidth = DRAWING_SIZE * .065;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of drawings[index]) {
    context.beginPath();
    for (const [x, y] of stroke) context.lineTo(x * DRAWING_SIZE, y * DRAWING_SIZE);
    context.stroke();
  }
}

function createDrawing(index) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DRAWING_SIZE;
  canvas.title = 'Draw here';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Your drawing');
  canvas.addEventListener('pointerdown', event => {
    // Draw on the state on show; elsewhere the page scrolls as usual.
    if (!canvas.classList.contains('is-current')) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    handlers.onDrawStart();
    const stroke = [];
    drawings[index].push(stroke);
    const add = ({ clientX, clientY }) => {
      const box = canvas.getBoundingClientRect();
      stroke.push([(clientX - box.left) / box.width, (clientY - box.top) / box.height]);
      paint(index);
    };
    add(event);
    canvas.addEventListener('pointermove', add);
    canvas.addEventListener('lostpointercapture', () => {
      canvas.removeEventListener('pointermove', add);
      handlers.onDrawEnd();
    }, { once: true });
  });
  return canvas;
}

function createShape(type) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-.5 -.5 1 1');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label(type));
  svg.innerHTML = SHAPES[type];
  return svg;
}

function createTarget(index, type) {
  const element = type === 'word' ? document.createElement('p')
    : type === 'drawing' ? createDrawing(index)
      : type in SHAPES ? createShape(type)
        : new Image();
  element.classList.add('lab-target');
  element.classList.toggle('is-shape', type !== 'word' && type !== 'image');
  element.dataset.type = type;
  element.dataset.morphGroup = GROUP;
  // The particles are drawn over the viewport: clip them to the stage and follow its own scroll.
  if (index === 0) element.dataset.morphContainer = '.scroll-preview';
  return element;
}

function setSource(image, source) {
  if (image.getAttribute('src') !== source) image.src = source;
}

/** Brings the elements in line with the cards. */
export function syncTargets() {
  for (const [index, card] of cards.entries()) {
    const type = card.type.value;
    const plate = PLATES.get(type);
    if (elements[index]?.dataset.type !== type) {
      elements[index] = createTarget(index, type);
      sections[index].replaceChildren(elements[index]);
    }
    const element = elements[index];
    element.style.setProperty('--morph-color', card.color.value);
    if (type === 'word') {
      element.textContent = card.word.value.trim().replace(/\s+/g, ' ') || card.word.defaultValue;
      element.style.setProperty('--letters', Array.from(element.textContent).length);
    } else if (type === 'drawing') {
      paint(index);
    } else if (plate) {
      element.alt = plate.name;
      setSource(element, isDark() ? plate.dark : plate.light);
    } else if (type === 'image') {
      element.alt = images[index].alt;
      setSource(element, images[index].source);
    }
    card.word.hidden = type !== 'word';
    card.file.parentElement.hidden = type !== 'image';
    card.clear.hidden = type !== 'drawing';
    card.color.hidden = type === 'image' || Boolean(plate);
    card.button.querySelector('strong').textContent = targetName(index);
  }
}

/** Colors of the other theme's palette become this one's. */
export function syncColors() {
  const here = palette();
  const there = Object.entries(otherPalette());
  const swap = value => here[there.find(([, color]) => color === value)?.[0]] ?? value;
  for (const { color } of cards) {
    color.defaultValue = swap(color.defaultValue);
    color.value = swap(color.value);
  }
}

/** A chosen picture lasts until reload: it is not saved with the settings. */
function setImage(index, image) {
  if (images[index].source.startsWith('blob:')) URL.revokeObjectURL(images[index].source);
  images[index] = image;
  if (elements[index].dataset.type === 'image') elements[index].src = image.source;
}

async function loadImage(index, file) {
  const name = file.name.replace(/\.\w+$/, '');
  setImage(index, { source: URL.createObjectURL(file), name, alt: name });
  if (elements[index].dataset.type !== 'image') {
    cards[index].type.value = 'image';
    syncTargets();
  }
  await elements[index].decode().catch(() => setImage(index, SAMPLE));
  handlers.onEdit();
}

/** Back to the sample picture and the spiral; the fields are reset with their form. */
export function resetTargets() {
  for (const index of cards.keys()) {
    setImage(index, SAMPLE);
    drawings[index] = spiral();
  }
}

/** A picture can also be dropped on the shape it should replace. */
function listenDrops() {
  const page = $('#lab-page');
  const sectionOf = event => event.target.closest?.('.lab-section');
  const mark = section => {
    for (const element of $$('.lab-section')) element.classList.toggle('is-dropping', element === section);
  };
  page.addEventListener('dragover', event => {
    event.preventDefault();
    mark(sectionOf(event));
  });
  page.addEventListener('dragleave', () => mark(null));
  page.addEventListener('drop', event => {
    event.preventDefault();
    mark(null);
    const index = sections.indexOf(sectionOf(event));
    const file = [...event.dataTransfer.files].find(({ type }) => type.startsWith('image/'));
    if (index >= 0 && file) void loadImage(index, file);
  });
}

/**
 * Listens to the cards, the drops and the drawings. `onEdit` runs when a target is another one,
 * `onTyping` while a word or a color is being changed, `onDrawStart` and `onDrawEnd` around each stroke.
 */
export function listenTargets(next) {
  handlers = next;
  listenDrops();
  for (const [index, card] of cards.entries()) {
    card.type.addEventListener('change', handlers.onEdit);
    card.word.addEventListener('input', handlers.onTyping);
    card.color.addEventListener('input', handlers.onTyping);
    card.clear.addEventListener('click', () => {
      // The particles keep the old drawing until the next stroke builds the group again.
      drawings[index] = [];
      paint(index);
    });
    card.file.addEventListener('change', () => {
      const [file] = card.file.files;
      if (file) void loadImage(index, file);
    });
  }
}
