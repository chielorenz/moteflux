import { clamp } from './math';

export interface Segment {
  start: number;
  end: number;
}

/** Index whose snap zone contains `value`, or -1 outside every zone. */
export function snapIndex(value: number, last: number, radius: number): number {
  const bounded = clamp(value, 0, last);
  const index = Math.round(bounded);
  return Math.abs(bounded - index) <= radius ? index : -1;
}

/**
 * Scroll ranges for the transitions between consecutive elements. `tops` are the
 * document offsets of every element; a transition ends when the next element
 * reaches `anchor` pixels from the top of the viewport and starts after a `hold`.
 */
export function scrollSegments(tops: readonly number[], anchor: number, hold: number, maxScroll: number): Segment[] {
  if (tops.length < 2) return [];
  const distance = Math.max(1, tops[tops.length - 1] - anchor);
  // Keep every transition reachable when the page ends before the last element reaches the anchor.
  const scale = Math.min(1, maxScroll / distance);
  let lastEnd = Math.max(0, (tops[0] - anchor) * scale);
  const segments: Segment[] = [];
  for (let index = 1; index < tops.length; index++) {
    const end = Math.max(lastEnd, (tops[index] - anchor) * scale);
    const start = lastEnd + Math.min(hold, (end - lastEnd) * 0.28);
    segments.push({ start, end });
    lastEnd = end;
  }
  return segments;
}

/** Even scroll ranges for `count` states sharing a pinned (sticky) stage, from scroll `start` to `end`. */
export function pinnedSegments(count: number, start: number, end: number): Segment[] {
  const length = Math.max(1, end - start) / Math.max(1, count - 1);
  return Array.from({ length: Math.max(0, count - 1) }, (_, index) => ({
    start: start + index * length,
    end: start + (index + 1) * length,
  }));
}

/** Continuous progress (0…segments.length) for a scroll position. */
export function scrollProgress(segments: readonly Segment[], position: number): number {
  for (let index = 0; index < segments.length; index++) {
    const { start, end } = segments[index];
    if (position < end - 0.5) return index + Math.max(0, (position - start) / Math.max(1, end - start));
  }
  return segments.length;
}
