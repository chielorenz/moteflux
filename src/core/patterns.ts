/**
 * A layout of points: calls `visit` for candidate points (in mask pixels, 0…width-1 by
 * 0…height-1) about one per `spacing`². Points off the ink are dropped, and the spacing grows
 * until the visible ones fit the limit. `random` is seeded per target: use it instead of
 * Math.random, so a target is always sampled into the same points.
 */
export type PatternFunction = (
  width: number, height: number, spacing: number, visit: (x: number, y: number) => void, random: () => number,
) => void;

/** Square lattice, centered. The default. */
export const grid: PatternFunction = (width, height, spacing, visit) => {
  const offsetX = ((width - 1) % spacing) / 2;
  const offsetY = ((height - 1) % spacing) / 2;
  for (let y = offsetY; y <= height - 1; y += spacing) {
    for (let x = offsetX; x <= width - 1; x += spacing) visit(x, y);
  }
};
