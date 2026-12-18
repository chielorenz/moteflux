// The settings as a file, and the smallest page that uses them: plain, or in React, Vue or Svelte.
//
// Each framework takes a scene and returns its files, the first being the one to open:
// { path, text }. project.js puts the rest of a project around them.
//
// scene: {
//   scrolls: boolean, options: [{ text: 'key: value' or '...preset', section? }],
//   imports: [{ name, from }], functions: [{ name, type, source }],
// }

const indent = (text, by) => text.replace(/^(?=.)/gm, ' '.repeat(by));

/** The lines inside the settings' braces: presets first, then each section under its name. */
function body(options) {
  if (!options.length) return '';
  let current;
  const lines = options.map(({ text, section }, index) => {
    const opens = section && section !== current;
    current = section ?? current;
    // A blank line between groups, none before the first.
    return `${opens && index ? '\n' : ''}${opens ? `  // ${section}\n` : ''}  ${text},`;
  });
  return `\n${lines.join('\n')}\n`;
}

/** The settings alone, to pass to `moteflux()`. */
export function configFile({ options, imports, functions }, typed = true) {
  const types = ['MotefluxOptions', ...functions.map(({ type }) => type)];
  const blocks = [
    [
      ...(typed ? [`import type { ${types.join(', ')} } from 'moteflux';`] : []),
      // One line per module, its names in the order they are used.
      ...[...Map.groupBy(imports, ({ from }) => from)].map(([from, names]) => `import { ${names.map(({ name }) => name).join(', ')} } from '${from}';`),
    ].join('\n'),
    // In JavaScript the types come from JSDoc, which editors read as well.
    ...functions.map(({ name, type, source }) => (typed
      ? source.replace(`const ${name} =`, `const ${name}: ${type} =`)
      : `/** @type {import('moteflux').${type}} */\n${source}`)),
    `${typed ? '' : "/** @type {import('moteflux').MotefluxOptions} */\n"}export const config${typed ? ': MotefluxOptions' : ''} = {${body(options)}};\n`,
  ];
  return { path: `moteflux.config.${typed ? 'ts' : 'js'}`, text: blocks.filter(Boolean).join('\n\n') };
}

// ---- The page

const SHAPES = `<h2 data-morph-group="demo">Hello</h2>
<svg data-morph-group="demo" viewBox="0 0 10 10" width="200" fill="tomato">
  <circle cx="5" cy="5" r="5" />
</svg>
<h2 data-morph-group="demo">World</h2>`;
/** `click` is the attribute that makes the button work, where the markup holds it. */
const shapes = ({ scrolls }, click) => (scrolls ? SHAPES : `${SHAPES}\n<button ${click}>Next</button>`);

const SCROLLED = `main { display: grid; justify-items: center; gap: 70vh; padding-block: 30vh; font: 4rem sans-serif; }`;
const STACKED = `body { margin: 0; }
main { display: grid; place-items: center; place-content: center; min-height: 100vh; font: 4rem sans-serif; }
/* On top of each other, to morph in place. */
[data-morph-group] { grid-area: 1 / 1; }`;

export const documentOf = ({ scrolls }, body) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>moteflux</title>
  <style>
${indent(scrolls ? SCROLLED : STACKED, 4)}
  </style>
</head>
<body>
${indent(body, 2)}
</body>
</html>
`;

const ADVANCE = 'demo.goTo((demo.index + 1) % demo.elements.length);';
/** What the button of a component calls. */
const next = morph => `async function next() {
  const demo = await ${morph}.group('demo');
  ${ADVANCE}
}`;

// ---- Frameworks

function plain(scene) {
  const start = scene.scrolls ? 'moteflux(config);' : `const morph = moteflux(config);
const demo = await morph.group('demo');
document.querySelector('#next').onclick = () => ${ADVANCE}`;
  const text = documentOf(scene, `<main>
${indent(shapes(scene, 'id="next"'), 2)}
</main>

<script type="module">
  import { moteflux } from 'moteflux';
  import { config } from './moteflux.config.js';

${indent(start, 2)}
</script>`);
  return [{ path: 'index.html', text }, configFile(scene, false)];
}

/** A component's imports: those of its framework, the library and the settings. */
const imports = (framework, type) => `${framework}
import { moteflux${type ? ', type Moteflux' : ''} } from 'moteflux';
import { config } from './moteflux.config';`;

/** The component and, next to it, the settings. */
function component(path, text, scene) {
  const config = configFile(scene);
  return [{ path: `src/${path}`, text }, { ...config, path: `src/${config.path}` }];
}

function react(scene) {
  const { scrolls } = scene;
  const start = scrolls ? `  useEffect(() => {
    const morph = moteflux(config);
    return () => morph.destroy();
  }, []);` : `  const morph = useRef<Moteflux>(null);

  useEffect(() => {
    morph.current = moteflux(config);
    return () => morph.current?.destroy();
  }, []);

${indent(next('morph.current!'), 2)}`;
  return component('App.tsx', `${imports(`import { useEffect${scrolls ? '' : ', useRef'} } from 'react';`, !scrolls)}

export default function App() {
${start}

  return (
    <main>
${indent(shapes(scene, 'onClick={next}'), 6)}
    </main>
  );
}
`, scene);
}

function vue(scene) {
  return component('App.vue', `<script setup lang="ts">
${imports("import { onBeforeUnmount, onMounted } from 'vue';", true)}

let morph: Moteflux;
onMounted(() => { morph = moteflux(config); });
onBeforeUnmount(() => morph.destroy());
${scene.scrolls ? '' : `\n${next('morph')}\n`}</script>

<template>
  <main>
${indent(shapes(scene, '@click="next"'), 4)}
  </main>
</template>
`, scene);
}

function svelte(scene) {
  const { scrolls } = scene;
  const script = `${imports("import { onMount } from 'svelte';", !scrolls)}

${scrolls ? '' : 'let morph: Moteflux;\n'}onMount(() => {
  ${scrolls ? 'const ' : ''}morph = moteflux(config);
  return () => morph.destroy();
});${scrolls ? '' : `\n\n${next('morph')}`}`;
  return component('App.svelte', `<script lang="ts">
${indent(script, 2)}
</script>

<main>
${indent(shapes(scene, 'onclick={next}'), 2)}
</main>
`, scene);
}

export const FRAMEWORKS = { html: plain, react, vue, svelte };
