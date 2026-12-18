import { outgrown, particleCount, visibleLimits } from '../core/density';
import { clamp, smoothstep } from '../core/math';
import { matchPoints } from '../core/match';
import { createPointSet, type PointSet } from '../core/points';
import type { PatternFunction } from '../core/patterns';
import { samplePoints } from '../core/sample';
import {
  configureSim, createSim, createStepInput, createTrack, fillTrack, step, STRIDE,
  type Obstacle, type Placement, type Sim, type StepInput, type Track,
} from '../core/sim';
import { pinnedSegments, scrollProgress, scrollSegments, snapIndex, type Segment } from '../core/timeline';
import { buildPaths, buildTrail, createTrail, moveRibbons, recordTrail, type Trail } from '../core/trail';
import type { Renderer } from '../render/webgl';
import { resolveEasing } from './easing';
import { defaults, type MorphOptions } from './options';
import {
  boxKey, drawText, rasterizeCanvas, rasterizeImage, rasterizeSvg, rasterizeText, SAMPLE_SIZE, type Raster,
} from './rasterize';
import { holdsStill, pinOf, type Pin } from './pin';
import { renderSprite, type ParticleSource } from './sprite';

/** An element of a group: any HTML or SVG element with `data-morph-group`. */
export type MorphElement = HTMLElement | SVGElement;

interface Member {
  element: MorphElement;
  raster: Raster | null;
  range: Range | null;
  points: PointSet | null;
  limit: number;
  /** Sample again on the next layout (new pattern). */
  resample: boolean;
  fontSize: number;
  /** Width of the element at the last layout: text only rewraps when it changes. */
  lastWidth: number;
  /** Rendered ink area in CSS px², for the density of small targets. */
  inkArea: number;
  documentTop: number;
  /** Current placement in stage units, plus the previous one to carry formed shapes. */
  place: Placement & { spacing: number };
  /** Measured center and half height in stage units, before keepInView. */
  rawX: number;
  rawY: number;
  halfHeight: number;
  previousX: number;
  previousY: number;
  placed: boolean;
  /** The fixed or sticky ancestor that can hold the element still while the page scrolls (see `pinOf()`). */
  pin: Pin | null;
  /** Whether that ancestor holds it still now, at the last measure. */
  pinned: boolean;
}

/** How hidden a member is between `top` and `bottom`: 0 while at least half of it shows, 1 once none does. */
function hiddenShare({ rawY, halfHeight }: Member, top: number, bottom: number): number {
  const height = Math.max(2 * halfHeight, 1e-6);
  const shown = clamp(Math.min(rawY + halfHeight, bottom) - Math.max(rawY - halfHeight, top), 0, height);
  return smoothstep(0.5, 1, 1 - shown / height);
}


/** Pointer state shared by all groups, in CSS pixels. */
export interface PointerState {
  x: number;
  y: number;
  /** Animation time of the last move, in milliseconds. */
  movedAt: number;
  inside: boolean;
}

/** A solid circle on the page, in CSS pixels, with its position on the previous frame. */
export interface ObstacleState {
  element: Element;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  radius: number;
}

type Listener = (value: number) => void;
export type GroupEvent = 'progress' | 'change' | 'settled';

/** A goTo in progress: one direct morph, whatever lies between the two states. */
interface Transition {
  /** Value of `progress` when it started. */
  start: number;
  destination: number;
  /** State the particles leave, or the positions they held when a morph was interrupted. */
  source: number | Member;
  duration: number;
  startedAt: number;
  /** 0…1, linear in time. */
  time: number;
  id: number;
}

const SHOWN = 'data-morph-shown';
/** ms whole paths take to come in and to fade out. */
const PATHS_IN = 200;
const PATHS_OUT = 700;
const READY = 'data-morph-ready';
/** ms the pointer keeps pushing after it stops, in 'move' mode. */
const POINTER_LINGER = 140;
/** Sway cap of formed shapes, as a fraction of the grid spacing. */
const GRID_SWAY = 0.24;

/** The sticky ancestor holding every element, if any: their positions then say nothing about scroll. */
function pinnedStage(elements: Element[], scroller: Element | null): HTMLElement | null {
  const limit = scroller ?? document.body;
  for (let node = elements[0].parentElement; node && node !== limit; node = node.parentElement) {
    if (getComputedStyle(node).position === 'sticky' && elements.every(element => node.contains(element))) return node;
  }
  return null;
}

async function rasterize(element: MorphElement): Promise<Raster> {
  if (element instanceof SVGSVGElement) return rasterizeSvg(element);
  if (element instanceof HTMLImageElement) return rasterizeImage(element);
  if (element instanceof HTMLCanvasElement) return rasterizeCanvas(element);
  return rasterizeText(element);
}

function createMember(element: MorphElement): Member {
  return {
    element, raster: null, range: null, points: null, limit: 0, resample: false, fontSize: 0, lastWidth: -1, inkArea: 0, documentTop: 0,
    place: { points: null as never, x: 0, y: 0, scale: 0, spacing: 0 },
    rawX: 0, rawY: 0, halfHeight: 0, previousX: 0, previousY: 0, placed: false, pin: null, pinned: false,
  };
}

