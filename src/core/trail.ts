import { blendAt, STRIDE, type Sim, type Track } from './sim';

/** Past positions each particle remembers: enough for a smooth curve, whatever the duration. */
const SAMPLES = 10;
/** Vertices of one ribbon: two per point (the head and the samples), plus one at each end to part the strips. */
const RIBBON = (SAMPLES + 1) * 2 + 2;
/** 32-bit words per vertex: x, y, side (-1…1 across the ribbon) and color as four bytes. */
export const TRAIL_STRIDE = 4;

/** Where the particles of a sim have just been. */
export interface Trail {
  sim: Sim;
  /** Ring of samples: `count` positions for each. */
  x: Float32Array;
  y: Float32Array;
  /** Time of each sample, in ms. */
  times: Float64Array;
  newest: number;
  /** When the particles last moved: the trail is gone a duration later. */
  movedAt: number;
  /** One triangle strip for all the ribbons. */
  vertices: Float32Array;
  bytes: Uint8Array;
}

export function createTrail(sim: Sim): Trail {
  const vertices = new Float32Array(sim.count * RIBBON * TRAIL_STRIDE);
  return {
    sim, x: new Float32Array(sim.count * SAMPLES), y: new Float32Array(sim.count * SAMPLES),
    times: new Float64Array(SAMPLES).fill(-Infinity), newest: 0, movedAt: -Infinity,
    vertices, bytes: new Uint8Array(vertices.buffer),
  };
}

/** Remembers the positions of a step; the page may have carried the particles by an offset meanwhile. */
export function recordTrail(trail: Trail, now: number, duration: number, offsetX: number, offsetY: number) {
  const { sim, x, y, times } = trail;
  if (offsetX || offsetY) {
    for (let index = 0; index < x.length; index++) {
      x[index] += offsetX;
      y[index] += offsetY;
    }
  }
  if (sim.moving) trail.movedAt = now;
  if (now - times[trail.newest] < duration / SAMPLES) return;
  trail.newest = (trail.newest + 1) % SAMPLES;
  times[trail.newest] = now;
  x.set(sim.x, trail.newest * sim.count);
  y.set(sim.y, trail.newest * sim.count);
}

// The ribbon being laid, from the head: reused, so drawing allocates nothing.
const pointX = new Float32Array(SAMPLES + 1);
const pointY = new Float32Array(SAMPLES + 1);
/** Strength of each point, 0…1: how wide and how opaque. */
const life = new Float32Array(SAMPLES + 1);

