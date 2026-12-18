import { describe, expect, it } from 'vitest';
import { defaults } from '../src/dom/options';
import { attributes, htmlData } from '../tools/attributes';

const kebab = (key: string) => key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

describe('attributes for HTML editors', () => {
  const list = attributes();
  const named = (name: string) => list.find(attribute => attribute.name === name);

  it('lists every attribute moteflux reads, each described', () => {
    const options = Object.keys(defaults).filter(key => key !== 'pattern').map(key => `data-morph-${kebab(key)}`);
    const own = ['group', 'order', 'pattern', 'preset', 'container', 'obstacle'].map(name => `data-morph-${name}`);
    expect(list.map(attribute => attribute.name).sort()).toEqual([...options, ...own].sort());
    expect(list.filter(attribute => attribute.description.length < 10)).toEqual([]);
  });

  it('suggests the values the library accepts', () => {
    expect(named('data-morph-navigation')?.values).toEqual(['scrub', 'snap', 'manual']);
    expect(named('data-morph-pointer')?.values).toEqual(['off', 'move', 'hover']);
    expect(named('data-morph-solid')?.values).toEqual(['true', 'false']);
    expect(named('data-morph-easing')?.values).toEqual([]);
    expect(named('data-morph-dot-size')?.values).toEqual([]);
    expect(named('data-morph-obstacle')?.values).toBeNull();
  });

  it('writes them in the format of VS Code', () => {
    const data = htmlData(list, 'https://example.com');
    expect(data.globalAttributes.find(attribute => attribute.name === 'data-morph-obstacle')).toMatchObject({ valueSet: 'v' });
    expect(data.globalAttributes.find(attribute => attribute.name === 'data-morph-dot-size')).toMatchObject({
      description: { kind: 'markdown', value: 'Dot diameter in CSS pixels.' },
    });
  });
});