export class Group {
  readonly name: string;
  options: MorphOptions;
  members: Member[] = [];
  /** First particle in the shared render buffer. */
  first = 0;
  /** Particles of the group: `options.count`, or what `options.spacing` needs (set by `prepare()` and `layout()`). */
  count = 0;
  /** Set when `count` changed in place; the engine lays the shared buffers out again and clears it. */
  repack = false;
  /** Set once a box target changed what it is drawn from (color, proportions, source); the group must be rebuilt. */
  stale = false;
  sim!: Sim;
  ready = false;
  visible = true;
  progress = 0;
  /** Index the group is heading to. */
  destination = 0;
  shown = -1;
  fade = 1;
  /** Set when options need a layout pass; the engine clears it. */
  relayout = false;
  /** Clips the particles, and drives scroll navigation if it scrolls. */
  container: Element | null;
  private scroller: Element | null = null;
  clipRect: DOMRect | null = null;

  private track!: Track;
  private input: StepInput = createStepInput();
  private out!: Float32Array;
  /** Where the particles have just been, while `trail` is on. */
  private trail: Trail | null = null;
  /** Whether a trace is still fading. */
  private trailing = false;
  /** Strength of whole paths (`trail: Infinity`): 1 between two states, 0 at rest on one. */
  private paths = 0;
  /** Vertices of the paths last laid: at rest the morph that gave them is over, so those fade out. */
  private pathVertices = 0;
  private pathsAt = 0;
  /** perms[k]: the point of member k + 1 that each point of member k goes to. */
  private perms: (Uint32Array | null)[] = [];
  /** slots[k]: the point of member k each particle takes; derived from the anchor through the perms. */
  private slots: (Uint32Array | null | undefined)[] = [];
  /** The member the chain of matches starts from: the one on show when targets were last sampled. */
  private anchor = 0;
  /** The anchor's slot: null for the identity. */
  private anchorSlot: Uint32Array | null = null;
  /** Bumped by every warm-up, so an older one stops. */
  private warming = 0;
  private pair = '';
  private transition: Transition | null = null;
  private transitions = 0;
  private segments: Segment[] = [];
  private lastStep: number | undefined;
  /** Pointer position on the last step, in stage units, while it acts on the group. */
  private hasPointer = false;
  private pointerX = 0;
  private pointerY = 0;
  private obstacles: Obstacle[] = [];
  /** Dot diameter in CSS pixels, scaled to the viewport. */
  private dotSize: number;
  private needsStep = true;
  /** Whether a target is currently held inside the view. */
  private pulled = false;
  private fadeTarget = 1;
  private fadeFrom = 1;
  private fadeStart = 0;
  private fadeDuration = 0;
  /** Texture of the particle source, null while it loads (circles meanwhile). */
  /** The particle source, drawn once, and its texture in each layer that drew it. */
  private sprite: { source: ParticleSource; canvas: TexImageSource | null; textures: Map<Renderer, WebGLTexture> } | null = null;
  /**
   * Whether the group is drawn on the fixed layer (its particles are between elements held still
   * on screen) or on the one that scrolls with the page.
   */
  pinned = false;
  private progressChanged = false;
  private emittedIndex = -1;
  private active = false;
  /** Member carrying `data-morph-shown` in the DOM; `shown` changes during the frame, this in `emit()`. */
  private appliedShown = -1;
  /** Formed on `progress` and still; reported once per arrival. */
  private settled = false;
  private settledReported = false;
  private pending: { index: number; resolve: (arrived: boolean) => void }[] = [];
  private listeners: Record<GroupEvent, Set<Listener>> = { progress: new Set(), change: new Set(), settled: new Set() };

  constructor(
    name: string, elements: MorphElement[], options: MorphOptions,
    /** The renderer of a layer: the fixed one (`pinned`) or the one that scrolls with the page. */
    private layer: (pinned: boolean) => Renderer, private wake: () => void,
    private enabled: () => boolean,
    private resolvePattern: (name: string) => PatternFunction | undefined = () => undefined,
  ) {
    this.name = name;
    this.options = options;
    this.dotSize = options.dotSize;
    // Any member can name it; the first that does, in the group's order, is the one asked.
    const holder = elements.find(element => element.hasAttribute('data-morph-container'));
    const selector = holder?.getAttribute('data-morph-container');
    this.container = holder && selector ? holder.closest(selector) ?? document.querySelector(selector) : null;
    this.members = elements.map(createMember);
  }

  private applyPhysics() {
    const { spring, bounce, drift, stagger, easing } = this.options;
    const curve = resolveEasing(easing);
    if (!curve) console.warn(`[moteflux] Unknown easing "${String(easing)}" on "${this.name}".`);
    configureSim(this.sim, { spring, bounce, stagger, drift, easing: curve ?? resolveEasing(defaults.easing) ?? (t => t) });
  }

  private allocate(count: number) {
    this.count = count;
    this.sim = createSim(count);
    this.applyPhysics();
    this.track = createTrack(count);
    this.out = new Float32Array(count * STRIDE);
  }

  /** Rendered ink area in CSS px², from the element's box or, for text, its font size. */
  private inkArea(member: Member, rect: DOMRect): number {
    const raster = member.raster!;
    const width = raster.kind === 'text' ? raster.mask.width * member.fontSize / SAMPLE_SIZE : rect.width;
    return raster.mask.area * (width / raster.mask.width) ** 2;
  }

  get variation() {
    return this.sim.variation;
  }

