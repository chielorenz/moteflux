/**
 * A fixed-size set of particles in shape space: x is relative to the shape width
 * (-0.5…0.5), y points down and uses the same unit. Hidden particles have alpha 0.
 * Invariant: `pos.length === count * 2` and `color.length === count * 4`.
 */
export interface PointSet {
  count: number;
  /** [x, y] per point. */
  pos: Float32Array;
  /** [r, g, b, a] per point, 0…1. Alpha 0 marks a hidden point. */
  color: Float32Array;
  /** Grid spacing in shape units, used to limit the idle sway of formed shapes. */
  spacing: number;
}

/** An empty set of `count` points (all at the origin, hidden). */
export function createPointSet(count: number, spacing = 0): PointSet {
  return { count, pos: new Float32Array(count * 2), color: new Float32Array(count * 4), spacing };
}
