import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaults, readDataOptions, readGroupAttributes, sanitizeOptions, type Registries } from '../src/dom/options';
import * as particles from '../src/particles';
import * as patterns from '../src/patterns';
import * as presets from '../src/presets';

const read = (dataset: Record<string, string>) => readDataOptions({ dataset } as unknown as HTMLElement);

describe('readDataOptions', () => {
  it('parses every kind of option', () => {
    expect(read({ morphDotSize: '5', morphSpin: 'true', morphKeepInView: 'false', morphNavigation: 'snap', morphParticle: 'star', morphEasing: 'linear' }))
      .toEqual({ dotSize: 5, spin: true, keepInView: false, navigation: 'snap', particle: 'star', easing: 'linear' });
  });

  it('reads an attribute for each default but the pattern, which is the element\'s own', () => {
    const { pattern, ...group } = defaults;
    const dataset = Object.fromEntries(Object.entries(group).map(([key, value]) => [`morph${key[0].toUpperCase()}${key.slice(1)}`, String(value)]));
    expect(read({ ...dataset, morphPattern: 'grid' })).toEqual(group);
  });

  it('reads an endless trail, but no other endless option', () => {
    expect(read({ morphTrail: 'Infinity', morphTrailShare: '0.3', morphDuration: 'Infinity' })).toEqual({ trail: Infinity, trailShare: 0.3 });
    const result = sanitizeOptions({ ...defaults, trail: Infinity, trailLength: 3, trailShare: -1 });
    expect(result).toMatchObject({ trail: Infinity, trailLength: 1, trailShare: defaults.trailShare });
    expect(sanitizeOptions({ ...defaults, trailShare: 2 }).trailShare).toBe(1);
  });

  it('ignores invalid values', () => {
    expect(read({ morphCount: 'many', morphFade: '', morphSolid: 'yes', morphPointer: 'on', morphParticle: '' })).toEqual({});
  });

  it('keeps names, which moteflux resolves, and leaves data-morph-preset and the element\'s own pattern', () => {
    expect(read({ morphPattern: 'zigzag', morphParticle: 'ring' })).toEqual({ particle: 'ring' });
    expect(read({ morphPreset: 'bouncy' })).toEqual({});
  });
});

describe('readGroupAttributes', () => {
  /** An element with these `data-morph-*` attributes, by their dataset names. */
  const element = (dataset: Record<string, string>) => ({
    dataset,
    getAttribute: (name: string) => dataset[name.slice(5).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] ?? null,
  }) as unknown as HTMLElement;
  const warnings = () => vi.mocked(console.warn).mock.calls.map(call => String(call[0]));
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('takes each attribute from whichever element holds it', () => {
    const group = [element({}), element({ morphDotSize: '6' }), element({ morphPreset: 'bouncy', morphSolid: 'false' })];
    expect(readGroupAttributes('spread', group)).toEqual({ preset: 'bouncy', options: { dotSize: 6, solid: false } });
    expect(readGroupAttributes('spread', [...group].reverse())).toEqual(readGroupAttributes('spread', group));
    expect(warnings()).toEqual([]);
  });

  it('accepts the same value twice, and warns when two elements disagree', () => {
    const group = [element({ morphDotSize: '6', morphPreset: 'jelly' }), element({ morphDotSize: '6.0' }), element({ morphDotSize: '9', morphPreset: 'rigid' })];
    expect(readGroupAttributes('clash', group)).toEqual({ preset: 'jelly', options: { dotSize: 6 } });
    expect(warnings()).toEqual([
      '[moteflux] Group "clash" has data-morph-preset="jelly" on its element 1 and "rigid" on its element 3: using "jelly". Set it on one element.',
      '[moteflux] Group "clash" has data-morph-dot-size="6" on its element 1 and "9" on its element 3: using "6". Set it on one element.',
    ]);
  });

  it('warns about two containers', () => {
    readGroupAttributes('boxes', [element({ morphContainer: '.a' }), element({ morphContainer: '.b' })]);
    expect(warnings()).toEqual(['[moteflux] Group "boxes" has data-morph-container=".a" on its element 1 and ".b" on its element 2: using ".a". Set it on one element.']);
  });
});

