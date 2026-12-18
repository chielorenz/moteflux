// The `data-morph-*` attributes for HTML editors, written at build time: the descriptions come
// from src/attributes.ts, the values from the library's own constants.
import { readFileSync } from 'node:fs';
import { choices, defaults } from '../src/dom/options';

export interface Attribute {
  name: string;
  /** Markdown. */
  description: string;
  /** The values an editor can suggest; null for an attribute that takes none. */
  values: readonly string[] | null;
}

const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** Values worth suggesting for an option; free text (CSS easing included) and numbers have none. */
function valuesOf(key: string): readonly string[] {
  if (key === 'particle') return ['circle'];
  if (typeof defaults[key as keyof typeof defaults] === 'boolean') return ['true', 'false'];
  return choices[key] ?? [];
}

/** The JSDoc of each `'data-morph-…'` property in a declaration, as one paragraph. */
function descriptions(source: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, comment, name] of source.matchAll(/\/\*\*([\s\S]*?)\*\/\s*'(data-morph-[a-z-]+)'\?:/g)) {
    const text = comment.split('\n').map(line => line.replace(/^\s*\*\s?/, '').trim()).filter(Boolean).join(' ');
    found.set(name, text);
  }
  return found;
}

/** Every attribute moteflux reads, in the order of src/attributes.ts. */
export function attributes(source = readFileSync(new URL('../src/attributes.ts', import.meta.url), 'utf8')): Attribute[] {
  return [...descriptions(source)].map(([name, description]) => {
    const key = camel(name.slice('data-morph-'.length));
    let values: readonly string[] | null = key in defaults ? valuesOf(key) : [];
    if (name === 'data-morph-pattern') values = ['grid'];
    if (name === 'data-morph-obstacle') values = null;
    return { name, description, values };
  });
}

/** For VS Code (and the editors that read its format, such as the Vue and Svelte extensions). */
export function htmlData(list: Attribute[], docs: string) {
  return {
    version: 1.1,
    globalAttributes: list.map(({ name, description, values }) => ({
      name,
      description: { kind: 'markdown', value: description },
      ...(values === null ? { valueSet: 'v' } : values.length ? { values: values.map(value => ({ name: value })) } : {}),
      references: [{ name: 'moteflux', url: docs }],
    })),
  };
}

/** For JetBrains IDEs, which find it through `web-types` in package.json. */
export function webTypes(list: Attribute[], docs: string, version: string) {
  return {
    $schema: 'https://json.schemastore.org/web-types',
    name: 'moteflux',
    version,
    'description-markup': 'markdown',
    contributions: {
      html: {
        attributes: list.map(({ name, description, values }) => ({
          name,
          description,
          'doc-url': docs,
          value: values === null ? { kind: 'no-value' } : { kind: 'plain', type: 'string', required: true },
          ...(values?.length ? { values: values.map(value => ({ name: value })) } : {}),
        })),
      },
    },
  };
}
