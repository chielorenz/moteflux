/** Maps linear progress (0…1) to eased progress; values may leave 0…1 to overshoot. */
export type EasingFunction = (t: number) => number;
