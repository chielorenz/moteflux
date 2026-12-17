/** `value` limited to [min, max]. */
export const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);

/** Hermite ease from 0 at `start` to 1 at `end`, like GLSL's smoothstep. */
export function smoothstep(start: number, end: number, value: number): number {
  const ratio = clamp((value - start) / (end - start), 0, 1);
  return ratio * ratio * (3 - 2 * ratio);
}
