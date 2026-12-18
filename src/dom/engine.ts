import { createRenderer, type Renderer } from '../render/webgl';
import type { PatternFunction } from '../core/patterns';
import { Group, type MorphElement, type ObstacleState, type PointerState } from './group';
import { pinOf } from './pin';
import type { MorphOptions } from './options';

const style = `
[data-morph-ready]{transition:opacity var(--morph-fade-out,.144s) ease-out}
[data-morph-ready][data-morph-shown]{transition:opacity var(--morph-fade-in,.24s) ease-in-out}
[data-morph-on] [data-morph-ready]:not([data-morph-shown]){opacity:0}
[data-morph-on] [data-morph-ready]:is(:focus-visible,:has(:focus-visible)){opacity:1}
.morph-canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:var(--morph-z,10)}
@keyframes morph-follow{to{transform:translateY(-100000px)}}
.morph-canvas[data-morph-follow]{animation:morph-follow linear both;animation-timeline:scroll(root block);animation-range:0px 100000px}
`;
/**
 * Whether the compositor can move a canvas with the page: a scroll-driven animation translates it
 * by -scrollY, and each paint offsets it by the scroll it was drawn at, so between paints the drawing
 * scrolls with the page in the same frame instead of a frame or two later.
 */
const canFollow = typeof CSS !== 'undefined' && CSS.supports('animation-timeline', 'scroll()');

/** A canvas and its WebGL context. */
interface Layer {
  canvas: HTMLCanvasElement;
  renderer: Renderer;
  /** Whether a group drew on it at the last paint, so it is cleared once they leave. */
  drawn: boolean;
}

const motionQuery = '(prefers-reduced-motion: no-preference) and (forced-colors: none)';
const OBSTACLE = '[data-morph-obstacle]';
/** ms sizes must hold still before targets are sampled again: a window being resized changes them every frame. */
const SETTLE = 150;
const renderingEngines = new Set<Engine>();

/** Where `moteflux()` puts its canvases. */
export interface EngineOptions {
  /** Where the canvases go. */
  container?: HTMLElement;
}

/**
 * Two layers shared by every group: one that the compositor scrolls with the page, for particles
 * between elements in the flow of the page, and a fixed one, for particles between elements held
 * still on screen (fixed, or sticky while stuck). The layer most groups will use is made at once;
 * the other the first time a group needs it. The frame loop only runs while something moves, fades,
 * sways on screen or follows the pointer.
 */
export class Engine {
  readonly groups: Group[] = [];
  /** The layer made at once: its context tells whether WebGL works at all. */
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Renderer | null;
  private page: Layer | null = null;
  private fixed: Layer | null = null;
  /** The other layer could not be made: everything is drawn on the first one. */
  private secondFailed = false;
  private container: HTMLElement;
  private manuallyEnabled = true;
  private destroyed = false;
  private frame = 0;
  private lastPaint = -Infinity;
  /** A group went out of view since the last paint: its last frame is still on the canvas. */
  private groupLeft = false;
  /** When sizes last changed, and the layout that samples targets again once they hold still. */
  private resizedAt = -Infinity;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private layoutDirty = true;
  /** Lay text out again even where sizes did not change (fonts, colors or styles may have). */
  private forceLayout = true;
  private positionsDirty = true;
  private scrollDirty = true;
  private pointer: PointerState = { x: 0, y: 0, movedAt: -Infinity, inside: false };
  private motion = matchMedia(motionQuery);
  private scheme = matchMedia('(prefers-color-scheme: dark)');
  private events = new AbortController();
  private styleElement: HTMLStyleElement;
  private visibility: IntersectionObserver;
  private sizes: ResizeObserver;
  private visibleMembers = new Map<Element, boolean>();
  /** The pattern registered under a `data-morph-pattern` name, set by `moteflux()`. */
  resolvePattern: (name: string) => PatternFunction | undefined = () => undefined;
  private obstacles: ObstacleState[] = [];
  /** Whether an obstacle is on screen or close to it: only then the loop keeps watching them. */
  private obstaclesInView = false;
  /** `[data-morph-obstacle]` elements, queried again after `watchObstacles()` or `refresh()`. */
  private obstacleElements: Element[] | null = null;
  /** Groups already reported to `onRebuild`. */
  private reported = new WeakSet<Group>();
  /** Called once when a group needs to be built again: a box target changed what it is drawn from. */
  onRebuild: ((group: Group) => void) | null = null;

