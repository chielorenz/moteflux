import { describe, expect, it } from 'vitest';
import { createPointSet } from '../src/core/points';
import {
  configureSim, createSim, createStepInput, createTrack, fillTrack, STRIDE, step, type Physics,
} from '../src/core/sim';
import { easeOut } from './helpers';

const count = 256;
const physics: Physics = { spring: 100, bounce: 0, drift: 0.06, stagger: 0.6, easing: easeOut };

function line(y: number) {
  const set = createPointSet(count);
  for (let index = 0; index < count; index++) {
    set.pos[index * 2] = index / count - 0.5;
    set.pos[index * 2 + 1] = y;
    set.color.set([1, 1, 1, 1], index * 4);
  }
  return set;
}

function setup(bounce = 0) {
  const sim = createSim(count);
  configureSim(sim, { ...physics, bounce });
  const track = createTrack(count);
  fillTrack(track, { points: line(0), x: 0, y: 0, scale: 1 }, null, { points: line(0.5), x: 0, y: 0, scale: 1 }, null);
  const input = createStepInput();
  const out = new Float32Array(count * STRIDE);
  return { sim, track, input, out };
}

describe('step', () => {
  it('starts on the opening shape', () => {
    const { sim, track, input, out } = setup();
    step(sim, track, input, out);
    expect(sim.y[0]).toBe(0);
    expect(sim.moving).toBe(false);
  });

  it('settles exactly on the target without overshoot at bounce 0', () => {
    const { sim, track, input, out } = setup();
    step(sim, track, input, out);
    input.progress = 1;
    let frames = 0;
    do {
      step(sim, track, input, out);
      for (let index = 0; index < count; index++) expect(sim.y[index]).toBeLessThanOrEqual(0.5);
    } while (sim.moving && ++frames < 600);
    expect(frames).toBeLessThan(120);
    for (let index = 0; index < count; index++) expect(sim.y[index]).toBe(0.5);
    expect(out[1]).toBe(0.5);
  });

  it('overshoots with bounce', () => {
    const { sim, track, input, out } = setup(0.7);
    step(sim, track, input, out);
    input.progress = 1;
    let peak = 0;
    for (let frame = 0; frame < 200; frame++) {
      step(sim, track, input, out);
      peak = Math.max(peak, ...sim.y);
    }
    expect(peak).toBeGreaterThan(0.5);
  });

  it('ignores a pointer out of reach and pushes a near one', () => {
    const { sim, track, input, out } = setup();
    step(sim, track, input, out);
    Object.assign(input, { pointer: true, pointerX: 5, pointerY: 5, pointerFromX: 5, pointerFromY: 5, pointerRadius: 0.1 });
    step(sim, track, input, out);
    expect(sim.moving).toBe(false);
    Object.assign(input, { pointerX: 0, pointerY: 0.01, pointerFromX: 0, pointerFromY: 0.01 });
    step(sim, track, input, out);
    expect(sim.moving).toBe(true);
  });

  it('reports a solid shape once aligned', () => {
    const { sim, track, input, out } = setup();
    input.solid = true;
    step(sim, track, input, out);
    expect(sim.solidReady).toBe(true);
    input.progress = 0.5;
    step(sim, track, input, out);
    step(sim, track, input, out);
    expect(sim.solidReady).toBe(false);
  });

  it('follows the easing exactly without spring, stagger or drift', () => {
    const { sim, track, input, out } = setup();
    const rigid: Physics = { spring: 0, bounce: 0, drift: 0, stagger: 0, easing: t => t * t };
    configureSim(sim, rigid);
    step(sim, track, input, out);
    input.progress = 0.5;
    step(sim, track, input, out);
    expect(sim.y[0]).toBeCloseTo(0.125);
    expect(sim.moving).toBe(false);
  });

  it('forms the shapes exactly even with a curve that does not end at 0 and 1', () => {
    const { sim, track, input, out } = setup();
    configureSim(sim, { ...physics, spring: 0, easing: () => NaN });
    step(sim, track, input, out);
    expect(sim.y[0]).toBe(0);
    configureSim(sim, { ...physics, spring: 0, easing: () => 0.3 });
    input.progress = 1;
    step(sim, track, input, out);
    expect(sim.y[0]).toBe(0.5);
  });

  it('keeps particles out of an obstacle, still or moving', () => {
    const { sim, track, input, out } = setup();
    step(sim, track, input, out);
    const obstacle = { x: 0, y: 0.25, fromX: 0, fromY: 0.25, radius: 0.1 };
    input.obstacles = [obstacle];
    const inside = () => Array.from(sim.x).filter((x, i) => Math.hypot(x - obstacle.x, sim.y[i] - obstacle.y) < obstacle.radius - 1e-4).length;
    for (let frame = 1; frame <= 200; frame++) {
      input.progress = Math.min(1, frame / 40);
      obstacle.fromX = obstacle.x;
      obstacle.x = frame < 100 ? 0 : Math.sin(frame / 10) * 0.3;
      step(sim, track, input, out);
      expect(inside()).toBe(0);
    }
  });

  it('writes position, opacity and color into the render buffer', () => {
    const { sim, track, input, out } = setup();
    track.ec.fill(0);
    input.progress = 1;
    step(sim, track, input, out);
    expect(STRIDE).toBe(6);
    expect(Array.from(out.subarray(3, 6))).toEqual([0, 0, 0]);
    expect(out[STRIDE + 1]).toBe(sim.y[1]);
  });

  it('lets a still pointer hold particles aside without keeping the loop awake', () => {
    const { sim, track, input, out } = setup();
    step(sim, track, input, out);
    Object.assign(input, { pointer: true, pointerX: 0, pointerY: 0.01, pointerFromX: 0, pointerFromY: 0.01, pointerRadius: 0.1 });
    let frames = 0;
    do step(sim, track, input, out); while (sim.moving && ++frames < 600);
    expect(frames).toBeLessThan(600);
    expect(Math.min(...Array.from(sim.y).map(Math.abs).filter((_, i) => Math.abs(sim.x[i]) < 0.02))).toBeGreaterThan(0.01);
  });
});
