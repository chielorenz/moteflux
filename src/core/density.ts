import { clamp } from './math';

/** Spare particles a group allocates beyond its largest target, so growing a little does not rebuild it. */
export const HEADROOM = 1.25;
/** Most particles a group gets from a spacing; past it every target of the group gets sparser. */
export const MAX_PARTICLES = 16384;
/** With `count` alone, the smallest share of the particles a small target keeps visible. */
const MIN_SHARE = 0.67;

/** Points of a target with `area` CSS px² of ink, one per spacing². */
const pointsFor = (area: number, spacing: number) => area / (spacing * spacing);

/**
 * Particles of a group: with a spacing, enough for its largest target (CSS px² of ink in
 * `areas`) plus headroom, at most MAX_PARTICLES; otherwise `count`.
 */
export function particleCount(areas: readonly number[], spacing: number, count: number): number {
  const largest = Math.max(0, ...areas);
  if (!(spacing > 0) || !largest) return count;
  return clamp(Math.ceil(pointsFor(largest, spacing) * HEADROOM), 1, MAX_PARTICLES);
}

/**
 * Whether a group of `current` particles built for a spacing no longer fits its targets:
 * the largest one needs more than it has (below MAX_PARTICLES), or under half of them.
 */
export function outgrown(areas: readonly number[], current: number, spacing: number): boolean {
  if (!(spacing > 0)) return false;
  const largest = Math.max(0, ...areas);
  if (!largest) return false;
  return (pointsFor(largest, spacing) > current && current < MAX_PARTICLES)
    || particleCount(areas, spacing, current) < current / 2;
}

/**
 * Visible points of each target out of `count` particles; the others hide on visible ones.
 * With a spacing every target has the same density (lower for all if `count` is short);
 * without one the largest target takes every particle and smaller ones a flattened share.
 * Limits are bucketed so small resizes do not resample.
 */
export function visibleLimits(areas: readonly number[], count: number, spacing: number): number[] {
  const largest = Math.max(1, ...areas);
  if (spacing > 0) {
    // About 4% steps.
    const bucket = (value: number) => (value > 0 ? 2 ** (Math.round(Math.log2(value) * 16) / 16) : 0);
    // Short of particles, the largest target takes them all and the others their share of it.
    const short = pointsFor(largest, spacing) > count;
    return areas.map(area => {
      const wanted = short ? count * bucket(area / largest) : bucket(pointsFor(area, spacing));
      return clamp(Math.round(wanted), 1, count);
    });
  }
  return areas.map(area => {
    const share = clamp((area / largest) ** 0.7 + 0.03, MIN_SHARE, 1);
    return Math.max(1, Math.round(count * Math.round(share * 20) / 20));
  });
}