  /** Rasterizes every member. Members that fail are dropped with a warning. */
  async prepare(): Promise<boolean> {
    const results = await Promise.allSettled(this.members.map(({ element }) => rasterize(element)));
    this.members = this.members.filter((member, index) => {
      const result = results[index];
      if (result.status === 'rejected') {
        console.warn(`[moteflux] Skipping a member of "${this.name}":`, result.reason, member.element);
        return false;
      }
      const raster = result.value;
      if (!raster.mask.area) {
        console.warn(`[moteflux] Skipping a member of "${this.name}" with nothing visible to draw.`, member.element);
        return false;
      }
      member.raster = raster;
      if (raster.kind === 'text') {
        member.range = document.createRange();
        member.range.selectNodeContents(member.element);
      }
      return true;
    });
    this.ready = this.members.length > 0;
    if (!this.ready) return false;
    const { spacing, count } = this.options;
    if (spacing > 0) {
      for (const member of this.members) {
        if (member.raster!.kind === 'text') member.fontSize = parseFloat(getComputedStyle(member.element).fontSize);
        member.inkArea = this.inkArea(member, member.element.getBoundingClientRect());
      }
    }
    this.allocate(particleCount(this.members.map(member => member.inkArea), spacing, count));
    return true;
  }

  /** Takes over the elements or gives them back to the page without a crossfade. */
  setActive(active: boolean) {
    if (this.active === active) return;
    this.active = active;
    if (active) this.applyFadeStyle();
    for (const [index, { element }] of this.members.entries()) {
      const { style } = element;
      const transition = style.getPropertyValue('transition-property');
      const priority = style.getPropertyPriority('transition-property');
      style.setProperty('transition-property', 'none', 'important');
      element.toggleAttribute(READY, active);
      element.toggleAttribute(SHOWN, active && index === this.shown);
      if (!active) {
        style.removeProperty('--morph-fade-in');
        style.removeProperty('--morph-fade-out');
      }
      void getComputedStyle(element).opacity;
      style.setProperty('transition-property', transition, priority);
    }
    this.appliedShown = active ? this.shown : -1;
  }

  /** Applies new options; `count` and `spacing` cannot change (the group is rebuilt instead). */
  configure(options: MorphOptions) {
    const previous = this.options;
    this.options = options;
    this.applyPhysics();
    this.applyFadeStyle();
    if (options.particle !== previous.particle) this.releaseSprite();
    if (options.pattern !== previous.pattern || options.navigation !== previous.navigation
      || options.snapRadius !== previous.snapRadius
      || options.anchor !== previous.anchor || options.hold !== previous.hold) {
      if (options.pattern !== previous.pattern) for (const member of this.members) member.resample = true;
      this.relayout = true;
    }
    this.needsStep = true;
    this.wake();
  }

  /** A new particle count for the same drawings: every target is sampled and matched again. */
  private reallocate(count: number) {
    this.allocate(count);
    // A morph leaving from frozen positions had the old count: it leaves from the nearest state instead.
    if (this.transition && typeof this.transition.source !== 'number') this.transition.source = Math.round(this.transition.start);
    for (const member of this.members) {
      member.points = null;
      member.placed = false;
    }
    this.perms = [];
    // New particles: they can start from any slot.
    this.reanchor(this.current, null);
    this.lastStep = undefined;
    this.repack = true;
  }

  /** The member on show, or the one a morph heads to. */
  private get current(): number {
    const index = this.transition ? this.transition.destination : Math.round(this.progress);
    return clamp(index, 0, Math.max(0, this.members.length - 1));
  }

  /** Starts the chain of matches from `anchor`, whose particles take `slot`. */
  private reanchor(anchor: number, slot: Uint32Array | null) {
    this.anchor = anchor;
    this.anchorSlot = slot;
    this.slots = [];
    this.pair = '';
    this.needsStep = true;
  }

  /**
   * After new sampling: the matches of changed members are forgotten and the chain starts again from
   * the member on show, so showing it takes one match at most instead of one per member before it.
   * Its particles move to the new points closest to the ones they held.
   */
  private rematch(changed: readonly number[], current: number, before: PointSet | null, held: Uint32Array | null | undefined) {
    for (const index of changed) {
      if (index > 0) this.perms[index - 1] = null;
      this.perms[index] = null;
    }
    const after = this.members[current].points;
    let slot = held ?? null;
    if (held === undefined || !after) slot = null;
    else if (changed.includes(current)) {
      if (before && before.count === after.count) {
        const moved = matchPoints(before, after, { seed: 1054 });
        slot = new Uint32Array(this.count);
        for (let index = 0; index < this.count; index++) slot[index] = moved[held ? held[index] : index];
      } else {
        slot = null;
      }
    }
    this.reanchor(current, slot);
  }

  /** Samples every target again, e.g. after a `data-morph-pattern` changed. */
  resample() {
    for (const member of this.members) member.resample = true;
    this.relayout = true;
    this.wake();
  }