  /** `root` holds every group: inside a fixed or sticky element, they are drawn on the fixed layer. */
  constructor({ container = document.body }: EngineOptions = {}, root: ParentNode = document) {
    this.styleElement = document.createElement('style');
    this.styleElement.textContent = style;
    document.head.append(this.styleElement);
    this.container = container;
    const fixed = root instanceof Element && pinOf(root) !== null;
    this.canvas = this.createCanvas(!fixed && canFollow);
    this.renderer = createRenderer(this.canvas, () => this.restore());
    if (this.renderer) {
      const layer = { canvas: this.canvas, renderer: this.renderer, drawn: false };
      if (fixed) this.fixed = layer;
      else this.page = layer;
    } else {
      this.canvas.remove();
    }
    this.updateMotionFlag();

    const { signal } = this.events;
    const wake = () => this.wake();
    addEventListener('scroll', event => {
      // Only scrolling that can move a member counts: the page, or an ancestor of one.
      const target = event.target;
      if (target !== document && target !== document.documentElement && !(target instanceof Node && this.contains(target))) return;
      this.scrollDirty = true;
      this.positionsDirty = true;
      wake();
    }, { passive: true, capture: true, signal });
    addEventListener('resize', () => this.resized(), { signal });
    document.fonts?.addEventListener('loadingdone', () => this.refresh(true), { signal });
    for (const type of ['pointermove', 'pointerdown'] as const) {
      addEventListener(type, event => this.trackPointer(event), { passive: true, signal });
    }
    // A finger only acts while it touches; a mouse or a hovering pen until it leaves.
    for (const type of ['pointerup', 'pointercancel'] as const) {
      addEventListener(type, event => {
        if (event.pointerType === 'touch') this.clearPointer();
      }, { passive: true, signal });
    }
    document.documentElement.addEventListener('pointerleave', () => this.clearPointer(), { signal });
    addEventListener('blur', () => this.clearPointer(), { signal });
    this.motion.addEventListener('change', () => {
      this.updateMotionFlag();
      this.refresh(true);
    }, { signal });
    this.scheme.addEventListener('change', () => this.refresh(true), { signal });

    this.visibility = new IntersectionObserver(entries => {
      for (const entry of entries) this.visibleMembers.set(entry.target, entry.isIntersecting);
      for (const group of this.groups) {
        const visible = group.members.some(({ element }) => this.visibleMembers.get(element));
        if (visible && !group.visible) group.invalidate();
        if (!visible && group.visible) this.groupLeft = true;
        group.visible = visible;
      }
      this.positionsDirty = true;
      wake();
    }, { rootMargin: '25% 0px' });
    this.sizes = new ResizeObserver(() => this.resized());
    // Content added or resized above a member moves it without resizing it.
    this.sizes.observe(document.body);
  }

