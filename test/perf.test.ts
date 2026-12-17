import { describe, expect, it } from 'vitest';
import { matchPoints } from '../src/core/match';
import { grid } from '../src/core/patterns';
import { samplePoints, toInk } from '../src/core/sample';
import { configureSim, createSim, createStepInput, createTrack, fillTrack, STRIDE, step } from '../src/core/sim';
import { easeOut, letterL, ring } from './helpers';

/** Median milliseconds of `run` after a warm-up. */
function measure(run: () => void, samples: number, warmup = 50): number {
  for (let index = 0; index < warmup; index++) run();
  const times: number[] = [];
  for (let index = 0; index < samples; index++) {
    const start = performance.now();
    run();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(samples / 2)];
}

// Budgets from the plan, with 20% slack. Run with `pnpm perf`.
describe.runIf(process.env.PERF)('performance budgets', () => {
  it('step: 2400 particles ≤ 0.25 ms', () => {
    const count = 2400;
    const a = samplePoints(toInk(letterL()), count, count, grid, 1);
    const b = samplePoints(toInk(ring()), count, count, grid, 1);
    const sim = createSim(count);
    configureSim(sim, { spring: 100, bounce: 0.05, drift: 0.065, stagger: 0.6, easing: easeOut });
    const track = createTrack(count);
    fillTrack(track, { points: a, x: -0.4, y: 0.2, scale: 0.6 }, null, { points: b, x: 0.4, y: 0.5, scale: 0.6 }, matchPoints(a, b));
    const input = createStepInput();
    Object.assign(input, { pointer: true, pointerX: 0, pointerY: 0.3, pointerFromX: -0.05, pointerFromY: 0.3, pointerRadius: 0.2 });
    const out = new Float32Array(count * STRIDE);
    let progress = 0;
    const median = measure(() => {
      progress = (progress + 0.01) % 1;
      input.progress = progress;
      step(sim, track, input, out);
    }, 2000, 500);
    console.log(`step 2400: ${median.toFixed(3)} ms`);
    expect(median).toBeLessThan(0.25 * 1.2);
  });

  it('prepare: sample + match 1024 ≤ 8 ms', () => {
    const inkL = toInk(letterL());
    const inkRing = toInk(ring());
    const median = measure(() => {
      const a = samplePoints(inkL, 900, 1024, grid, 1);
      const b = samplePoints(inkRing, 900, 1024, grid, 1);
      matchPoints(a, b);
    }, 40, 5);
    console.log(`sample×2 + match 1024: ${median.toFixed(2)} ms`);
    expect(median).toBeLessThan(8 * 1.2);
  });
});