  /**
   * Reads sizes after a resize or font change and resamples targets whose density changed.
   * Text is laid out again when its width or font size changed, or always with `force`
   * (fonts, colors or styles may have changed). While sizes are `settling` (a window being
   * resized), targets keep their points and text its layout, scaled to their new size: they are
   * sampled again once sizes hold still.
   */
  layout(force = false, settling = false) {
    if (!this.ready) return;
    const container = this.container;
    this.scroller = container && /auto|scroll|overlay/.test(getComputedStyle(container).overflowY)
      && container.scrollHeight > container.clientHeight ? container : null;
    const view = this.scroller ?? document.documentElement;
    const viewHeight = view.clientHeight;
    const maxScroll = view.scrollHeight - viewHeight;
    // Turns a client position into a scroll offset.
    const offset = this.scrollPosition - (this.scroller ? this.scroller.getBoundingClientRect().top + this.scroller.clientTop : 0);
    for (const member of this.members) {
      // A removed element has no styles to read; it keeps its last size until the group is rebuilt.
      if (!member.element.isConnected) continue;
      const rect = member.element.getBoundingClientRect();
      member.documentTop = rect.top + offset;
      member.pin = pinOf(member.element);
      if (member.raster?.kind === 'text') {
        const fontSize = parseFloat(getComputedStyle(member.element).fontSize);
        const resized = rect.width !== member.lastWidth || fontSize !== member.fontSize;
        // The drawing is in units of the font size: until sizes settle it scales with it.
        if (settling && member.points && !force) member.fontSize = fontSize;
        // A new width can wrap the text differently.
        else if (force || resized) {
          member.fontSize = fontSize;
          member.lastWidth = rect.width;
          const redrawn = drawText(member.element, member.raster.layout);
          if (redrawn) {
            member.raster = redrawn;
            member.points = null;
            member.placed = false;
          }
        }
      } else if (member.raster && boxKey(member.element) !== member.raster.key) {
        // Keeps running with the old drawing until the rebuild replaces it.
        this.stale = true;
      }
      if (member.raster) member.inkArea = this.inkArea(member, rect);
    }
    const areas = this.members.map(member => member.inkArea);
    const { spacing } = this.options;
    // Targets that outgrew their particles, or shrank well below them, get a new count in place:
    // the drawings stay, only sampling and matching are done again.
    const current = this.current;
    // Where the particles sit on the member on show, if known, to keep them close to it.
    const before = this.members[current]?.points ?? null;
    const held = current === this.anchor ? this.anchorSlot : this.slots[current];
    const resized = !settling && outgrown(areas, this.count, spacing);
    if (resized) this.reallocate(particleCount(areas, spacing, this.count));
    const limits = visibleLimits(areas, this.count, spacing);
    const changed: number[] = [];
    // Without motion nothing draws particles: sample once it is back.
    for (const [index, member] of this.enabled() ? this.members.entries() : []) {
      if (!member.raster) continue;
      const limit = limits[index];
      if (member.points && !member.resample && (limit === member.limit || settling)) continue;
      const own = member.element.getAttribute('data-morph-pattern');
      // Options reach the group resolved: the pattern is a function.
      const pattern = (own ? this.resolvePattern(own) : undefined) ?? this.options.pattern as PatternFunction;
      let points: PointSet;
      try {
        points = samplePoints(member.raster.mask, limit, this.count, pattern, 1054 + index);
      } catch (error) {
        // Keep the last points of a target that cannot be sampled any more (e.g. text emptied for a moment).
        if (!member.points) throw error;
        console.warn(`[moteflux] Could not sample a member of "${this.name}":`, error, member.element);
        continue;
      }
      member.limit = limit;
      member.resample = false;
      member.points = points;
      if (member.raster.alpha < 1) {
        for (let point = 3; point < points.color.length; point += 4) points.color[point] *= member.raster.alpha;
      }
      changed.push(index);
    }
    if (changed.length && !resized) this.rematch(changed, current, before, held);
    if (changed.length && this.enabled()) this.warm();
    if (this.options.navigation !== 'manual') {
      const stage = pinnedStage(this.members.map(member => member.element), this.scroller);
      const track = stage?.parentElement;
      if (stage && track) {
        let start = 0;
        let end = maxScroll;
        if (track !== view && track !== document.body) {
          start = track.getBoundingClientRect().top + offset - (parseFloat(getComputedStyle(stage).top) || 0);
          end = start + track.offsetHeight - stage.offsetHeight;
        }
        this.segments = pinnedSegments(this.members.length, clamp(start, 0, maxScroll), clamp(end, 0, maxScroll));
      } else {
        this.segments = scrollSegments(
          this.members.map(member => member.documentTop),
          viewHeight * this.options.anchor,
          viewHeight * this.options.hold,
          maxScroll,
        );
      }
    }
    this.needsStep = true;
  }

  /** The point of member k + 1 that each point of member k goes to. */
  private match(k: number): Uint32Array {
    return this.perms[k] ??= matchPoints(this.members[k].points!, this.members[k + 1].points!, { seed: 1055 + k });
  }

  /** Index particle i of the group occupies in member k, from the anchor outwards. */
  private slot(k: number): Uint32Array | null {
    if (k === this.anchor) return this.anchorSlot;
    const cached = this.slots[k];
    if (cached !== undefined) return cached;
    const slot = new Uint32Array(this.count);
    if (k > this.anchor) {
      const previous = this.slot(k - 1);
      const perm = this.match(k - 1);
      for (let index = 0; index < this.count; index++) slot[index] = perm[previous ? previous[index] : index];
    } else {
      const next = this.slot(k + 1);
      const perm = this.match(k);
      const back = new Uint32Array(this.count);
      for (let point = 0; point < this.count; point++) back[perm[point]] = point;
      for (let index = 0; index < this.count; index++) slot[index] = back[next ? next[index] : index];
    }
    this.slots[k] = slot;
    return slot;
  }

  /** Precomputes every match, a pair per idle callback, nearest to the anchor first. */
  warm() {
    const token = ++this.warming;
    const idle = globalThis.requestIdleCallback ?? ((callback: () => void) => setTimeout(callback, 50));
    const order: number[] = [];
    for (let distance = 1; distance < this.members.length; distance++) {
      if (this.anchor + distance < this.members.length) order.push(this.anchor + distance);
      if (this.anchor - distance >= 0) order.push(this.anchor - distance);
    }
    const live = () => token === this.warming && this.ready && this.enabled();
    const next = (position: number) => {
      if (position >= order.length || !live()) return;
      idle(() => {
        if (!live()) return;
        if (this.members.every(member => member.points)) this.slot(order[position]);
        next(position + 1);
      });
    };
    next(0);
  }

  private get scrollPosition(): number {
    return this.scroller ? this.scroller.scrollTop : scrollY;
  }

