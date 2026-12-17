// What a target can be besides a word, a picture or a drawing: the plates of the landing page and plain shapes.

const files = import.meta.glob('../images/tavole/*.svg', { eager: true, query: '?url', import: 'default' });
const plate = (name, file) => [name.toLowerCase(), {
  name, light: files[`../images/tavole/${file}.svg`], dark: files[`../images/tavole/${file}.dark.svg`],
}];

/** The plates, in the colors of each theme. */
export const PLATES = new Map([
  plate('Orbit', 't15'), plate('Pyramid', 't04'), plate('Portal', 't08'), plate('Steps', 't03'),
  plate('Crescendo', 't11'), plate('Compass', 't07'), plate('Grid', 't06'), plate('Diagonal', 't09'),
  plate('Target', 't02'), plate('Checkers', 't14'), plate('Column', 't10'), plate('Signature', 't16'),
  plate('Trio', 't01'), plate('Eclipse', 't05'), plate('Nested', 't12'), plate('Landscape', 't13'),
]);

const corners = (count, inner = 0) => {
  const length = inner ? count * 2 : count;
  return Array.from({ length }, (_, index) => {
    const radius = inner && index % 2 ? inner : .5;
    const angle = -Math.PI / 2 + index * 2 * Math.PI / length;
    return `${(Math.cos(angle) * radius).toFixed(3)},${(Math.sin(angle) * radius).toFixed(3)}`;
  }).join(' ');
};

/** Plain SVG in a unit square centered on 0, in the element's color. */
export const SHAPES = {
  triangle: `<polygon points="${corners(3)}"/>`,
  square: '<rect x="-.5" y="-.5" width="1" height="1"/>',
  circle: '<circle r=".5"/>',
  ring: '<circle r=".4" fill="none" stroke="currentColor" stroke-width=".2"/>',
  diamond: `<polygon points="${corners(4)}"/>`,
  hexagon: `<polygon points="${corners(6)}"/>`,
  star: `<polygon points="${corners(5, .22)}"/>`,
  plus: '<path d="M-.12-.5h.24v1h-.24zM-.5-.12h1v.24h-1z"/>',
  heart: '<path d="M0 .42C-.62 0-.42-.5 0-.2C.42-.5.62 0 0 .42Z"/>',
};

export const label = name => name[0].toUpperCase() + name.slice(1);
