/**
 * Ready-made patterns: where the particles sit inside each shape. Each is a function, like your
 * own would be (see `PatternFunction`).
 *
 * ```js
 * import { spiral } from 'moteflux/patterns';
 * moteflux({ pattern: spiral });
 * ```
 *
 * A bundler drops the ones a page does not import. To name them in `data-morph-pattern`,
 * register them: `import * as patterns from 'moteflux/patterns'`, then `moteflux({ patterns })`.
 * `grid`, the default, can always be named.
 */
import type { PatternFunction } from './core/patterns';

/** The default, built into the engine. */
export { grid } from './core/patterns';

/** A square lattice with every point moved by up to 0.175 spacing: the rows still read, hand-placed rather than printed. */
export const jitter: PatternFunction = (width, height, spacing, visit, random) => {
  const offsetX = ((width - 1) % spacing) / 2;
  const offsetY = ((height - 1) % spacing) / 2;
  const amount = spacing * 0.35;
  for (let y = offsetY; y <= height - 1; y += spacing) {
    for (let x = offsetX; x <= width - 1; x += spacing) visit(x + (random() - 0.5) * amount, y + (random() - 0.5) * amount);
  }
};

/** Offset rows (a triangular lattice), as dense as the square one. */
export const hex: PatternFunction = (width, height, spacing, visit) => {
  // Row step of a hex lattice with the same density as a square one of spacing 1.
  const row = Math.sqrt(Math.sqrt(3) / 2);
  const rowStep = spacing * row;
  const columnStep = spacing / row;
  const offsetY = ((height - 1) % rowStep) / 2;
  let index = 0;
  for (let y = offsetY; y <= height - 1; y += rowStep, index++) {
    const offsetX = ((width - 1) % columnStep) / 2 + (index % 2 ? columnStep / 2 : 0);
    for (let x = offsetX; x <= width - 1; x += columnStep) visit(x, y);
  }
};

/** Golden-angle (sunflower) spiral from the center. */
export const spiral: PatternFunction = (width, height, spacing, visit) => {
  const centerX = (width - 1) / 2;
  const centerY = (height - 1) / 2;
  const reach = Math.hypot(centerX, centerY);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  // Vogel's spiral: point k at radius c·√k covers π c² per point.
  const step = spacing / Math.sqrt(Math.PI);
  for (let index = 0; ; index++) {
    const radius = step * Math.sqrt(index + 0.5);
    if (radius > reach) break;
    const angle = index * goldenAngle;
    visit(centerX + radius * Math.cos(angle), centerY + radius * Math.sin(angle));
  }
};

/** Concentric circles around the center. */
export const rings: PatternFunction = (width, height, spacing, visit) => {
  const centerX = (width - 1) / 2;
  const centerY = (height - 1) / 2;
  const reach = Math.hypot(centerX, centerY);
  visit(centerX, centerY);
  for (let ring = 1; ring * spacing <= reach; ring++) {
    const radius = ring * spacing;
    const points = Math.max(1, Math.round(2 * Math.PI * radius / spacing));
    const turn = ring * 0.5;
    for (let index = 0; index < points; index++) {
      const angle = turn + index * 2 * Math.PI / points;
      visit(centerX + radius * Math.cos(angle), centerY + radius * Math.sin(angle));
    }
  }
};

/** Low-discrepancy scatter: random-looking, but without clumps or gaps. */
export const halton: PatternFunction = (width, height, spacing, visit, random) => {
  const sequence = (index: number, base: number) => {
    let value = 0;
    let fraction = 1 / base;
    while (index > 0) {
      value += (index % base) * fraction;
      index = Math.floor(index / base);
      fraction /= base;
    }
    return value;
  };
  const total = Math.ceil(width * height / (spacing * spacing));
  const shift = random();
  for (let index = 1; index <= total; index++) {
    visit(((sequence(index, 2) + shift) % 1) * (width - 1), ((sequence(index, 3) + shift) % 1) * (height - 1));
  }
};