  onScroll() {
    const { navigation, snapRadius } = this.options;
    if (navigation === 'manual' || !this.segments.length) return;
    const value = scrollProgress(this.segments, this.scrollPosition);
    const last = this.members.length - 1;
    const index = navigation === 'snap' ? snapIndex(value, last, snapRadius) : -1;
    if (index >= 0) this.moveTo(index, this.enabled());
    else this.seek(value);
  }

  private setProgress(value: number) {
    if (value === this.progress) return;
    this.progress = value;
    this.progressChanged = true;
    this.needsStep = true;
    this.unsettle();
  }

  private unsettle() {
    this.settled = false;
    this.settledReported = false;
  }

  /** Resolves the `goTo` promises that `keep` rejects with `arrived`. */
  private resolvePending(keep: (index: number) => boolean, arrived: boolean) {
    const done = this.pending.filter(({ index }) => !keep(index));
    if (!done.length) return;
    this.pending = this.pending.filter(({ index }) => keep(index));
    for (const { resolve } of done) resolve(arrived);
  }

  seek(value: number) {
    if (!Number.isFinite(value)) return;
    this.transition = null;
    const bounded = clamp(value, 0, Math.max(0, this.members.length - 1));
    this.destination = Math.round(bounded);
    this.resolvePending(index => index === bounded, false);
    this.setProgress(bounded);
    this.wake();
  }

  /**
   * Morphs straight to a state; scroll and `seek` are what travel through the ones in between.
   * Resolves true once the particles have formed it and come to rest (at once without
   * `motion`), false if another `goTo`, a `seek` or the end of the group comes first.
   */
  goTo(index: number, motion = true): Promise<boolean> {
    if (!this.moveTo(index, motion)) return Promise.resolve(false);
    if (!motion) return Promise.resolve(true);
    if (this.settledReported && !this.transition && this.progress === index) return Promise.resolve(true);
    return new Promise(resolve => this.pending.push({ index, resolve }));
  }

