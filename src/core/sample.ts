import { createPointSet, type PointSet } from './points';
import type { PatternFunction } from './patterns';
import { createRandom } from './random';

/** RGBA pixels, as returned by getImageData (straight alpha). */
export interface RasterMask {
  width: number;
  height: number;
  rgba: Uint8ClampedArray | Uint8Array;
}

export interface InkMask extends RasterMask {
  ink: Uint8Array;
  area: number;
  /** Highest alpha in the mask, 0…255. */
  peak: number;
}

/** `threshold` is relative to the most opaque pixel, so faint artwork still has ink. */
export function toInk(mask: RasterMask, threshold = 170): InkMask {
  let peak = 0;
  for (let index = 3; index < mask.rgba.length; index += 4) if (mask.rgba[index] > peak) peak = mask.rgba[index];
  const cut = threshold * peak / 255;
  const ink = new Uint8Array(mask.width * mask.height);
  let area = 0;
  for (let index = 0; index < ink.length; index++) {
    const value = mask.rgba[index * 4 + 3] > cut ? 1 : 0;
    ink[index] = value;
    area += value;
  }
  return { ...mask, ink, area, peak };
}

/** Visits the pattern over the ink; writes points when `set` is given. Returns the visible count. */
function walk(mask: InkMask, spacing: number, pattern: PatternFunction, seed: number, set?: PointSet): number {
  const { width, height, ink, rgba } = mask;
  let visible = 0;
  // A fresh generator on every pass: the same seed always gives the same points.
  pattern(width, height, spacing, (x, y) => {
    const column = Math.round(x);
    const row = Math.round(y);
    if (!(column >= 0 && row >= 0)) return;
    if (column < 0 || row < 0 || column >= width || row >= height) return;
    const pixel = row * width + column;
    if (!ink[pixel]) return;
    if (set) {
      set.pos[visible * 2] = (x - width / 2) / width;
      set.pos[visible * 2 + 1] = (y - height / 2) / width;
      set.color[visible * 4] = rgba[pixel * 4] / 255;
      set.color[visible * 4 + 1] = rgba[pixel * 4 + 1] / 255;
      set.color[visible * 4 + 2] = rgba[pixel * 4 + 2] / 255;
      set.color[visible * 4 + 3] = 1;
    }
    visible++;
  }, createRandom(seed));
  return visible;
}

/** Writes the ink pixel closest to the center as the only point, for targets too small for the pattern. */
function nearestInk(mask: InkMask, set: PointSet): number {
  const { width, height, ink, rgba } = mask;
  let best = -1;
  let bestDistance = Infinity;
  for (let pixel = 0; pixel < ink.length; pixel++) {
    if (!ink[pixel]) continue;
    const dx = pixel % width - (width - 1) / 2;
    const dy = Math.floor(pixel / width) - (height - 1) / 2;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = pixel;
    }
  }
  set.pos[0] = (best % width - width / 2) / width;
  set.pos[1] = (Math.floor(best / width) - height / 2) / width;
  set.color.set([rgba[best * 4] / 255, rgba[best * 4 + 1] / 255, rgba[best * 4 + 2] / 255, 1]);
  return 1;
}

/**
 * Samples the ink with a pattern and at most `limit` visible points, then pads the
 * set to `count` with hidden copies spread over the visible points. A target too small for
 * the pattern gets its single ink pixel closest to the center. Throws only for a mask without ink.
 */
export function samplePoints(
  mask: InkMask, limit: number, count: number, pattern: PatternFunction, seed: number,
): PointSet {
  limit = Math.max(1, Math.min(limit, count));
  // NaN would never satisfy the loop below.
  if (Number.isNaN(limit)) throw new RangeError('The point limit is not a number.');
  if (mask.area === 0) throw new RangeError('The mask has no ink to sample.');
  let spacing = Math.sqrt(mask.area / limit);
  let visible: number;
  for (;;) {
    visible = walk(mask, spacing, pattern, seed);
    // Grow the spacing until the filled grid fits without holes.
    if (visible <= limit) break;
    spacing *= Math.max(1.005, Math.sqrt(visible / limit));
  }
  const set = createPointSet(count, spacing / mask.width);
  if (visible) walk(mask, spacing, pattern, seed, set);
  else visible = nearestInk(mask, set);
  const hidden = count - visible;
  for (let index = 0; index < hidden; index++) {
    const source = Math.floor(index * visible / hidden);
    const target = visible + index;
    set.pos[target * 2] = set.pos[source * 2];
    set.pos[target * 2 + 1] = set.pos[source * 2 + 1];
    set.color[target * 4] = set.color[source * 4];
    set.color[target * 4 + 1] = set.color[source * 4 + 1];
    set.color[target * 4 + 2] = set.color[source * 4 + 2];
  }
  return set;
}
