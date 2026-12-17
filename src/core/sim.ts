import type { EasingFunction } from './easing';
import { clamp as bound } from './math';
import type { PointSet } from './points';
import { createRandom } from './random';

/**
 * Units: the stage is 2 units wide (x from -1 to 1), y points down and uses the same
 * unit, so distances are isotropic. Rates are per second.
 */
export interface Physics {
  /** Pull toward the path; 0 turns the spring (and the pointer) off, so particles follow it exactly. */
  spring: number;
  /** How much the spring overshoots, 0…0.9; at 0 it never does. */
  bounce: number;
  /** Largest sideways bow of a path in stage units; each particle bows between 35% and 100% of it. */
  drift: number;
  /** Spread of departures and arrivals; 0 moves every particle together. 0…2. */
  stagger: number;
  /** Curve of each particle along its path. */
  easing: EasingFunction;
}

export interface Sim {
  readonly count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  opacity: Float32Array;
  release: Float32Array;
  arrival: Float32Array;
  springScale: Float32Array;
  releaseMix: Float32Array;
  arrivalMix: Float32Array;
  driftMix: Float32Array;
  dirX: Float32Array;
  dirY: Float32Array;
  baseOpacity: Float32Array;
  variation: Float32Array;
  springRate: Float32Array;
  drag: Float32Array;
  driftX: Float32Array;
  driftY: Float32Array;
  damping: number;
  rigid: boolean;
  easing: EasingFunction;
  initialized: boolean;
  /** Results of the last step. */
  moving: boolean;
  solidReady: boolean;
  pointerTouchesTarget: boolean;
}

/**
 * State of `count` particles. Each gets seeded random traits (spring scale, drift direction,
 * stagger, opacity, `variation` for the renderer); call `configureSim()` before stepping.
 */
export function createSim(count: number): Sim {
  const random = createRandom(9241);
  const array = () => new Float32Array(count);
  const sim: Sim = {
    count,
    x: array(), y: array(), vx: array(), vy: array(), opacity: array(),
    release: array(), arrival: array(), springScale: array(), driftMix: array(),
    releaseMix: array(), arrivalMix: array(),
    dirX: array(), dirY: array(), baseOpacity: array(), variation: array(),
    springRate: array(), drag: array(), driftX: array(), driftY: array(),
    damping: 2, rigid: false, easing: t => t, initialized: false, moving: false, solidReady: false, pointerTouchesTarget: false,
  };
  for (let index = 0; index < count; index++) {
    const angle = random() * 2 * Math.PI;
    sim.springScale[index] = 1 / (0.85 + random() * 0.55);
    sim.driftMix[index] = random();
    sim.releaseMix[index] = random();
    sim.arrivalMix[index] = random();
    sim.dirX[index] = Math.cos(angle);
    sim.dirY[index] = Math.sin(angle);
    sim.baseOpacity[index] = 0.88 + random() * 0.1;
  }
  for (let index = 0; index < count; index++) sim.variation[index] = random();
  return sim;
}

/** Applies physics to every particle; cheap enough to call whenever options change. */
export function configureSim(sim: Sim, physics: Physics): void {
  const maxDrift = Math.max(0, physics.drift);
  const minDrift = maxDrift * 0.35;
  const stagger = bound(physics.stagger, 0, 2);
  // Damping ratio: 2 is critical.
  sim.damping = 2 * (1 - bound(physics.bounce, 0, 0.9));
  sim.rigid = physics.spring <= 0;
  sim.easing = physics.easing;
  for (let index = 0; index < sim.count; index++) {
    const drift = minDrift + sim.driftMix[index] * (maxDrift - minDrift);
    const rate = Math.max(0, physics.spring) * sim.springScale[index];
    sim.release[index] = sim.releaseMix[index] * 0.23 * stagger;
    sim.arrival[index] = 1 - (1 - sim.arrivalMix[index]) * 0.2 * stagger;
    sim.springRate[index] = rate;
    sim.drag[index] = sim.damping * Math.sqrt(rate);
    sim.driftX[index] = sim.dirX[index] * drift;
    sim.driftY[index] = sim.dirY[index] * drift;
  }
}

