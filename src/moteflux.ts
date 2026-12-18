import { Engine, type EngineOptions } from './dom/engine';
import type { Group, MorphElement } from './dom/group';
import type { PatternFunction } from './core/patterns';
import {
  ATTRIBUTE_OPTIONS, BASE_REGISTRIES, defaults, patternNamed, readGroupAttributes, registered, sanitizeOptions, warnOnce,
  type MorphOptions, type Preset, type Registries,
} from './dom/options';
import type { ParticleSource } from './dom/sprite';

/** What `moteflux()` takes: any of the group options, for every group, and these. */
export interface MotefluxOptions extends Partial<MorphOptions>, EngineOptions {
  /**
   * Patterns that attributes and options can name: `data-morph-pattern="spiral"` once
   * `{ spiral }` is here. `import * as patterns from 'moteflux/patterns'` makes all of them nameable.
   */
  patterns?: Readonly<Record<string, PatternFunction>>;
  /** Particles that attributes and options can name, e.g. `data-morph-particle="ring"`. See `moteflux/particles`. */
  particles?: Readonly<Record<string, ParticleSource>>;
  /**
   * Presets that `data-morph-preset` can name, on any element of a group: motions and looks from
   * `moteflux/presets`, or your own. It takes several, e.g. `"bubbles float"`; single `data-morph-*`
   * options on the group still win over them.
   */
  presets?: Readonly<Record<string, Preset>>;
  /** Where to look for `[data-morph-group]` (default: document). */
  root?: ParentNode;
  /**
   * Watch the DOM: new or removed groups, edits to members (text, SVG content) rebuild them and
   * `data-morph-*` options apply when they change.
   */
  observe?: boolean;
}

/**
 * A group by name. It stays valid across rebuilds (new members, edited text, a new
 * particle count or spacing); calls made while a group is not ready are ignored.
 */
export interface MorphGroupHandle {
  /** Its `data-morph-group`. */
  readonly name: string;
  /** Whether it is built and can morph. */
  readonly ready: boolean;
  /** The elements of the group, in order: its states. */
  readonly elements: readonly MorphElement[];
  /** The current position, from 0 to `elements.length - 1`: 1.5 is halfway between the second and third state. */
  readonly progress: number;
  /** The state it is at, or heading to. */
  readonly index: number;
  /**
   * Morphs straight to a state. Resolves true once the particles have formed it and come to
   * rest (at once without motion), false if another `goTo`, a `seek` or a rebuild comes first.
   */
  goTo(index: number): Promise<boolean>;
  /**
   * Jumps to a position, such as 1.5, from 0 to `elements.length - 1`. Use it to tie the morph to
   * a slider or a timeline of your own. With a scroll navigation it holds until the next scroll.
   */
  seek(progress: number): void;
  /** Changes any option of this group; it wins over attributes, presets and `moteflux()`. */
  configure(options: Partial<MorphOptions>): Promise<void>;
  /** Draws every element of the group again. Call it after drawing on a `<canvas>`. */
  rebuild(): Promise<void>;
  /**
   * `progress` on every change of progress, `change` with the index it heads to, `settled`
   * with the index the particles came to rest on, `ready` with the member count after each
   * build. Listeners survive rebuilds.
   */
  on(type: MorphEvent, listener: (value: number) => void): () => void;
}

/**
 * What a group handle can listen to with `on()`: `progress` (gets the progress), `change` (the
 * index it heads to), `settled` (the index it came to rest on), `ready` (the number of states).
 */
export type MorphEvent = 'progress' | 'change' | 'settled' | 'ready';

/** What `moteflux()` returns: the groups it found, and switches for all of them. */
export interface Moteflux {
  /** The named group's handle, once its current build settles. Throws if no element has that group. */
  group(name: string): Promise<MorphGroupHandle>;
  /**
   * Re-scans the DOM and re-measures every group, drawing text again in its current font and
   * color. Call it after style changes the library cannot see (a theme class, a stylesheet).
   */
  refresh(): Promise<void>;
  /** Shows the original elements for every group in this instance. */
  disable(): void;
  /** Restores particle rendering when WebGL and the user's motion preferences allow it. */
  enable(): void;
  /** Whether particle rendering is enabled, including by the user's motion preferences. */
  readonly enabled: boolean;
  /** Stops for good: removes the canvases, the listeners and the styles, and shows the elements. */
  destroy(): void;
}

type Listener = (value: number) => void;

interface Entry {
  elements: MorphElement[];
  options: Partial<MorphOptions>;
  group: Group | null;
  build: Promise<void>;
  version: number;
  listeners: Record<MorphEvent, Set<Listener>>;
  handle: MorphGroupHandle;
  /** Seek target to restore after a rebuild. */
  resume: number;
}

