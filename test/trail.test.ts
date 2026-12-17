import { describe, expect, it } from 'vitest';
import { createPointSet } from '../src/core/points';
import { configureSim, createSim, createStepInput, createTrack, fillTrack, STRIDE, step } from '../src/core/sim';
import { buildPaths, buildTrail, createTrail, leavesTrail, recordTrail, TRAIL_STRIDE } from '../src/core/trail';

const count = 500;
const WIDTH = 0.01;
/** Vertices of one ribbon. */
const RIBBON = 24;

/** Particles on a line at y = 0 that travel to y = 0.5, without a spring. */
function setup() {
  const line = (y: number) => {
    const set = createPointSet(count);
    for (let index = 0; index < count; index++) {
      set.pos[index * 2] = index / count - 0.5;
      set.pos[index * 2 + 1] = y;
      set.color.set([1, 0.5, 0, 1], index * 4);
    }
    return { points: set, x: 0, y: 0, scale: 1 };
  };
  const sim = createSim(count);
  configureSim(sim, { spring: 0, bounce: 0, drift: 0, stagger: 0, easing: t => t });
  const track = createTrack(count);
  fillTrack(track, line(0), null, line(0.5), null);
  const input = createStepInput();
  const out = new Float32Array(count * STRIDE);
  const moveTo = (progress: number) => {
    input.progress = progress;
    step(sim, track, input, out);
  };
  moveTo(0);
  return { sim, track, out, trail: createTrail(sim), moveTo };
}

const rows = (vertices: Float32Array, vertex: number) => {
  const ys = Array.from({ length: vertex }, (_, index) => vertices[index * TRAIL_STRIDE + 1]);
  return [Math.min(...ys), Math.max(...ys)];
};

describe('leavesTrail', () => {
  it('picks about the share asked for, scattered, and adds to the same ones', () => {
    const picked = (share: number) => Array.from({ length: 4000 }, (_, index) => index).filter(index => leavesTrail(index, share));
    expect(picked(0)).toHaveLength(0);
    expect(picked(1)).toHaveLength(4000);
    expect(Math.abs(picked(0.3).length - 1200)).toBeLessThan(120);
    for (const part of [0, 1, 2, 3]) {
      const inPart = picked(0.3).filter(index => Math.floor(index / 1000) === part).length;
      expect(Math.abs(inPart - 300)).toBeLessThan(80);
    }
    const more = new Set(picked(0.5));
    expect(picked(0.3).every(index => more.has(index))).toBe(true);
  });
});

describe('buildPaths', () => {
  it('lays the way travelled so far, and shortens as progress goes back', () => {
    const { track, out, trail, moveTo } = setup();
    moveTo(0.8);
    const vertices = buildPaths(trail, track, 0.8, out, WIDTH, 1, 1);
    expect(vertices).toBe(count * RIBBON);
    const [from, to] = rows(trail.vertices, vertices);
    expect(from).toBeCloseTo(0);
    expect(to).toBeCloseTo(0.4);
    moveTo(0.2);
    expect(rows(trail.vertices, buildPaths(trail, track, 0.2, out, WIDTH, 1, 1))[1]).toBeCloseTo(0.1);
  });

  it('keeps only the last `length` of the way, for a `share` of the particles', () => {
    const { track, out, trail, moveTo } = setup();
    moveTo(0.8);
    expect(rows(trail.vertices, buildPaths(trail, track, 0.8, out, WIDTH, 0.4, 1))[0]).toBeCloseTo(0.2);
    expect(buildPaths(trail, track, 0.8, out, WIDTH, 0, 1)).toBe(0);
    expect(buildPaths(trail, track, 0.8, out, WIDTH, 1, 0)).toBe(0);
    const some = Array.from({ length: count }, (_, index) => index).filter(index => leavesTrail(index, 0.2)).length;
    expect(buildPaths(trail, track, 0.8, out, WIDTH, 1, 0.2)).toBe(some * RIBBON);
  });
});

describe('buildTrail', () => {
  it('follows where the particles were, and is gone a duration later', () => {
    const { out, trail, moveTo } = setup();
    for (let frame = 0; frame <= 10; frame++) {
      moveTo(frame / 20);
      recordTrail(trail, 1000 + frame * 16, 200, 0, 0);
    }
    const vertices = buildTrail(trail, out, 1160, 200, WIDTH, 1);
    expect(vertices).toBeGreaterThan(0);
    const [from, to] = rows(trail.vertices, vertices);
    expect(from).toBeLessThan(0.1);
    expect(to).toBeCloseTo(0.25);
    expect(buildTrail(trail, out, 1160, 200, WIDTH, 0)).toBe(0);
    expect(buildTrail(trail, out, 1400, 200, WIDTH, 1)).toBe(0);
  });

  it('moves with the page', () => {
    const { out, trail, moveTo } = setup();
    recordTrail(trail, 1000, 200, 0, 0);
    moveTo(0.5);
    const before = trail.y[trail.newest * count];
    recordTrail(trail, 1001, 200, 0, 0.1);
    expect(trail.y[trail.newest * count]).toBeCloseTo(before + 0.1);
    expect(buildTrail(trail, out, 1001, 200, WIDTH, 1)).toBeGreaterThan(0);
  });
});
