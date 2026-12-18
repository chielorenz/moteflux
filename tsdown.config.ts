import { mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'tsdown';
import manifest from './package.json' with { type: 'json' };
import { attributes, htmlData, webTypes } from './tools/attributes';

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export default defineConfig({
  entry: {
    index: 'src/index.ts', motions: 'src/motions.ts', particles: 'src/particles.ts',
    patterns: 'src/patterns.ts', presets: 'src/presets.ts',
    // Types only: the attributes, for editors.
    attributes: 'src/attributes.ts',
  },
  // What they add to each framework's elements: declarations as written, which a bundle would lose.
  copy: { from: 'src/attributes/*.d.ts', to: 'dist/attributes' },
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  dts: true,
  minify: true,
  clean: true,
  hooks: {
    // The same attributes for HTML editors.
    'build:done': () => {
      const list = attributes();
      const docs = manifest.homepage.replace(/#.*$/, '#attributes');
      mkdirSync('dist/attributes', { recursive: true });
      writeFileSync('dist/attributes/html-data.json', json(htmlData(list, docs)));
      writeFileSync('dist/web-types.json', json(webTypes(list, docs, manifest.version)));
    },
  },
});
