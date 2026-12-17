import { describe, expect, it } from 'vitest';
import { HEADROOM, MAX_PARTICLES, outgrown, particleCount, visibleLimits } from '../src/core/density';

describe('particleCount', () => {
  it('fits the largest target at the spacing, with headroom', () => {
    // 40 000 px² at 5 px apart: 1600 points.
    expect(particleCount([40_000, 4_000], 5, 1024)).toBe(Math.ceil(1600 * HEADROOM));
  });

  it('is count without a spacing or anything measured', () => {
    expect(particleCount([40_000], 0, 777)).toBe(777);
    expect(particleCount([0, 0], 5, 777)).toBe(777);
    expect(particleCount([], 5, 777)).toBe(777);
  });

  it('stays within 1…MAX_PARTICLES', () => {
    expect(particleCount([1e9], 1, 1024)).toBe(MAX_PARTICLES);
    expect(particleCount([0.01], 50, 1024)).toBe(1);
  });
});

describe('visibleLimits', () => {
  it('gives every target the same density with a spacing', () => {
    const [big, small] = visibleLimits([40_000, 4_000], 2000, 5);
    expect(big).toBeGreaterThan(1600 * 0.96);
    expect(big).toBeLessThan(1600 * 1.04);
    expect(small / big).toBeCloseTo(0.1, 1);
  });

  it('lowers every density alike when the particles are short', () => {
    const [big, small] = visibleLimits([40_000, 4_000], 800, 5);
    expect(big).toBeLessThanOrEqual(800);
    expect(big).toBeGreaterThan(800 * 0.95);
    expect(small / big).toBeCloseTo(0.1, 1);
  });

  it('never goes below one point or above count', () => {
    expect(visibleLimits([0, 1e-6, 1e9], 500, 5)).toEqual([1, 1, 500]);
  });

  it('buckets nearby sizes together', () => {
    expect(visibleLimits([10_000], 2000, 5)).toEqual(visibleLimits([10_050], 2000, 5));
  });

  it('keeps small targets dense without a spacing', () => {
    // The previous behavior: the largest takes all, much smaller ones still two thirds.
    expect(visibleLimits([40_000, 400], 1000, 0)).toEqual([1000, 650]);
    expect(visibleLimits([40_000, 30_000], 1000, 0)).toEqual([1000, 850]);
  });
});

describe('outgrown', () => {
  const count = particleCount([40_000], 5, 0);

  it('holds through small changes either way', () => {
    expect(outgrown([40_000], count, 5)).toBe(false);
    expect(outgrown([48_000], count, 5)).toBe(false);
    expect(outgrown([20_000], count, 5)).toBe(false);
  });

  it('asks for more particles when a target grows past them', () => {
    expect(outgrown([60_000], count, 5)).toBe(true);
    expect(outgrown([1e9], MAX_PARTICLES, 5)).toBe(false);
  });

  it('asks for fewer when most would stay hidden', () => {
    expect(outgrown([12_000], count, 5)).toBe(true);
  });

  it('never applies without a spacing or a measured target', () => {
    expect(outgrown([1e9], 10, 0)).toBe(false);
    expect(outgrown([0], 10, 5)).toBe(false);
  });
});