/** Where a shape sits on the stage. */
export interface Placement {
  points: PointSet;
  /** Center in stage units. */
  x: number;
  y: number;
  /** Stage units per shape unit (the shape width on stage). */
  scale: number;
}

/** Start and end of every particle for the current pair of shapes, in stage units. */
export interface Track {
  readonly count: number;
  sx: Float32Array;
  sy: Float32Array;
  ex: Float32Array;
  ey: Float32Array;
  /** [r, g, b, a] at the start and the end. */
  sc: Float32Array;
  ec: Float32Array;
}

/** Start and end buffers for `count` particles; fill them with `fillTrack()`. */
export function createTrack(count: number): Track {
  return {
    count,
    sx: new Float32Array(count), sy: new Float32Array(count),
    ex: new Float32Array(count), ey: new Float32Array(count),
    sc: new Float32Array(count * 4), ec: new Float32Array(count * 4),
  };
}

function place(xs: Float32Array, ys: Float32Array, colors: Float32Array, placement: Placement, slot: Uint32Array | null) {
  const { points, x, y, scale } = placement;
  for (let index = 0; index < xs.length; index++) {
    const point = slot ? slot[index] : index;
    xs[index] = x + points.pos[point * 2] * scale;
    ys[index] = y + points.pos[point * 2 + 1] * scale;
    colors[index * 4] = points.color[point * 4];
    colors[index * 4 + 1] = points.color[point * 4 + 1];
    colors[index * 4 + 2] = points.color[point * 4 + 2];
    colors[index * 4 + 3] = points.color[point * 4 + 3];
  }
}

/** `fromSlot[i]` / `toSlot[i]` give the point of each shape assigned to particle i. */
export function fillTrack(
  track: Track,
  from: Placement, fromSlot: Uint32Array | null,
  to: Placement, toSlot: Uint32Array | null,
): void {
  place(track.sx, track.sy, track.sc, from, fromSlot);
  place(track.ex, track.ey, track.ec, to, toSlot);
}

/** A solid circle, in stage units, that moved from (fromX, fromY) to (x, y) during this frame. */
export interface Obstacle {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  radius: number;
}

/** Per-frame input. Reuse one object to keep the step allocation free. */
export interface StepInput {
  /** 0 at the start shape, 1 at the end shape. */
  progress: number;
  /** Seconds since the last step. */
  dt: number;
  /** Shift applied to every particle before the step, to carry a formed shape with its element. */
  offsetX: number;
  offsetY: number;
  /** Pointer segment from (fromX, fromY) to (toX, toY) during this frame. */
  pointer: boolean;
  pointerX: number;
  pointerY: number;
  pointerFromX: number;
  pointerFromY: number;
  pointerRadius: number;
  pointerForce: number;
  /** Particles cannot enter these. */
  obstacles: readonly Obstacle[];
  /** A particle within this distance of its target, and slower than it, has settled. */
  tolerance: number;
  /** Count how many points are close enough for a solid crossfade. */
  solid: boolean;
  solidTolerance: number;
}

/** A step input with neutral defaults: no pointer, no obstacles, no offset. */
export function createStepInput(): StepInput {
  return {
    progress: 0, dt: 1 / 60, offsetX: 0, offsetY: 0,
    pointer: false, pointerX: 0, pointerY: 0, pointerFromX: 0, pointerFromY: 0,
    pointerRadius: 0.2, pointerForce: 88,
    obstacles: [],
    tolerance: 0.001, solid: false, solidTolerance: 0.01,
  };
}

/** Floats per particle in the render buffer: x, y, opacity, r, g, b. */
export const STRIDE = 6;

/** Sideways sweep of a moving pointer, relative to its push. */
const POINTER_SWEEP = 0.65;

/** How far along its path a particle is at `progress`: its own stretch of the morph, eased. */
export function blendAt(sim: Sim, index: number, progress: number): number {
  const release = sim.release[index];
  const local = bound((progress - release) / (sim.arrival[index] - release), 0, 1);
  // The ends are exact whatever the curve returns, so shapes always form.
  if (local <= 0 || local >= 1) return local;
  const eased = sim.easing(local);
  return Number.isFinite(eased) ? eased : local;
}

/**
 * Advances every particle one step along its path, under spring, drag and pointer
 * forces, and writes [x, y, opacity, r, g, b] into `out`.
 */
