// A whole project around the settings, to download or to open in StackBlitz.
import manifest from '../../package.json';
import { FRAMEWORKS, documentOf } from './frameworks.js';

/**
 * Until moteflux is on npm the project carries the library's own build (`pnpm build`). Once it is
 * published, put its version here (e.g. `^1.0.0`) and the build is no longer read.
 */
const PUBLISHED = null;
const build = import.meta.glob(
  ['../../dist/*.js', '../../dist/*.d.ts', '../../dist/*.json', '../../dist/attributes/*'],
  { query: '?raw', import: 'default' },
);

/** Without a build there is no library to put in, so a project would not run. */
export const canRun = Boolean(PUBLISHED) || Object.keys(build).length > 0;

const json = value => `${JSON.stringify(value, null, 2)}\n`;

async function library() {
  if (PUBLISHED) return {};
  const { name, version, license, type, exports, 'web-types': webTypes } = manifest;
  const files = await Promise.all(Object.entries(build).map(async ([path, load]) => [`moteflux/${path.slice('../../'.length)}`, await load()]));
  return { 'moteflux/package.json': json({ name, version, license, type, exports, 'web-types': webTypes }), ...Object.fromEntries(files) };
}

// ---- What each framework needs around its component

const config = (plugin, from) => `import { defineConfig } from 'vite';
import ${plugin} from '${from}';

export default defineConfig({ plugins: [${plugin.replace(/[{} ]/g, '')}()] });
`;
/** `types` names the attributes of `framework`'s elements, for editors to suggest `data-morph-*`. */
const tsconfig = (types = [], extra = {}) => json({
  compilerOptions: {
    target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    types: ['vite/client', ...types], strict: true, skipLibCheck: true, noEmit: true, ...extra,
  },
  include: ['src'],
});

/**
 * Where VS Code, and its Svelte extension, find the attributes. Svelte's tools leave `data-*`
 * unchecked, so types cannot do it there.
 */
const editorData = { '.vscode/settings.json': json({ 'html.customData': ['./node_modules/moteflux/dist/attributes/html-data.json'] }) };

const AROUND = {
  html: { files: editorData, dependencies: {}, devDependencies: {} },
  react: {
    entry: 'src/main.tsx',
    files: {
      'src/main.tsx': `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

createRoot(document.querySelector('#app')!).render(<StrictMode><App /></StrictMode>);
`,
      'vite.config.ts': config('react', '@vitejs/plugin-react'),
      'tsconfig.json': tsconfig(['moteflux/attributes/react'], { jsx: 'react-jsx' }),
    },
    dependencies: { react: '^19.3.0', 'react-dom': '^19.3.0' },
    devDependencies: { '@types/react': '^19.3.0', '@types/react-dom': '^19.3.0', '@vitejs/plugin-react': '^5.2.0' },
  },
  vue: {
    entry: 'src/main.ts',
    files: {
      'src/main.ts': "import { createApp } from 'vue';\nimport App from './App.vue';\n\ncreateApp(App).mount('#app');\n",
      'vite.config.ts': config('vue', '@vitejs/plugin-vue'),
      'tsconfig.json': tsconfig(['moteflux/attributes/vue']),
    },
    dependencies: { vue: '^3.5.0' },
    devDependencies: { '@vitejs/plugin-vue': '^6.1.0' },
  },
  svelte: {
    entry: 'src/main.ts',
    files: {
      'src/main.ts': "import { mount } from 'svelte';\nimport App from './App.svelte';\n\nmount(App, { target: document.querySelector('#app')! });\n",
      'vite.config.ts': config('{ svelte }', '@sveltejs/vite-plugin-svelte'),
      'tsconfig.json': tsconfig(),
      ...editorData,
    },
    dependencies: {},
    devDependencies: { svelte: '^5.61.0', '@sveltejs/vite-plugin-svelte': '^6.2.0' },
  },
};

/** The path of the file to open, and every file of the project by path. */
export async function projectFiles(framework, scene) {
  const { entry, files, dependencies, devDependencies } = AROUND[framework];
  const own = FRAMEWORKS[framework](scene);
  return [own[0].path, {
    ...Object.fromEntries(own.map(({ path, text }) => [path, text])),
    ...(entry ? { 'index.html': documentOf(scene, `<div id="app"></div>\n<script type="module" src="/${entry}"></script>`) } : {}),
    ...files,
    'package.json': json({
      name: `moteflux-${framework}`,
      private: true,
      type: 'module',
      scripts: { dev: 'vite', build: 'vite build' },
      dependencies: { moteflux: PUBLISHED ?? 'file:./moteflux', ...dependencies },
      // Vite 7: the bundler of Vite 8 is a native program, which StackBlitz can only emulate.
      devDependencies: { vite: '^7.3.0', ...(entry ? { typescript: '^5.9.0' } : {}), ...devDependencies },
      stackblitz: { startCommand: 'npm run dev' },
    }),
    ...await library(),
  }];
}

/** Posts the files to StackBlitz, which opens them as a new project in its own tab. */
export function openInStackBlitz(framework, openFile, files) {
  const form = document.createElement('form');
  form.method = 'post';
  form.target = '_blank';
  form.action = `https://stackblitz.com/run?file=${encodeURIComponent(openFile)}`;
  const add = (name, value) => {
    // A textarea, unlike an input, keeps line breaks.
    form.append(Object.assign(document.createElement('textarea'), { name, value }));
  };
  add('project[title]', `moteflux playground (${framework})`);
  add('project[template]', 'node');
  for (const [path, text] of Object.entries(files)) add(`project[files][${path}]`, text);
  form.hidden = true;
  document.body.append(form);
  form.submit();
  form.remove();
}