function collect(root: ParentNode): Map<string, MorphElement[]> {
  const groups = new Map<string, MorphElement[]>();
  for (const element of root.querySelectorAll<MorphElement>('[data-morph-group]')) {
    const name = element.getAttribute('data-morph-group')!;
    groups.set(name, [...(groups.get(name) ?? []), element]);
  }
  for (const elements of groups.values()) {
    const order = (element: MorphElement) => Number(element.dataset.morphOrder) || 0;
    elements.sort((a, b) => order(a) - order(b));
  }
  return groups;
}

/** Whether new options change how many particles a group has, which takes a rebuild. */
const resizes = (a: MorphOptions, b: MorphOptions) => a.spacing !== b.spacing || (!(a.spacing > 0) && a.count !== b.count);

const sameMembers = (a: readonly Element[], b: readonly Element[]) =>
  a.length === b.length && a.every((element, index) => element === b[index]);

/** Whether any node is, or holds, an element matching `selector`. */
const holds = (nodes: readonly Node[], selector: string) =>
  nodes.some(node => node instanceof Element && (node.matches(selector) || node.querySelector(selector) !== null));

const kebab = (key: string) => key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
/** Attributes holding a group's options, on any of its elements. */
const OPTION_ATTRIBUTES = new Set([...ATTRIBUTE_OPTIONS, 'preset'].map(key => `data-morph-${kebab(key)}`));

/**
 * Morphs every `[data-morph-group]` set of elements into one particle system.
 * Elements of a group are its states, in DOM order (or `data-morph-order`).
 */
