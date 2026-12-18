import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaults } from '../src/dom/options';
import * as index from '../src/index';
import * as particles from '../src/particles';
import * as patterns from '../src/patterns';
import * as presets from '../src/presets';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const modules: Record<string, object> = {
  moteflux: index, 'moteflux/particles': particles, 'moteflux/patterns': patterns, 'moteflux/presets': presets,
};

/** What GitHub makes of a heading. */
const slug = (heading: string) => heading.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-');

describe('README', () => {
  it('lists every option with its default', () => {
    const section = readme.slice(readme.indexOf('#### Particles'), readme.indexOf('### Ready-made values'));
    const rows = Object.fromEntries([...section.matchAll(/^\| `(\w+)` \| `([^`]+)` \|/gm)].map(([, name, value]) => [name, value]));
    const expected = Object.fromEntries(Object.entries(defaults).map(([name, value]) => [
      name, value === patterns.grid ? 'grid' : typeof value === 'string' ? `'${value}'` : String(value),
    ]));
    expect(rows).toEqual(expected);
  });

  it('lists every ready-made value', () => {
    for (const name of ['particles', 'patterns', 'presets']) {
      // A module may take several rows, as presets do: one for motions, one for looks.
      const rows = [...readme.matchAll(new RegExp(`^\\| \`moteflux/${name}\` \\| (.*?) \\|`, 'gm'))].flatMap(([, row]) => row.split(', '));
      expect(rows.sort()).toEqual(Object.keys(modules[`moteflux/${name}`]).map(value => `\`${value}\``).sort());
    }
  });

  it('imports only what is exported', () => {
    const imports = [...readme.matchAll(/import \{ ([^}]+) \} from '(moteflux[^']*)'/g)];
    expect(imports.length).toBeGreaterThan(5);
    for (const [, names, module] of imports) {
      for (const name of names.split(', ').filter(name => !name.startsWith('type '))) expect(modules[module]).toHaveProperty(name);
    }
  });

  it('links to headings that exist', () => {
    const headings = new Set([...readme.matchAll(/^#+ (.+)$/gm)].map(([, heading]) => slug(heading)));
    for (const [, target] of readme.matchAll(/\]\(#([^)]+)\)/g)) expect(headings).toContain(target);
  });
});
