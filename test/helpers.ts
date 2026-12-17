import type { PointSet } from '../src/core/points';
import type { RasterMask } from '../src/core/sample';

/** Builds an RGBA mask where `inside(x, y)` pixels are opaque with the given color. */
export function mask(width: number, height: number, inside: (x: number, y: number) => boolean, rgb = [255, 255, 255]): RasterMask {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!inside(x, y)) continue;
      const pixel = (y * width + x) * 4;
      rgba.set([rgb[0], rgb[1], rgb[2], 255], pixel);
    }
  }
  return { width, height, rgba };
}

export const rectangle = () => mask(400, 120, (x, y) => x >= 20 && x < 380 && y >= 20 && y < 100);
export const letterL = () => mask(300, 300, (x, y) => (x >= 40 && x < 100 && y >= 20 && y < 280) || (x >= 40 && x < 260 && y >= 220 && y < 280));
export const ring = () => mask(300, 300, (x, y) => {
  const distance = Math.hypot(x - 150, y - 150);
  return distance > 80 && distance < 140;
});
export const disc = () => mask(300, 300, (x, y) => Math.hypot(x - 150, y - 150) < 140, [255, 0, 0]);

/** Points with a non-zero alpha. */
export function visibleCount(set: PointSet): number {
  let visible = 0;
  for (let index = 3; index < set.color.length; index += 4) visible += Number(set.color[index] > 0);
  return visible;
}

/** Sum of squared travel distances of a match; lower means less crossing. */
export function matchCost(a: PointSet, b: PointSet, perm: Uint32Array): number {
  let cost = 0;
  for (let index = 0; index < a.count; index++) {
    const dx = b.pos[perm[index] * 2] - a.pos[index * 2];
    const dy = b.pos[perm[index] * 2 + 1] - a.pos[index * 2 + 1];
    cost += dx * dx + dy * dy;
  }
  return cost;
}

/** Ease-out quart: starts at once and settles gently, like the library's default curve. */
export const easeOut = (t: number) => 1 - (1 - t) ** 4;
