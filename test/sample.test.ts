import { describe, expect, it } from 'vitest';
import { samplePoints, toInk } from '../src/core/sample';
import { grid } from '../src/core/patterns';
import * as patterns from '../src/patterns';
import { disc, letterL, mask, rectangle, ring, visibleCount } from './helpers';

describe('samplePoints', () => {
  for (const [name, make] of Object.entries({ rectangle, letterL, ring, disc })) for (const [label, pattern] of Object.entries(patterns)) {
    it(`fills ${name} (${label}) with exactly count points, at most limit visible, all on ink`, () => {
      const ink = toInk(make());
      for (const [limit, count] of [[300, 512], [700, 1024], [1024, 1024]]) {
        const set = samplePoints(ink, limit, count, pattern, 7);
        expect(set.count).toBe(count);
        expect(set.pos.length).toBe(count * 2);
        const visible = visibleCount(set);
        expect(visible).toBeLessThanOrEqual(limit);
        expect(visible).toBeGreaterThan(limit * 0.6);
        expect(samplePoints(ink, limit, count, pattern, 7).pos).toEqual(set.pos);
        for (let index = 0; index < count; index++) {
          const x = Math.round(set.pos[index * 2] * ink.width + ink.width / 2);
          const y = Math.round(set.pos[index * 2 + 1] * ink.width + ink.height / 2);
          expect(ink.ink[y * ink.width + x], `point ${index}`).toBe(1);
        }
      }
    });
  }

  it('reads the color of the ink', () => {
    const set = samplePoints(toInk(disc()), 200, 256, grid, 1);
    expect(Array.from(set.color.subarray(0, 4))).toEqual([1, 0, 0, 1]);
    expect(set.color[255 * 4 + 3]).toBe(0);
    expect(set.color[255 * 4]).toBe(1);
  });

  it('finds the ink of faint artwork', () => {
    const faint = disc();
    for (let index = 3; index < faint.rgba.length; index += 4) faint.rgba[index] /= 2;
    expect(toInk(faint).area).toBe(toInk(disc()).area);
  });

  it('rejects a limit that is not a number instead of looping forever', () => {
    expect(() => samplePoints(toInk(disc()), NaN, 256, grid, 1)).toThrow(RangeError);
  });

  it('keeps a point on targets too small for the pattern', () => {
    const thin = toInk(mask(40, 300, (x, y) => x >= 18 && x < 22 && (y < 60 || y > 90)));
    for (const make of [() => toInk(ring()), () => thin]) for (const [label, pattern] of Object.entries(patterns)) {
      const ink = make();
      const set = samplePoints(ink, 1, 64, pattern, 1);
      expect(visibleCount(set), label).toBe(1);
      for (let index = 0; index < set.count; index++) {
        const x = Math.round(set.pos[index * 2] * ink.width + ink.width / 2);
        const y = Math.round(set.pos[index * 2 + 1] * ink.width + ink.height / 2);
        expect(ink.ink[y * ink.width + x], `${label} point ${index}`).toBe(1);
      }
    }
  });

  it('takes a custom pattern', () => {
    const ink = toInk(disc());
    // A column of points down the middle.
    const column = (width: number, height: number, spacing: number, visit: (x: number, y: number) => void) => {
      for (let y = 0; y < height; y += spacing) visit(width / 2, y);
    };
    const set = samplePoints(ink, 20, 32, column, 1);
    expect(visibleCount(set)).toBeGreaterThan(2);
    expect(visibleCount(set)).toBeLessThanOrEqual(20);
    for (let index = 0; index < 32; index++) expect(set.pos[index * 2]).toBeCloseTo(0, 2);
  });

  it('rejects an empty mask', () => {
    const empty = toInk({ width: 4, height: 4, rgba: new Uint8ClampedArray(64) });
    expect(() => samplePoints(empty, 8, 8, grid, 1)).toThrow(RangeError);
  });
});