/** Whether a particle is among the `share` (0…1) that leave a trail: scattered, and always the same ones. */
export function leavesTrail(index: number, share: number): boolean {
  let hash = Math.imul(index + 1, 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32 < share;
}

/** Adds the ribbon through points 0…`last` in the color at `o` of `particles`. Returns the next free vertex. */
function layRibbon(trail: Trail, vertex: number, last: number, particles: Float32Array, o: number, width: number): number {
  const { vertices, bytes } = trail;
  const put = (x: number, y: number, side: number, alpha: number) => {
    const at = vertex++ * TRAIL_STRIDE;
    vertices[at] = x;
    vertices[at + 1] = y;
    vertices[at + 2] = side;
    for (let channel = 0; channel < 3; channel++) bytes[at * 4 + 12 + channel] = particles[o + 3 + channel] * 255;
    bytes[at * 4 + 15] = alpha * 255;
  };
  let normalX = 0;
  let normalY = 0;
  for (let point = 0; point <= last; point++) {
    const ahead = Math.max(0, point - 1);
    const behind = Math.min(last, point + 1);
    const alongX = pointX[ahead] - pointX[behind];
    const alongY = pointY[ahead] - pointY[behind];
    const along = Math.sqrt(alongX * alongX + alongY * alongY);
    if (along > 1e-7) {
      normalX = -alongY / along;
      normalY = alongX / along;
    }
    const half = width / 2 * life[point];
    const alpha = Math.min(1, particles[o + 2]) * life[point] * life[point];
    const leftX = pointX[point] + normalX * half;
    const leftY = pointY[point] + normalY * half;
    const rightX = pointX[point] - normalX * half;
    const rightY = pointY[point] - normalY * half;
    // Doubled ends make empty triangles between one ribbon and the next.
    if (point === 0) put(leftX, leftY, -1, alpha);
    put(leftX, leftY, -1, alpha);
    put(rightX, rightY, 1, alpha);
    if (point === last) put(rightX, rightY, 1, alpha);
  }
  return vertex;
}

/**
 * Lays a ribbon behind the `share` of the particles that moved within `duration` ms, `width` wide at the head
 * (stage units), narrowing and fading with the age of each point. `particles` is what `step()`
 * wrote. Returns the vertices to draw.
 */
export function buildTrail(trail: Trail, particles: Float32Array, now: number, duration: number, width: number, share: number): number {
  const { sim: { count }, x, y, times, newest } = trail;
  life[0] = 1;
  // Samples young enough to show, from the newest.
  let last = 0;
  while (last < SAMPLES) {
    const left = 1 - (now - times[(newest - last + SAMPLES) % SAMPLES]) / duration;
    if (!(left > 0)) break;
    life[++last] = left;
  }
  let vertex = 0;
  if (!last) return vertex;
  for (let index = 0; index < count; index++) {
    const o = index * STRIDE;
    if (particles[o + 2] <= 0 || !leavesTrail(index, share)) continue;
    pointX[0] = particles[o];
    pointY[0] = particles[o + 1];
    let length = 0;
    for (let point = 1; point <= last; point++) {
      const at = ((newest - point + 1 + SAMPLES) % SAMPLES) * count + index;
      pointX[point] = x[at];
      pointY[point] = y[at];
      length += Math.abs(x[at] - pointX[point - 1]) + Math.abs(y[at] - pointY[point - 1]);
    }
    // Hidden under the particle itself.
    if (length >= width / 2) vertex = layRibbon(trail, vertex, last, particles, o, width);
  }
  return vertex;
}

/** Carries ribbons already laid along with the page. */
export function moveRibbons(trail: Trail, count: number, offsetX: number, offsetY: number) {
  for (let at = 0; at < count * TRAIL_STRIDE; at += TRAIL_STRIDE) {
    trail.vertices[at] += offsetX;
    trail.vertices[at + 1] += offsetY;
  }
}

/** How strong the start of a whole path is, next to the head; a shorter stretch fades to nothing. */
const PATH_START = 0.35;

/**
 * Lays the path of a `share` of the particles, from where the morph took each to where it is, or only
 * the last `length` (0…1) of the whole way. Nothing is remembered: the path follows from the morph,
 * so it shortens again as `progress` goes back.
 */
export function buildPaths(
  trail: Trail, track: Track, progress: number, particles: Float32Array, width: number, length: number, share: number,
): number {
  const { sim } = trail;
  if (length <= 0) return 0;
  const drop = (1 - (length < 1 ? 0 : PATH_START)) / length;
  let vertex = 0;
  for (let index = 0; index < sim.count; index++) {
    const o = index * STRIDE;
    if (particles[o + 2] <= 0 || !leavesTrail(index, share)) continue;
    const blend = blendAt(sim, index, progress);
    const mix = Math.min(1, Math.max(0, blend));
    const startX = track.sx[index];
    const startY = track.sy[index];
    const spanX = track.ex[index] - startX;
    const spanY = track.ey[index] - startY;
    // The spring trails behind the path and the pointer pushes off it: lean the path toward the particle.
    const flight = 4 * mix * (1 - mix);
    const leanX = particles[o] - (startX + spanX * mix + flight * sim.driftX[index]);
    const leanY = particles[o + 1] - (startY + spanY * mix + flight * sim.driftY[index]);
    const stretch = Math.min(length, mix);
    let extent = 0;
    for (let point = 0; point <= SAMPLES; point++) {
      const back = stretch * point / SAMPLES;
      const at = mix - back;
      const share = mix > 0 ? at / mix : 1 - point / SAMPLES;
      life[point] = 1 - drop * back;
      const bow = 4 * at * (1 - at);
      pointX[point] = startX + spanX * at + bow * sim.driftX[index] + leanX * share;
      pointY[point] = startY + spanY * at + bow * sim.driftY[index] + leanY * share;
      if (point) extent += Math.abs(pointX[point] - pointX[point - 1]) + Math.abs(pointY[point] - pointY[point - 1]);
    }
    if (extent >= width / 2) vertex = layRibbon(trail, vertex, SAMPLES, particles, o, width);
  }
  return vertex;
}