export function moteflux({
  root = document, observe = true, container, patterns = {}, particles = {}, presets = {}, ...overrides
}: MotefluxOptions = {}): Moteflux {
  const engine = new Engine({ container }, root);
  const registries: Registries = {
    patterns: { ...BASE_REGISTRIES.patterns, ...patterns },
    particles: { ...BASE_REGISTRIES.particles, ...particles },
  };
  // data-morph-pattern on any member names a registered pattern.
  engine.resolvePattern = name => patternNamed(name, registries);

  /** The presets a group names with `data-morph-preset`, e.g. a look and a motion: later ones win. */
  const presetsNamed = (names: string | undefined): Preset => Object.assign({}, ...(names ?? '').split(/\s+/).filter(Boolean).map(name => {
    const found = registered(presets, name);
    if (!found) {
      warnOnce(`No preset named "${name}". Register it with moteflux({ presets }), e.g. import * as presets from 'moteflux/presets'.`);
    }
    return found ?? {};
  }));
  const entries = new Map<string, Entry>();
  let destroyed = false;
  let scanning: Promise<void> = Promise.resolve();

  const optionsFor = (entry: Entry): MorphOptions => {
    const { preset, options } = readGroupAttributes(entry.handle.name, entry.elements);
    return sanitizeOptions({ ...defaults, ...overrides, ...presetsNamed(preset), ...options, ...entry.options }, registries);
  };

  // A group whose box targets changed their drawing is built again.
  engine.onRebuild = group => {
    for (const entry of entries.values()) if (entry.group === group) void rebuild(entry);
  };

  /** Applies the current options; a new particle count takes a rebuild. */
  function reconfigure(entry: Entry): Promise<void> {
    const next = optionsFor(entry);
    if (!entry.group || resizes(next, entry.group.options)) return rebuild(entry);
    entry.group.configure(next);
    return Promise.resolve();
  }

  function rebuild(entry: Entry): Promise<void> {
    const version = ++entry.version;
    const previous = entry.build;
    entry.build = (async () => {
      await previous;
      const isCurrent = () => version === entry.version && !destroyed && entries.has(entry.handle.name);
      // A newer rebuild was queued meanwhile: let it do the work.
      if (!isCurrent()) return;
      const replaced = entry.group;
      const group = await engine.add(entry.handle.name, entry.elements, optionsFor(entry), replaced, isCurrent);
      if (!isCurrent()) return;
      if (replaced) entry.resume = replaced.progress;
      entry.group = group;
      if (!group) return;
      // Options may have changed during the build; a new count or spacing queues its own rebuild.
      const options = optionsFor(entry);
      if (!resizes(options, group.options)) group.configure(options);
      group.seek(Math.min(entry.resume, group.members.length - 1));
      for (const type of ['progress', 'change', 'settled'] as const) {
        group.on(type, value => entry.listeners[type].forEach(listener => listener(value)));
      }
      entry.listeners.ready.forEach(listener => listener(group.members.length));
    })().catch(error => {
      // A rejected build would block this group's later rebuilds and every other group's callers.
      console.warn(`[moteflux] Could not build "${entry.handle.name}":`, error);
    });
    return entry.build;
  }

  function createEntry(name: string, elements: MorphElement[]): Entry {
    const entry: Entry = {
      elements, options: {}, group: null, build: Promise.resolve(), version: 0, resume: 0,
      listeners: { progress: new Set(), change: new Set(), settled: new Set(), ready: new Set() },
      handle: null as never,
    };
    entry.handle = {
      name,
      get ready() {
        return Boolean(entry.group?.ready);
      },
      get elements() {
        return entry.group?.members.map(member => member.element) ?? entry.elements;
      },
      get progress() {
        return entry.group?.progress ?? entry.resume;
      },
      get index() {
        return entry.group?.destination ?? Math.round(entry.resume);
      },
      goTo(index) {
        if (destroyed) return Promise.resolve(false);
        if (entry.group) return entry.group.goTo(index, engine.enabled);
        if (!Number.isInteger(index) || index < 0 || index >= entry.elements.length) return Promise.resolve(false);
        // Not built yet: the build starts there.
        entry.resume = index;
        return entry.build.then(() => (entry.group ? entry.group.goTo(index, engine.enabled) : !destroyed));
      },
      seek(value) {
        if (destroyed) return;
        if (entry.group) entry.group.seek(value);
        else entry.resume = value;
      },
      async configure(options) {
        if (destroyed) return;
        entry.options = { ...entry.options, ...options };
        await reconfigure(entry);
      },
      rebuild: () => (destroyed ? Promise.resolve() : rebuild(entry)),
      on(type, listener) {
        entry.listeners[type].add(listener);
        return () => entry.listeners[type].delete(listener);
      },
    };
    return entry;
  }

  function scan(): Promise<void> {
    const found = collect(root);
    for (const [name, entry] of entries) {
      if (found.has(name)) continue;
      entries.delete(name);
      entry.version++;
      if (entry.group) engine.remove(entry.group);
      entry.group = null;
    }
    for (const [name, elements] of found) {
      let entry = entries.get(name);
      if (entry && sameMembers(entry.elements, elements)) continue;
      if (!entry) {
        entry = createEntry(name, elements);
        entries.set(name, entry);
      }
      entry.elements = elements;
      void rebuild(entry);
    }
    scanning = Promise.all([...entries.values()].map(entry => entry.build)).then(() => undefined);
    return scanning;
  }

  let observer: MutationObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (observe) {
    let rescan = false;
    const edited = new Set<Entry>();
    const reconfigured = new Set<Entry>();
    const resampled = new Set<Entry>();
    const live = (entry: Entry) => entries.get(entry.handle.name) === entry;
    const flush = () => {
      timer = undefined;
      if (rescan) void scan();
      for (const entry of edited) if (live(entry)) void rebuild(entry);
      for (const entry of reconfigured) if (live(entry) && !edited.has(entry)) void reconfigure(entry);
      for (const entry of resampled) if (live(entry) && !edited.has(entry)) entry.group?.resample();
      rescan = false;
      edited.clear();
      reconfigured.clear();
      resampled.clear();
    };
    observer = new MutationObserver(records => {
      for (const record of records) {
        const target = record.target instanceof Element ? record.target : record.target.parentElement;
        const nodes = [...record.addedNodes, ...record.removedNodes];
        const attribute = record.type === 'attributes' ? record.attributeName : null;
        if (attribute === 'data-morph-group' || attribute === 'data-morph-order' || holds(nodes, '[data-morph-group]')) rescan = true;
        // A new obstacle must wake the engine.
        if (attribute === 'data-morph-obstacle' || holds(nodes, '[data-morph-obstacle]')) engine.watchObstacles();
        if (attribute === 'data-morph-group' || attribute === 'data-morph-order' || attribute === 'data-morph-obstacle') continue;
        const member = target?.closest('[data-morph-group]');
        if (!member) continue;
        for (const entry of entries.values()) {
          if (!entry.elements.includes(member as MorphElement)) continue;
          if (attribute === 'data-morph-pattern') {
            resampled.add(entry);
          } else if (attribute && OPTION_ATTRIBUTES.has(attribute)) {
            // Options are the member's own attributes, not those of something inside it.
            if (record.target === member) reconfigured.add(entry);
          } else {
            // Text, shape or container edits rebuild the group.
            edited.add(entry);
          }
        }
      }
      if ((rescan || edited.size || reconfigured.size || resampled.size) && !timer) timer = setTimeout(flush, 120);
    });
    observer.observe(root instanceof Document ? root.documentElement : root as Node, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: [
        'data-morph-group', 'data-morph-order', 'data-morph-obstacle', 'data-morph-pattern',
        'data-morph-container', ...OPTION_ATTRIBUTES,
      ],
    });
  }
  void scan();

  return {
    async group(name) {
      await scanning;
      let entry = entries.get(name);
      if (!entry) {
        await scan();
        entry = entries.get(name);
      }
      if (!entry) throw new Error(`No [data-morph-group="${name}"] elements found.`);
      await entry.build;
      return entry.handle;
    },
    refresh: async () => {
      if (destroyed) return;
      await scan();
      engine.refresh(true);
    },
    disable() {
      engine.setEnabled(false);
    },
    enable() {
      engine.setEnabled(true);
    },
    get enabled() {
      return engine.enabled;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer?.disconnect();
      clearTimeout(timer);
      engine.destroy();
      for (const entry of entries.values()) entry.group = null;
      entries.clear();
    },
  };
}
