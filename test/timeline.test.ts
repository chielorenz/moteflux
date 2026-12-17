import { describe, expect, it } from 'vitest';
import { pinnedSegments, scrollProgress, scrollSegments, snapIndex } from '../src/core/timeline';

describe('timeline', () => {
  it('snaps inside the radius only', () => {
    expect(snapIndex(0.1, 2, 0.12)).toBe(0);
    expect(snapIndex(0.5, 2, 0.12)).toBe(-1);
    expect(snapIndex(1.9, 2, 0.12)).toBe(2);
    expect(snapIndex(2, 2, 0)).toBe(2);
  });

  it('handles one element', () => {
    expect(scrollSegments([100], 200, 100, 1000)).toEqual([]);
    expect(scrollProgress([], 500)).toBe(0);
  });

  it('maps scroll to progress across segments', () => {
    const segments = scrollSegments([0, 1000, 2000], 200, 100, 5000);
    expect(segments).toEqual([{ start: 100, end: 800 }, { start: 900, end: 1800 }]);
    expect(scrollProgress(segments, 0)).toBe(0);
    expect(scrollProgress(segments, 450)).toBe(0.5);
    expect(scrollProgress(segments, 850)).toBe(1);
    expect(scrollProgress(segments, 5000)).toBe(2);
  });

  it('compresses segments when the page is too short', () => {
    const segments = scrollSegments([0, 1000, 2000], 200, 100, 900);
    expect(segments.at(-1)!.end).toBeLessThanOrEqual(900);
    expect(scrollProgress(segments, 900)).toBe(2);
  });

  it('splits a pinned stage evenly', () => {
    expect(pinnedSegments(3, 100, 500)).toEqual([{ start: 100, end: 300 }, { start: 300, end: 500 }]);
    expect(pinnedSegments(1, 100, 500)).toEqual([]);
    expect(pinnedSegments(0, 100, 500)).toEqual([]);
  });
});
