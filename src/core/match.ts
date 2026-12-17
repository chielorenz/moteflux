import type { PointSet } from './points';
import { createRandom } from './random';

export interface MatchOptions {
  /** Refinement passes. */
  iterations?: number;
  seed?: number;
}

/** Fills `order` with 0…n-1 sorted by `keys`. */
function sortBy(order: Uint32Array, keys: Float32Array | Float64Array): Uint32Array {
  for (let index = 0; index < order.length; index++) order[index] = index;
  return order.sort((a, b) => keys[a] - keys[b]);
}

/**
 * Returns `perm` so that particle i of `a` travels to point perm[i] of `b`; both sets
 * must have the same count. Approximate optimal transport: start from the Hilbert curve
 * pairing, then swap the targets of particles that are neighbors in either shape whenever
 * the swap shortens the total squared travel.
 */
export function matchPoints(a: PointSet, b: PointSet, { iterations = 60, seed = 1 }: MatchOptions = {}): Uint32Array {
  if (a.count !== b.count) throw new RangeError('Point sets must have the same count.');
  const n = a.count;
  const orderA = sortBy(new Uint32Array(n), hilbertKeys(a, b, a.pos));
  const orderB = sortBy(new Uint32Array(n), hilbertKeys(a, b, b.pos));
  const perm = pairRanks(orderA, orderB);
  refineSwaps(a.pos, b.pos, perm, orderA, orderB, iterations, seed);
  return perm;
}

function refineSwaps(
  from: Float32Array, to: Float32Array, perm: Uint32Array,
  orderA: Uint32Array, orderB: Uint32Array, passes: number, seed: number,
): void {
  const n = perm.length;
  const owner = new Uint32Array(n);
  for (let index = 0; index < n; index++) owner[perm[index]] = index;
  const random = createRandom(seed);
  const cost = (particle: number, target: number) => {
    const dx = to[target * 2] - from[particle * 2];
    const dy = to[target * 2 + 1] - from[particle * 2 + 1];
    return dx * dx + dy * dy;
  };
  const trySwap = (i: number, j: number) => {
    const pi = perm[i], pj = perm[j];
    if (cost(i, pj) + cost(j, pi) < cost(i, pi) + cost(j, pj) - 1e-12) {
      perm[i] = pj;
      perm[j] = pi;
      owner[pj] = i;
      owner[pi] = j;
      return true;
    }
    return false;
  };
  for (let pass = 0; pass < passes; pass++) {
    let swaps = 0;
    // Widen the neighborhood on later passes; a random offset avoids fixed pairings.
    const window = Math.min(n - 1, 2 + Math.round(1.5 ** pass));
    for (let rank = 0; rank < n; rank++) {
      const distance = 1 + Math.floor(random() * window);
      if (rank + distance >= n) continue;
      if (trySwap(orderA[rank], orderA[rank + distance])) swaps++;
      if (trySwap(owner[orderB[rank]], owner[orderB[rank + distance]])) swaps++;
    }
    if (!swaps) break;
  }
}

function hilbertIndex(x: number, y: number, order: number): number {
  let index = 0;
  for (let size = order >> 1; size > 0; size >>= 1) {
    const rx = (x & size) > 0 ? 1 : 0;
    const ry = (y & size) > 0 ? 1 : 0;
    index += size * size * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = size - 1 - x;
        y = size - 1 - y;
      }
      const swap = x;
      x = y;
      y = swap;
    }
  }
  return index;
}

/** Hilbert curve keys over the shared bounds of both shapes. */
function hilbertKeys(a: PointSet, b: PointSet, pos: Float32Array): Float64Array {
  const n = a.count;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const source of [a.pos, b.pos]) {
    for (let index = 0; index < n; index++) {
      const x = source[index * 2], y = source[index * 2 + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const order = 1024;
  const scale = (order - 1) / (Math.max(maxX - minX, maxY - minY) || 1);
  const keys = new Float64Array(n);
  for (let index = 0; index < n; index++) {
    keys[index] = hilbertIndex(
      Math.round((pos[index * 2] - minX) * scale),
      Math.round((pos[index * 2 + 1] - minY) * scale),
      order,
    ) + index / n; // Stable ties.
  }
  return keys;
}

function pairRanks(orderA: Uint32Array, orderB: Uint32Array): Uint32Array {
  const perm = new Uint32Array(orderA.length);
  for (let rank = 0; rank < orderA.length; rank++) perm[orderA[rank]] = orderB[rank];
  return perm;
}
