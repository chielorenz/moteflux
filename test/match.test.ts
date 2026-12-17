import { describe, expect, it } from 'vitest';
import { matchPoints } from '../src/core/match';
import { grid } from '../src/core/patterns';
import { samplePoints, toInk } from '../src/core/sample';
import { disc, letterL, matchCost, rectangle, ring } from './helpers';

const sets = [rectangle, letterL, ring, disc].map(make => samplePoints(toInk(make()), 900, 1024, grid, 1));
const pairs = sets.flatMap((a, i) => sets.filter((_, j) => j !== i).map(b => [a, b] as const));

function isPermutation(perm: Uint32Array) {
  const seen = new Uint8Array(perm.length);
  for (const value of perm) seen[value]++;
  return seen.every(value => value === 1);
}

describe('matchPoints', () => {
  it('returns a deterministic permutation', () => {
    for (const [a, b] of pairs) {
      const perm = matchPoints(a, b, { seed: 3 });
      expect(isPermutation(perm)).toBe(true);
      expect(matchPoints(a, b, { seed: 3 })).toEqual(perm);
    }
  });

  it('travels less than pairing by index', () => {
    for (const [a, b] of pairs) {
      const identity = Uint32Array.from({ length: a.count }, (_, index) => index);
      expect(matchCost(a, b, matchPoints(a, b))).toBeLessThan(matchCost(a, b, identity));
    }
  });

  it('maps a shape onto itself without moving', () => {
    const [shape] = sets;
    expect(matchCost(shape, shape, matchPoints(shape, shape))).toBeLessThan(1e-6);
  });

  it('rejects sets of different sizes', () => {
    expect(() => matchPoints(sets[0], samplePoints(toInk(disc()), 100, 128, grid, 1))).toThrow(RangeError);
  });
});