export function step(sim: Sim, track: Track, input: StepInput, out: Float32Array): void {
  const {
    progress, dt, offsetX, offsetY,
    pointerX, pointerY, pointerFromX, pointerFromY, pointerRadius, pointerForce,
    obstacles, tolerance, solid, solidTolerance,
  } = input;
  const { x: xs, y: ys, vx: vxs, vy: vys, opacity: opacities, springRate, drag, driftX: driftXs, driftY: driftYs } = sim;
  const { sx, sy, ex, ey, sc, ec } = track;
  const { initialized, rigid } = sim;
  const pointer = input.pointer && !rigid;
  const travelX = pointer ? pointerX - pointerFromX : 0;
  const travelY = pointer ? pointerY - pointerFromY : 0;
  const travelSquared = travelX * travelX + travelY * travelY;
  const travelDistance = Math.sqrt(travelSquared);
  const sweepStrength = Math.min(pointerForce * POINTER_SWEEP, 9 * travelDistance / Math.max(dt, 0.008));
  const sweepScale = sweepStrength / (travelDistance || 1);
  const radiusSquared = pointerRadius * pointerRadius;
  const fade = 1 - Math.exp(-13 * dt);
  const preventsOvershoot = sim.damping >= 2;
  const inverseDt = dt > 0 ? 1 / dt : 0;
  let moving = false;
  let solidPoints = 0;
  let alignedPoints = 0;
  let pointerTouchesTarget = false;

  for (let index = 0, o = 0; index < sim.count; index++, o += STRIDE) {
    const blend = blendAt(sim, index, progress);
    // Overshooting curves move past the target, but colors and the path's bow stay in range.
    const mix = blend < 0 ? 0 : blend > 1 ? 1 : blend;
    const flight = 4 * mix * (1 - mix);
    const startX = sx[index];
    const startY = sy[index];
    const spanX = ex[index] - startX;
    const spanY = ey[index] - startY;
    const targetX = startX + spanX * blend + flight * driftXs[index];
    const targetY = startY + spanY * blend + flight * driftYs[index];

    let x = initialized ? xs[index] + offsetX : targetX;
    let y = initialized ? ys[index] + offsetY : targetY;
    let ax = (targetX - x) * springRate[index];
    let ay = (targetY - y) * springRate[index];
    const c = index * 4;
    const visibility = sc[c + 3] + (ec[c + 3] - sc[c + 3]) * mix;
    const targetOpacity = sim.baseOpacity[index] * visibility;
    const isSolidPoint = solid && targetOpacity > 0;
    let pushed = false;

    if (pointer) {
      const dx = x - pointerFromX;
      const dy = y - pointerFromY;
      let along = travelSquared > 0 ? (dx * travelX + dy * travelY) / travelSquared : 0;
      along = along < 0 ? 0 : along > 1 ? 1 : along;
      const awayX = dx - travelX * along;
      const awayY = dy - travelY * along;
      const distanceSquared = awayX * awayX + awayY * awayY;
      if (distanceSquared < radiusSquared) {
        pushed = true;
        if (isSolidPoint) pointerTouchesTarget = true;
        const distance = Math.sqrt(distanceSquared);
        const falloff = 1 - distance / pointerRadius;
        const push = pointerForce * falloff * (0.35 + 0.65 * falloff);
        const sweep = sweepScale * falloff;
        const unitX = distance > 0.001 ? awayX / distance : sim.dirX[index];
        const unitY = distance > 0.001 ? awayY / distance : sim.dirY[index];
        ax += push * unitX + sweep * travelX;
        ay += push * unitY + sweep * travelY;
      }
    }

    const damping = 1 / (1 + drag[index] * dt);
    let vx = (vxs[index] + ax * dt) * damping;
    let vy = (vys[index] + ay * dt) * damping;
    if (preventsOvershoot && !pushed && dt > 0) {
      // Momentum may neither carry a point past its target nor pull it away.
      const limitX = (targetX - x) * inverseDt;
      const limitY = (targetY - y) * inverseDt;
      vx = limitX < 0 ? (vx < limitX ? limitX : vx > 0 ? 0 : vx) : (vx > limitX ? limitX : vx < 0 ? 0 : vx);
      vy = limitY < 0 ? (vy < limitY ? limitY : vy > 0 ? 0 : vy) : (vy > limitY ? limitY : vy < 0 ? 0 : vy);
    }
    x += vx * dt;
    y += vy * dt;
    if (rigid) {
      x = targetX;
      y = targetY;
      vx = 0;
      vy = 0;
    }
    let blocked = false;
    for (let i = 0; i < obstacles.length; i++) {
      const obstacle = obstacles[i];
      const { fromX, fromY, radius } = obstacle;
      const sweptX = obstacle.x - fromX;
      const sweptY = obstacle.y - fromY;
      const swept = sweptX * sweptX + sweptY * sweptY;
      // Closest point of the path it swept, so a fast obstacle cannot jump over a particle.
      const along = swept > 0 ? bound(((x - fromX) * sweptX + (y - fromY) * sweptY) / swept, 0, 1) : 0;
      const awayX = x - fromX - sweptX * along;
      const awayY = y - fromY - sweptY * along;
      const distance = Math.sqrt(awayX * awayX + awayY * awayY);
      if (distance >= radius) continue;
      blocked = true;
      const normalX = distance > 1e-6 ? awayX / distance : sim.dirX[index];
      const normalY = distance > 1e-6 ? awayY / distance : sim.dirY[index];
      x += normalX * (radius - distance);
      y += normalY * (radius - distance);
      // Collision with a moving wall: lose the velocity into it, bouncing a little on hard hits.
      const wallX = bound(sweptX * inverseDt, -6, 6);
      const wallY = bound(sweptY * inverseDt, -6, 6);
      const closing = (vx - wallX) * normalX + (vy - wallY) * normalY;
      if (closing < 0) {
        const impulse = (closing < -0.3 ? 1.25 : 1) * closing;
        vx -= impulse * normalX;
        vy -= impulse * normalY;
      }
    }
    const errorX = x - targetX;
    const errorY = y - targetY;
    if (blocked || pushed) {
      // Resting against an obstacle, or held aside by a still pointer, counts as settled.
      if (Math.abs(vx) + Math.abs(vy) > 20 * tolerance) moving = true;
    } else if (Math.abs(errorX) + Math.abs(errorY) + 0.1 * (Math.abs(vx) + Math.abs(vy)) > tolerance) {
      moving = true;
    } else {
      x = targetX;
      y = targetY;
      vx = 0;
      vy = 0;
    }
    xs[index] = x;
    ys[index] = y;
    vxs[index] = vx;
    vys[index] = vy;

    let opacity = opacities[index];
    if (!initialized || Math.abs(targetOpacity - opacity) < 0.002) {
      opacity = targetOpacity;
    } else {
      opacity += (targetOpacity - opacity) * fade;
      moving = true;
    }
    opacities[index] = opacity;

    if (isSolidPoint) {
      solidPoints++;
      const error = Math.sqrt(errorX * errorX + errorY * errorY) + 0.035 * Math.sqrt(vx * vx + vy * vy);
      if (error <= solidTolerance && opacity >= 0.85 * targetOpacity) alignedPoints++;
      for (let i = 0; i < obstacles.length; i++) {
        const tx = targetX - obstacles[i].x;
        const ty = targetY - obstacles[i].y;
        // Covering the shape keeps the real element hidden, like the pointer does.
        if (tx * tx + ty * ty < obstacles[i].radius ** 2) pointerTouchesTarget = true;
      }
      if (pointer) {
        const tx = targetX - pointerX;
        const ty = targetY - pointerY;
        if (tx * tx + ty * ty < radiusSquared) pointerTouchesTarget = true;
      }
    }

    out[o] = x;
    out[o + 1] = y;
    out[o + 2] = opacity;
    out[o + 3] = sc[c] + (ec[c] - sc[c]) * mix;
    out[o + 4] = sc[c + 1] + (ec[c + 1] - sc[c + 1]) * mix;
    out[o + 5] = sc[c + 2] + (ec[c + 2] - sc[c + 2]) * mix;
  }

  sim.initialized = true;
  sim.moving = moving;
  sim.solidReady = solidPoints > 0 && alignedPoints >= solidPoints * 0.95;
  sim.pointerTouchesTarget = pointerTouchesTarget;
}