  /** Heads for a state unless already there or on the way. Returns false for an invalid index. */
  private moveTo(index: number, motion = true): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.members.length) return false;
    const running = this.transition;
    if (!(running?.destination === index || (!running && this.progress === index))) this.start(index, motion);
    return true;
  }

  private start(index: number, motion: boolean) {
    const running = this.transition;
    this.destination = index;
    if (!motion || this.options.duration <= 0) {
      this.seek(index);
      return;
    }
    this.resolvePending(pending => pending === index, false);
    this.unsettle();
    const formed = !running && Number.isInteger(this.progress);
    // Between two states, a shorter way takes less time.
    const share = formed || running ? 1 : clamp(Math.abs(index - this.progress), 0.25, 1);
    this.transition = {
      start: this.progress,
      destination: index,
      source: formed || !this.sim.initialized ? Math.round(this.progress) : this.snapshot(),
      duration: this.options.duration * share,
      startedAt: performance.now(),
      time: 0,
      id: ++this.transitions,
    };
    this.wake();
  }

  /** The particles as they are now, as a shape of their own (positions in stage units). */
  private snapshot(): Member {
    const points = createPointSet(this.count);
    for (let index = 0; index < this.count; index++) {
      points.pos[index * 2] = this.sim.x[index];
      points.pos[index * 2 + 1] = this.sim.y[index];
      points.color.set(this.out.subarray(index * STRIDE + 3, index * STRIDE + 6), index * 4);
      points.color[index * 4 + 3] = Math.min(1, this.sim.opacity[index] / this.sim.baseOpacity[index]);
    }
    const { from, to, blend } = this.segment();
    const member = createMember(from.element);
    member.points = points;
    member.pin = from.pin;
    member.pinned = from.pinned;
    member.place = { points, x: 0, y: 0, scale: 1, spacing: from.place.spacing + (to.place.spacing - from.place.spacing) * blend };
    return member;
  }

  /** The two shapes the particles are between. */
  private segment() {
    const { members, transition } = this;
    if (transition) {
      const { source, destination, time, id } = transition;
      const frozen = typeof source !== 'number';
      return {
        from: frozen ? source : members[source], fromIndex: frozen ? null : source,
        to: members[destination], toIndex: destination, blend: time, key: `to:${id}`, frozen,
      };
    }
    const last = members.length - 1;
    const index = Math.min(Math.floor(this.progress), Math.max(0, last - 1));
    const toIndex = Math.min(last, index + 1);
    return {
      from: members[index], fromIndex: index, to: members[toIndex], toIndex,
      blend: last === 0 ? 0 : Math.min(1, this.progress - index), key: `${index}:${toIndex}`, frozen: false,
    };
  }

  get transitioning() {
    return this.transition !== null;
  }

  advance(now: number) {
    const { transition } = this;
    if (!transition) return;
    const { start, destination, duration, startedAt } = transition;
    // Time runs linearly: the easing shapes each particle.
    transition.time = clamp((now - startedAt) / duration, 0, 1);
    this.setProgress(start + (destination - start) * transition.time);
    // `progress` may not change (e.g. back to the state being passed), but the particles do.
    this.needsStep = true;
    if (transition.time === 1) this.transition = null;
  }

  private measure(member: Member, unit: number) {
    const { place } = member;
    let centerX: number, centerY: number, width: number, height: number;
    const raster = member.raster;
    if (raster?.kind === 'text') {
      // Re-select every time: replacing the element's text detaches the old nodes.
      member.range!.selectNodeContents(member.element);
      let rect = member.range!.getBoundingClientRect();
      if (!rect.width && !rect.height) rect = member.element.getBoundingClientRect();
      const size = member.fontSize / SAMPLE_SIZE;
      const baseline = rect.top + raster.ascent * size;
      centerX = rect.left + (raster.mask.width / 2 - raster.originX) * size;
      centerY = baseline + (raster.mask.height / 2 - raster.baseline) * size;
      width = raster.mask.width * size;
      height = raster.mask.height * size;
    } else {
      const rect = member.element.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
      width = rect.width;
      height = rect.height;
    }
    place.points = member.points!;
    member.rawX = place.x = centerX * unit - 1;
    member.rawY = place.y = centerY * unit;
    member.halfHeight = height * unit / 2;
    place.scale = width * unit;
    place.spacing = member.points!.spacing * width;
  }

  /**
   * Steps and uploads the particles when anything changed. Returns whether the
   * canvas needs a repaint.
   */
  update(
    now: number, positionsChanged: boolean, pointer: PointerState, obstacles: readonly ObstacleState[], obstaclesMoved: boolean,
    viewportWidth: number, viewportHeight: number,
  ): boolean {
    if (!this.ready || this.members.length === 0) return false;
    const { options } = this;
    const unit = 2 / viewportWidth;
    const { from, to, fromIndex, toIndex, blend, key, frozen } = this.segment();

    const pointerX = pointer.x * unit - 1;
    const pointerY = pointer.y * unit;
    let pointerActive = options.pointer !== 'off' && pointer.inside && options.pointerRadius > 0
      && (options.pointer === 'hover' || now - pointer.movedAt < POINTER_LINGER);
    // A formed shape only feels a pointer that comes close to it.
    if (pointerActive && !this.transition && (blend === 0 || blend === 1) && from.placed && to.placed) {
      pointerActive = this.near(blend === 0 ? from : to, pointerX, pointerY, (options.pointerRadius + this.dotSize) * unit);
    }
    const pointerChanged = pointerActive
      ? !this.hasPointer || pointerX !== this.pointerX || pointerY !== this.pointerY
      : this.hasPointer;
    const settling = this.lastStep !== undefined;
    const fadeTarget = this.shown >= 0 ? 0 : 1;
    const fading = this.fade !== fadeTarget;
    // A trace outlives the movement that left it.
    this.trailing = options.trail === Infinity ? this.fadePaths(now) : this.trail !== null && now - this.trail.movedAt < options.trail;
    if (!this.needsStep && !positionsChanged && !obstaclesMoved && !pointerChanged && !settling && !this.pulled) {
      if (fading) this.updateFade(now, fadeTarget);
      return fading || this.trailing;
    }

    const samePair = key === this.pair;
    const moved = positionsChanged || !samePair || !from.placed || !to.placed;
    const pulling = options.keepInView && blend > 0 && blend < 1;
    if (moved) {
      for (const member of from === to || frozen ? [to] : [from, to]) {
        member.previousX = member.rawX;
        member.previousY = member.rawY;
        this.measure(member, unit);
      }
      if (frozen) {
        // Frozen positions scroll along with the destination.
        from.previousX = from.rawX;
        from.previousY = from.rawY;
        if (from.placed) {
          from.rawX = from.place.x += to.rawX - to.previousX;
          from.rawY = from.place.y += to.rawY - to.previousY;
        }
      }
      if (this.container) this.clipRect = this.container.getBoundingClientRect();
      for (const member of from === to || frozen ? [to] : [from, to]) member.pinned = holdsStill(member.pin);
      // Drawn with the element the particles are closest to: the one they leave, then the one they reach.
      this.pinned = (blend < 0.5 ? from : to).pinned;
    }
    if (pulling || (moved && options.keepInView) || this.pulled) {
      // While travelling, pull targets that are out of view inside it; they return to
      // their real place as the morph settles.
      const top = (this.clipRect?.top ?? 0) * unit;
      const bottom = (this.clipRect?.bottom ?? viewportHeight) * unit;
      // Particles frozen mid-flight were on screen: they count as a shape in view.
      const fromHidden = frozen ? 0 : hiddenShare(from, top, bottom);
      const toHidden = hiddenShare(to, top, bottom);
      if (!frozen) this.pullIntoView(from, from === to ? 1 : 1 - blend, top, bottom, fromHidden - toHidden);
      if (to !== from) this.pullIntoView(to, blend, top, bottom, toHidden - fromHidden);
      this.pulled = pulling;
    }
    // Particles not placed yet can take any slot: the chain of matches starts from the member on show.
    if (!this.sim.initialized) {
      const shown = fromIndex === null || blend >= 0.5 ? toIndex : fromIndex;
      if (shown !== this.anchor || this.anchorSlot) this.reanchor(shown, null);
    }
    if (moved || pulling) {
      fillTrack(this.track, from.place, fromIndex === null ? null : this.slot(fromIndex), to.place, this.slot(toIndex));
    }

    const input = this.input;
    // Carry particles with their elements (scrolling, layout shifts) before springs act.
    if (samePair && from.placed && to.placed) {
      input.offsetX = (from.rawX - from.previousX) * (1 - blend) + (to.rawX - to.previousX) * blend;
      input.offsetY = (from.rawY - from.previousY) * (1 - blend) + (to.rawY - to.previousY) * blend;
    } else {
      input.offsetX = 0;
      input.offsetY = 0;
    }
    from.placed = true;
    to.placed = true;
    from.previousX = from.rawX;
    from.previousY = from.rawY;
    to.previousX = to.rawX;
    to.previousY = to.rawY;
    this.pair = key;

    const dt = this.lastStep === undefined ? 1 / 60 : Math.min((now - this.lastStep) / 1000, 1 / 30);
    const current = this.transition ? -1 : blend === 0 ? fromIndex! : blend === 1 ? toIndex : -1;
    const solidCandidate = options.solid && current >= 0;
    input.progress = blend;
    input.dt = dt;
    input.solid = solidCandidate;
    input.tolerance = 0.6 * unit / 2;
    this.dotSize = options.dotSize * clamp(viewportWidth / 850, 0.76, 1.13);
    input.solidTolerance = Math.max(3, this.dotSize) * unit;
    input.pointerRadius = Math.min(0.48, options.pointerRadius * unit);
    input.pointerForce = options.pointerForce;
    input.pointer = pointerActive;
    // Reused every frame: the step allocates nothing.
    const list = this.obstacles;
    list.length = obstacles.length;
    for (let index = 0; index < obstacles.length; index++) {
      const { x, y, fromX, fromY, radius } = obstacles[index];
      const obstacle = list[index] ??= { x: 0, y: 0, fromX: 0, fromY: 0, radius: 0 };
      obstacle.x = x * unit - 1;
      obstacle.y = y * unit;
      obstacle.fromX = fromX * unit - 1;
      obstacle.fromY = fromY * unit;
      // Dots stop at their edge, not their center.
      obstacle.radius = (radius + this.dotSize / 2) * unit;
    }
    input.obstacles = list;
    if (pointerActive) {
      input.pointerX = pointerX;
      input.pointerY = pointerY;
      input.pointerFromX = this.hasPointer ? this.pointerX : pointerX;
      input.pointerFromY = this.hasPointer ? this.pointerY : pointerY;
      this.pointerX = pointerX;
      this.pointerY = pointerY;
    }
    this.hasPointer = pointerActive;

    step(this.sim, this.track, input, this.out);
    this.layer(this.pinned).upload(this.first, this.out, this.count);
    if (options.trail > 0) {
      if (this.trail?.sim !== this.sim) {
        this.trail = createTrail(this.sim);
        this.pathVertices = 0;
      }
      if (options.trail !== Infinity) {
        recordTrail(this.trail!, now, options.trail, input.offsetX, input.offsetY);
        this.trailing ||= this.sim.moving;
      } else if (current >= 0 && (input.offsetX || input.offsetY)) {
        moveRibbons(this.trail!, this.pathVertices, input.offsetX, input.offsetY);
      }
    } else {
      this.trail = null;
      this.trailing = false;
      this.paths = 0;
    }
    this.needsStep = false;
    this.lastStep = this.sim.moving ? now : undefined;
    this.settled = !this.transition && Number.isInteger(this.progress) && !this.sim.moving;

    // Keep the solid element once formed, even if a point is still settling.
    const show = solidCandidate && !this.sim.pointerTouchesTarget && (this.sim.solidReady || this.shown === current) ? current : -1;
    this.setShown(show);
    this.updateFade(now, this.shown >= 0 ? 0 : 1);
    return true;
  }

  /** Brings whole paths in as a morph starts, and out once it reaches a state. Returns whether they still change. */
  private fadePaths(now: number): boolean {
    const target = !this.transition && Number.isInteger(this.progress) ? 0 : 1;
    const elapsed = Math.min(now - this.pathsAt, 1000 / 30);
    this.pathsAt = now;
    this.paths = target ? Math.min(1, this.paths + elapsed / PATHS_IN) : Math.max(0, this.paths - elapsed / PATHS_OUT);
    if (!this.paths) this.pathVertices = 0;
    return this.paths !== target;
  }

  /** Whether a stage point is within `margin` of a member's box. */
  private near(member: Member, x: number, y: number, margin: number): boolean {
    const { place, halfHeight } = member;
    return Math.abs(x - place.x) < place.scale / 2 + margin && Math.abs(y - place.y) < halfHeight + margin;
  }

  /**
   * Moves a target toward the view while it forms, by `share` (0…1, how much more hidden it is
   * than the other end of the morph): a morph from a shape in view to one out of it forms where it
   * can be seen, while one whose two ends are alike (both in view, both out, or one shape half
   * covered) happens where they are.
   */
  private pullIntoView(member: Member, presence: number, top: number, bottom: number, share: number) {
    const { rawY, halfHeight } = member;
    const margin = (bottom - top) * 0.08;
    const low = top + margin + halfHeight;
    const high = bottom - margin - halfHeight;
    const safe = low > high ? (top + bottom) / 2 : clamp(rawY, low, high);
    member.place.y = rawY + (safe - rawY) * Math.max(0, share) * (1 - smoothstep(0.5, 1, presence));
  }

  /**
   * Particles leave like the element arrives (`fadeIn`, ease-in-out with a 10% overlap) and
   * come back like it leaves (`fadeOut`, ease-out), matching the CSS.
   */
  private updateFade(now: number, target: number) {
    if (target !== this.fadeTarget) {
      const { fadeIn, fadeOut } = this.options;
      const overlap = fadeIn * 0.1;
      this.fadeTarget = target;
      this.fadeFrom = this.fade;
      this.fadeStart = now + (target === 0 ? overlap : 0);
      this.fadeDuration = target === 0 ? fadeIn - overlap : fadeOut;
    }
    if (this.fade === target) return;
    const time = this.fadeDuration > 0 ? clamp((now - this.fadeStart) / this.fadeDuration, 0, 1) : 1;
    const eased = target === 0 ? smoothstep(0, 1, time) : 1 - (1 - time) * (1 - time);
    this.fade = time >= 1 ? target : this.fadeFrom + (target - this.fadeFrom) * eased;
  }

  /** CSS timings for the element side of the crossfade. */
  private applyFadeStyle() {
    if (!this.active) return;
    for (const { element } of this.members) {
      element.style.setProperty('--morph-fade-in', `${this.options.fadeIn}ms`);
      element.style.setProperty('--morph-fade-out', `${this.options.fadeOut}ms`);
    }
  }

  /** The member to show; the DOM follows in `emit()`, after every group has measured. */
  private setShown(index: number) {
    this.shown = index;
  }

  /** Without motion, crossfade the real elements only. */
  updateStatic() {
    this.setShown(Math.round(this.progress));
    this.fade = 0;
    this.fadeTarget = 0;
    this.settled = !this.transition && Number.isInteger(this.progress);
  }

  /** Out of view the particles do not step: a state is reached as soon as the morph ends. */
  settleHidden() {
    if (!this.transition && Number.isInteger(this.progress)) this.settled = true;
  }

  /** Whether the group still animates on its own. */
  wantsFrame(): boolean {
    return this.transition !== null || this.lastStep !== undefined || this.needsStep || this.trailing
      // A pointer that stopped keeps pushing for a moment in 'move' mode.
      || (this.hasPointer && this.options.pointer === 'move')
      || this.fade !== (this.shown >= 0 ? 0 : 1);
  }

  get swaying(): boolean {
    return this.visible && this.ready && this.fade > 0 && this.options.idle > 0;
  }

  draw(renderer: Renderer, pixelRatio: number, viewportWidth: number, viewportHeight: number, now: number) {
    if (!this.ready || !this.visible || this.fade <= 0) return;
    const { from, to, blend } = this.segment();
    const spacing = from.place.spacing + (to.place.spacing - from.place.spacing) * blend;
    const rect = this.clipRect;
    const scissor = rect && [
      Math.floor(rect.left * pixelRatio),
      Math.floor((viewportHeight - rect.bottom) * pixelRatio),
      Math.ceil(rect.width * pixelRatio),
      Math.ceil(rect.height * pixelRatio),
    ];
    const { trail, trailLength, trailShare } = this.options;
    if (this.trail && (trail === Infinity ? this.paths > 0 : this.trailing)) {
      const width = this.dotSize * 2 / viewportWidth;
      if (trail !== Infinity) {
        renderer.drawTrail(this.trail.vertices, buildTrail(this.trail, this.out, now, trail, width, trailShare), this.fade, scissor);
      } else {
        if (this.transition || blend > 0) {
          this.pathVertices = buildPaths(this.trail, this.track, this.input.progress, this.out, width, trailLength, trailShare);
        }
        renderer.drawTrail(this.trail.vertices, this.pathVertices, this.fade * this.paths, scissor);
      }
    }
    renderer.draw(this.first, this.count, {
      idle: [this.options.idle * 0.55, this.options.idle],
      swayLimit: GRID_SWAY * spacing,
      scatter: 4 * blend * (1 - blend),
      fade: this.fade,
      dotSize: this.dotSize,
      sprite: this.particleSprite(renderer),
      spin: this.options.spin,
    }, scissor);
  }

  /** The texture of the particle source, or null for circles (also while it loads or if it fails). */
  private particleSprite(renderer: Renderer): WebGLTexture | null {
    const source = this.options.particle;
    if (source === 'circle' || source === '') return null;
    if (this.sprite?.source === source) {
      const { canvas, textures } = this.sprite;
      if (!canvas) return null;
      // Drawn once, uploaded to each layer the group is drawn on.
      let texture = textures.get(renderer) ?? null;
      if (!texture) {
        texture = renderer.createSprite(canvas);
        if (texture) textures.set(renderer, texture);
      }
      return texture;
    }
    this.releaseSprite();
    const sprite: NonNullable<Group['sprite']> = { source, canvas: null, textures: new Map() };
    this.sprite = sprite;
    renderSprite(source).then(canvas => {
      if (this.sprite !== sprite || !this.ready) return;
      sprite.canvas = canvas;
      this.invalidate();
      this.wake();
    }, error => {
      if (this.sprite === sprite) console.warn(`[moteflux] Could not draw the particle of "${this.name}", drawing circles:`, error);
    });
    return null;
  }

  private releaseSprite() {
    for (const [renderer, texture] of this.sprite?.textures ?? []) renderer.deleteSprite(texture);
    this.sprite = null;
  }

  /** Writes the frame's DOM changes, after every group has measured, then emits events. */
  emit() {
    if (this.active && this.appliedShown !== this.shown) {
      this.members[this.appliedShown]?.element.removeAttribute(SHOWN);
      this.members[this.shown]?.element.setAttribute(SHOWN, '');
      this.appliedShown = this.shown;
    }
    if (this.progressChanged) {
      this.progressChanged = false;
      for (const listener of this.listeners.progress) listener(this.progress);
    }
    if (this.destination !== this.emittedIndex) {
      this.emittedIndex = this.destination;
      for (const listener of this.listeners.change) listener(this.destination);
    }
    if (this.settled && !this.settledReported) {
      this.settledReported = true;
      const index = this.progress;
      for (const listener of this.listeners.settled) listener(index);
      this.resolvePending(pending => pending !== index, true);
    }
  }

  on(type: GroupEvent, listener: Listener): () => void {
    this.listeners[type].add(listener);
    return () => this.listeners[type].delete(listener);
  }

  /** Marks every particle for a fresh upload. */
  invalidate() {
    this.needsStep = true;
  }

  /** Forgets GPU resources that died with a lost context; the drawing of the particle is kept. */
  contextRestored() {
    this.sprite?.textures.clear();
  }

  destroy() {
    this.ready = false;
    this.releaseSprite();
    this.setActive(false);
    for (const listeners of Object.values(this.listeners)) listeners.clear();
    this.resolvePending(() => false, false);
  }
}
