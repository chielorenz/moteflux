import type { EasingFunction } from '../core/easing';
import { clamp } from '../core/math';

/** Any CSS timing function (`'ease-out'`, `'cubic-bezier(…)'`, `'steps(…)'`, `'linear(…)'`, …) or a function. */
export type Easing = string | EasingFunction;

/** Starts at once and settles gently. */
export const DEFAULT_EASING = 'cubic-bezier(0.25, 1, 0.5, 1)';

/** Samples per curve: every particle evaluates it on every frame, so it is read from a table. */
const SAMPLES = 1024;
const curves = new Map<string, EasingFunction | null>();

/**
 * The function of an easing, or null when the browser does not know the timing function. Strings
 * are computed by the browser (Web Animations), so they match its CSS exactly, and sampled once.
 */
export function resolveEasing(easing: Easing): EasingFunction | null {
  if (typeof easing === 'function') return easing;
  const key = easing.trim();
  if (curves.has(key)) return curves.get(key)!;
  let curve: EasingFunction | null = null;
  try {
    const effect = new KeyframeEffect(null, null, { duration: SAMPLES, easing: key, fill: 'both' });
    const animation = new Animation(effect, null);
    const table = new Float64Array(SAMPLES + 1);
    for (let index = 0; index <= SAMPLES; index++) {
      animation.currentTime = index;
      table[index] = effect.getComputedTiming().progress ?? index / SAMPLES;
    }
    curve = t => {
      const position = clamp(t, 0, 1) * SAMPLES;
      const index = Math.min(SAMPLES - 1, Math.floor(position));
      return table[index] + (table[index + 1] - table[index]) * (position - index);
    };
  } catch {
    // An unknown timing function throws a TypeError.
  }
  curves.set(key, curve);
  return curve;
}