describe('ready-made values', () => {
  // `import * as` registers a whole module, so each must export values of its own kind only.
  it('each module exports its kind of value only', () => {
    for (const [name, pattern] of Object.entries(patterns)) expect(typeof pattern, name).toBe('function');
    for (const [name, particle] of Object.entries(particles)) {
      expect(typeof particle, name).toBe('string');
      expect(particle === 'circle' || particle.startsWith('<svg'), name).toBe(true);
    }
    for (const [name, preset] of Object.entries(presets)) expect(typeof preset, name).toBe('object');
  });

  it('presets are a motion or a look, each setting every option of its kind and nothing else', () => {
    const motion = ['bounce', 'drift', 'duration', 'easing', 'idle', 'spring', 'stagger'];
    const navigation = ['navigation', 'snapRadius', 'anchor', 'hold', 'keepInView'];
    const look = Object.keys(defaults).filter(key => !motion.includes(key) && !navigation.includes(key)).sort();
    const kinds = Object.fromEntries(Object.entries(presets).map(([name, preset]) => {
      const keys = Object.keys(preset).sort();
      return [name, keys.join() === motion.join() ? 'motion' : keys.join() === look.join() ? 'look' : keys.join()];
    }));
    expect(kinds).toEqual({
      standard: 'motion', bouncy: 'motion', rigid: 'motion', float: 'motion', jelly: 'motion', wander: 'motion', linear: 'motion', scatter: 'motion',
      bubbles: 'look', blueprint: 'look', fireflies: 'look', swarm: 'look',
    });
  });

  it('standard motion matches the defaults', () => {
    expect(defaults).toMatchObject(presets.standard);
  });

  it('presets are valid options', () => {
    for (const preset of Object.values(presets)) expect(sanitizeOptions({ ...defaults, ...preset })).toEqual({ ...defaults, ...preset });
  });
});

describe('names', () => {
  const registries: Registries = { patterns: { ...patterns }, particles: { ...particles } };

  it('resolve to what was registered', () => {
    const result = sanitizeOptions({ ...defaults, pattern: 'spiral', particle: 'ring' }, registries);
    expect(result.pattern).toBe(patterns.spiral);
    expect(result.particle).toBe(particles.ring);
  });

  it('grid can always be named', () => {
    expect(sanitizeOptions({ ...defaults, pattern: 'grid' }).pattern).toBe(patterns.grid);
  });

  it('fall back with a hint when nothing was registered under them', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = sanitizeOptions({ ...defaults, pattern: 'hex', particle: 'ring' });
    expect(result.pattern).toBe(patterns.grid);
    expect(result.particle).toBe('circle');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("import * as patterns from 'moteflux/patterns'"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('No particle named "ring"'));
    warn.mockRestore();
  });

  it('ignore what objects inherit', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(sanitizeOptions({ ...defaults, pattern: 'constructor' }, registries).pattern).toBe(patterns.grid);
    warn.mockRestore();
  });

  it('leave markup, URLs and circle alone', () => {
    for (const particle of ['circle', '<svg viewBox="0 0 1 1"/>', 'icons/dot.png', 'https://example.com/dot.svg']) {
      expect(sanitizeOptions({ ...defaults, particle }, registries).particle).toBe(particle);
    }
  });
});

describe('sanitizeOptions', () => {
  it('accepts any particle source and pattern function', () => {
    const draw = () => {};
    const column = () => {};
    expect(sanitizeOptions({ ...defaults, particle: draw, pattern: column })).toMatchObject({ particle: draw, pattern: column });
    expect(sanitizeOptions({ ...defaults, particle: '<svg/>' }).particle).toBe('<svg/>');
  });

  it('keeps valid options', () => {
    const options = { ...defaults, ...presets.bubbles, ...presets.float, navigation: 'snap' as const };
    expect(options.pattern).toBe(patterns.hex);
    expect(sanitizeOptions(options)).toEqual(options);
  });

  it('replaces invalid values and clamps ranges', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = sanitizeOptions({
      ...defaults, count: 2.5, dotSize: 0, duration: -1, idle: NaN, bounce: 3, stagger: -1, hold: 2,
      pattern: 'zigzag' as never, navigation: 'fly' as never, pointer: 1 as never, solid: 'yes' as never, particle: 7 as never,
    });
    expect(result).toEqual({
      // Negative numbers fall back to the default; numbers in a range are clamped to it.
      ...defaults, bounce: 0.9, hold: 1,
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('zigzag'));
    warn.mockRestore();
  });
});