  private createCanvas(follow: boolean): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.className = 'morph-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.toggleAttribute('data-morph-follow', follow);
    this.container.append(canvas);
    return canvas;
  }

  private get layers(): Layer[] {
    return [this.page, this.fixed].filter((layer): layer is Layer => layer !== null);
  }

  /** The renderer a group draws with: the fixed layer's when its particles are held still on screen. */
  private layer(pinned: boolean): Renderer {
    const existing = pinned ? this.fixed : this.page;
    if (existing) return existing.renderer;
    if (this.secondFailed) return this.renderer!;
    const canvas = this.createCanvas(!pinned && canFollow);
    const renderer = createRenderer(canvas, () => this.restore());
    if (!renderer) {
      canvas.remove();
      this.secondFailed = true;
      return this.renderer!;
    }
    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    canvas.hidden = this.canvas.hidden;
    const layer = { canvas, renderer, drawn: false };
    if (pinned) this.fixed = layer;
    else this.page = layer;
    this.pack(this.groups);
    return renderer;
  }

  /** The layer a group is drawn on: its own, or the other one if its own could not be made. */
  private layerOf(group: Group): Layer | null {
    return (group.pinned ? this.fixed ?? this.page : this.page ?? this.fixed);
  }

  get enabled() {
    return !this.destroyed && this.manuallyEnabled && Boolean(this.renderer) && this.motion.matches;
  }

  setEnabled(enabled: boolean) {
    if (this.destroyed || this.manuallyEnabled === enabled) return;
    this.manuallyEnabled = enabled;
    this.updateMotionFlag();
    if (!enabled) for (const layer of this.layers) layer.renderer.begin(0);
    for (const group of this.groups) {
      group.setActive(enabled);
      if (!enabled && group.transitioning) group.seek(group.destination);
    }
    this.refresh(true);
  }

  private updateMotionFlag() {
    const enabled = this.enabled;
    if (enabled) renderingEngines.add(this);
    else renderingEngines.delete(this);
    for (const layer of this.layers) layer.canvas.hidden = !enabled;
    if (!this.renderer) this.canvas.hidden = !enabled;
    document.documentElement.toggleAttribute('data-morph-on', renderingEngines.size > 0);
  }

  /** Whether a scrolled node holds a member (or is the container) of some group. */
  private contains(node: Node): boolean {
    return this.groups.some(group => group.container === node || group.members.some(({ element }) => node.contains(element)));
  }

  private trackPointer(event: PointerEvent) {
    if (event.pointerType === 'touch' && event.type === 'pointermove' && !event.buttons && !this.pointer.inside) return;
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.pointer.movedAt = performance.now();
    this.pointer.inside = true;
    if (this.groups.some(group => group.visible && group.options.pointer !== 'off')) this.wake();
  }

  private clearPointer() {
    if (!this.pointer.inside) return;
    this.pointer.inside = false;
    this.wake();
  }

  /**
   * Builds a group and swaps it in for `previous`, which keeps running meanwhile so its
   * elements never show unmorphed. Nothing changes if the build is stale by then.
   */
  async add(
    name: string, elements: MorphElement[], options: MorphOptions, previous: Group | null = null, isCurrent = () => true,
  ): Promise<Group | null> {
    if (!this.renderer) return null;
    const group = new Group(
      name, elements, options, pinned => this.layer(pinned), () => this.wake(), () => this.enabled, name => this.resolvePattern(name),
    );
    const ready = await group.prepare();
    if (!isCurrent()) return null;
    if (previous) this.remove(previous);
    if (!ready) return null;
    this.pack([...this.groups, group]);
    this.groups.push(group);
    group.setActive(this.manuallyEnabled);
    for (const { element } of group.members) {
      this.visibility.observe(element);
      this.sizes.observe(element);
    }
    if (this.enabled) group.warm();
    this.refresh();
    return group;
  }

  remove(group: Group) {
    const index = this.groups.indexOf(group);
    if (index === -1) return;
    this.groups.splice(index, 1);
    for (const { element } of group.members) {
      this.visibility.unobserve(element);
      this.sizes.unobserve(element);
      this.visibleMembers.delete(element);
    }
    group.destroy();
    this.pack(this.groups);
    this.wake();
  }

  /** Lays groups out back to back in the buffers of every layer, so any group can draw on either. */
  private pack(groups: Group[]) {
    const total = groups.reduce((sum, group) => sum + group.count, 0);
    for (const { renderer } of this.layers) renderer.reserve(total);
    let first = 0;
    for (const group of groups) {
      group.first = first;
      for (const { renderer } of this.layers) renderer.setVariation(first, group.variation);
      group.invalidate();
      first += group.count;
    }
  }

  private restore() {
    for (const group of this.groups) group.contextRestored();
    this.pack(this.groups);
    this.wake();
  }

  /** Drops a group that fails, so its elements show again and the others keep running. */
  private attempt(group: Group, work: () => void) {
    try {
      work();
    } catch (error) {
      console.warn(`[moteflux] Removing the group "${group.name}":`, error);
      this.remove(group);
    }
  }

  /** Sizes changed: lay out at once, and sample targets again once they hold still. */
  private resized() {
    this.resizedAt = performance.now();
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.refresh(), SETTLE);
    this.refresh();
  }

  /**
   * Re-measures everything on the next frame. With `force`, text is laid out again even where
   * sizes did not change, to catch new fonts, colors or styles.
   */
  refresh(force = false) {
    this.forceLayout ||= force;
    this.obstacleElements = null;
    this.layoutDirty = true;
    this.positionsDirty = true;
    this.scrollDirty = true;
    this.wake();
  }

  wake() {
    if (this.destroyed) return;
    this.frame ||= requestAnimationFrame(now => this.tick(now));
  }

  /** `[data-morph-obstacle]` elements were added or removed. */
  watchObstacles() {
    this.obstacleElements = null;
    this.wake();
  }

  /** Measures `[data-morph-obstacle]` elements. Returns whether any appeared, moved or left. */
  private readObstacles(): boolean {
    const previous = new Map(this.obstacles.map(obstacle => [obstacle.element, obstacle]));
    let changed = false;
    let inView = false;
    // A quarter of the viewport around it, like the visibility of groups.
    const margin = innerHeight / 4;
    this.obstacles = [];
    this.obstacleElements ??= Array.from(document.querySelectorAll(OBSTACLE));
    for (const element of this.obstacleElements) {
      if (!element.isConnected || !element.matches(OBSTACLE)) continue;
      const rect = element.getBoundingClientRect();
      const radius = Math.min(rect.width, rect.height) / 2;
      if (!radius) continue;
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const last = previous.get(element);
      changed ||= !last || last.x !== x || last.y !== y || last.radius !== radius;
      inView ||= rect.bottom > -margin && rect.top < innerHeight + margin && rect.right > 0 && rect.left < innerWidth;
      this.obstacles.push({ element, x, y, radius, fromX: last?.x ?? x, fromY: last?.y ?? y });
    }
    this.obstaclesInView = inView;
    return changed || previous.size !== this.obstacles.length;
  }

  private tick(now: number) {
    this.frame = 0;
    const renderer = this.renderer;
    if (!renderer) return;
    // Reads first: layout and scroll.
    if (this.layoutDirty || this.groups.some(group => group.relayout)) {
      const force = this.forceLayout;
      const settling = performance.now() - this.resizedAt < SETTLE;
      for (const group of [...this.groups]) {
        if (!this.layoutDirty && !group.relayout) continue;
        group.relayout = false;
        this.attempt(group, () => group.layout(force, settling));
        if (group.stale && !this.reported.has(group)) {
          this.reported.add(group);
          this.onRebuild?.(group);
        }
      }
      // A group that took a new particle count in place moves the ones after it in the shared buffers.
      if (this.groups.some(group => group.repack)) {
        for (const group of this.groups) group.repack = false;
        this.pack(this.groups);
      }
      this.scrollDirty = true;
      this.layoutDirty = false;
      this.forceLayout = false;
    }
    if (this.scrollDirty) {
      for (const group of this.groups) group.onScroll();
      this.scrollDirty = false;
    }
    for (const group of this.groups) group.advance(now);

    if (!this.enabled) {
      // Clears a frame left by a change in motion preferences.
      if (this.manuallyEnabled) for (const layer of this.layers) layer.renderer.begin(0);
      for (const group of this.groups) {
        group.updateStatic();
        group.emit();
      }
      if (this.groups.some(group => group.transitioning)) this.wake();
      return;
    }

    // The canvas covers the viewport the page lays fixed elements in, which on mobile can
    // differ from the root's client size while toolbars move.
    const root = document.documentElement;
    const width = this.canvas.clientWidth || root.clientWidth;
    const height = this.canvas.clientHeight || root.clientHeight;
    const ratio = Math.min(devicePixelRatio, 2);
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));
    let paint = this.groupLeft;
    this.groupLeft = false;
    for (const { canvas } of this.layers) {
      if (canvas.width === pixelWidth && canvas.height === pixelHeight) continue;
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      paint = true;
    }

    const obstaclesMoved = this.readObstacles();
    let active = false;
    let swaying = false;
    for (const group of [...this.groups]) {
      this.attempt(group, () => {
        if (group.visible && !renderer.lost) {
          paint = group.update(now, this.positionsDirty, this.pointer, this.obstacles, obstaclesMoved, width, height) || paint;
          swaying ||= group.swaying;
        } else {
          group.settleHidden();
        }
        active ||= group.wantsFrame() && (group.visible || group.transitioning);
      });
    }
    this.positionsDirty = false;

    // Idle sway repaints at 30 fps without stepping the simulation.
    if (paint || (swaying && now - this.lastPaint >= 1000 / 30)) {
      for (const layer of this.layers) {
        const groups = this.groups.filter(group => this.layerOf(group) === layer);
        const drawn = groups.some(group => group.visible);
        // A layer nothing draws on is cleared once, then left alone.
        if (!drawn && !layer.drawn) continue;
        layer.drawn = drawn;
        if (layer.renderer.begin(now / 1000)) for (const group of groups) group.draw(layer.renderer, ratio, width, height, now);
      }
      // Drawn at this scroll: the compositor moves the page layer from here as the page scrolls.
      if (canFollow && this.page) this.page.canvas.style.translate = `0 ${scrollY}px`;
      this.lastPaint = now;
    }
    for (const group of this.groups) group.emit();
    // Obstacles can move by any means (drag, CSS animation), so keep watching the ones on screen while
    // particles are visible. Scrolling, or one added to the page, wakes the loop for the others.
    if (active || swaying || (this.obstaclesInView && this.groups.some(group => group.visible))) this.wake();
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.events.abort();
    this.visibility.disconnect();
    this.sizes.disconnect();
    clearTimeout(this.settleTimer);
    for (const group of this.groups.splice(0)) group.destroy();
    for (const layer of this.layers) {
      layer.renderer.destroy();
      layer.canvas.remove();
    }
    this.canvas.remove();
    this.styleElement.remove();
    this.updateMotionFlag();
  }
}
