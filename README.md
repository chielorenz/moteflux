# moteflux

Turns words, logos, icons and photos into each other with particles.

You give two or more elements of your page the same name. moteflux breaks the first into particles
and gathers them into the next, as the page scrolls or when your code asks for it.

- **Real HTML.** Once the particles have formed an element, the element itself is shown: sharp,
  selectable, read by screen readers.
- **Safe by default.** Without WebGL, or for people who prefer reduced motion, the page shows your
  elements as they are.
- **Small.** About 23 KB gzipped, no dependencies, types included. Works with any framework, or none.

It suits section titles that travel down a page, pinned stages that tell a story while the page
scrolls, slides and onboarding steps, icons that change state, and logo reveals.

**Contents:**
[Install](#install) ·
[Quick start](#quick-start) ·
[How it works](#how-it-works) ·
[Guides](#guides) ·
[Reference](#reference) ·
[Browser support and limits](#browser-support-and-limits) ·
[Contributing](#contributing)

## Install

```sh
npm install moteflux
```

It is an ES module. Importing it on a server is fine; call `moteflux()` in the browser.

## Quick start

Give the elements the same `data-morph-group`, then call `moteflux()`:

```html
<h2 data-morph-group="title">Archive</h2>
…
<h2 data-morph-group="title" style="color: tomato">Method</h2>
…
<img data-morph-group="title" src="/photo.jpg" alt="…">

<script type="module">
  import { moteflux } from 'moteflux';

  moteflux();
</script>
```

Scrolling from one to the next now morphs them. (A bare import like this needs a bundler, such as
Vite.)

To move between them from your code instead, turn the scroll off and call `goTo()`:

```js
import { moteflux } from 'moteflux';

const morph = moteflux({ navigation: 'manual' });
const title = await morph.group('title');

await title.goTo(1);   // resolves once the second element has formed
```

The **playground** lets you try every option and export the result, as a configuration or as a
ready project. [Run it locally](#contributing) with `pnpm dev`.

## How it works

- A **group** is the set of elements with the same `data-morph-group`. One set of particles moves
  between them.
- Each element of a group is a **state**, numbered from 0 in the order of the page. An element can
  be text, an inline `<svg>`, an `<img>` or a `<canvas>`.
- **Progress** is where the group is now: `1` is the second state, `1.5` is halfway to the third.
- **Navigation** is what changes the progress: the scroll, or your code.
- **At rest**, the element the particles have formed is shown in their place. The other states are
  invisible, but keep their room in the page.

Changes to the size, the fonts, the text and the elements of the page are picked up on their own.
After a change of style that moteflux cannot see, such as a theme class, call
[`refresh()`](#the-instance).

## Guides

### Scroll between elements

With the default, `navigation: 'scrub'`, the particles follow the scroll: stop halfway, and so do
they. With `'snap'` they finish the shape on their own once it is near.

```js
moteflux({ navigation: 'snap', snapRadius: 0.2 });
```

A state is complete when its element reaches [`anchor`](#navigation), a quarter of the way down the
screen. Raise it to complete the morph earlier in the scroll.

### Pin the shapes while the page scrolls

Put the elements in a `position: sticky` stage, inside a taller track. The scroll through the track
is split evenly between the states, and `anchor` and `hold` no longer apply.

```html
<div style="height: 300vh">
  <div style="position: sticky; top: 0; height: 100vh">
    <h2 data-morph-group="story">One</h2>
    <h2 data-morph-group="story">Two</h2>
    <h2 data-morph-group="story">Three</h2>
  </div>
</div>
```

### Change state from your code

Any event can call `goTo()`. To morph in place, put the elements on top of each other with CSS.

```html
<div class="stack">
  <svg data-morph-group="icon" …>…</svg>
  <svg data-morph-group="icon" …>…</svg>
</div>
<button id="toggle">Toggle</button>

<style>
  .stack { display: grid; }
  .stack > * { grid-area: 1 / 1; }
</style>
```

```js
const morph = moteflux({ navigation: 'manual' });
const icon = await morph.group('icon');

document.querySelector('#toggle').onclick = () => icon.goTo(icon.index === 0 ? 1 : 0);
```

### Choose a look

A preset is a piece of config, ready to spread into yours: a look (the particles, their trail,
how they rest and meet the pointer) or a motion (how they travel). Take one of each, or either
alone, and override any option after them:

```js
import { moteflux } from 'moteflux';
import { fireflies, wander } from 'moteflux/presets';

moteflux({ ...fireflies, ...wander, navigation: 'snap' });
```

A particle or a pattern is a single value: give it to its option.

```js
import { bouncy } from 'moteflux/presets';
import { ring } from 'moteflux/particles';
import { spiral } from 'moteflux/patterns';

moteflux({ ...bouncy, particle: ring, dotSize: 8, pattern: spiral });
```

### Give one group its own options

Options passed to `moteflux()` apply to every group. For a single one, use attributes on any of
its elements, or its handle:

```html
<h2 data-morph-group="title" data-morph-duration="1200" data-morph-dot-size="4">Archive</h2>
```

```js
const title = await morph.group('title');
await title.configure({ duration: 1200, dotSize: 4 });
```

An attribute applies to the whole group wherever it sits, so moving the elements around changes
nothing. Set each one once: if two elements give different values, the first in the group wins and
the console says so.

### Put something in the way

Mark any element as an obstacle and the particles flow around it, even while it moves:

```html
<div class="ball" data-morph-obstacle></div>
```

An obstacle counts as the circle inside its box.

### Use it in React, Vue or Svelte

Call `moteflux()` when the component mounts, on its own element, and `destroy()` when it goes.

<details>
<summary>React</summary>

```tsx
import { useEffect, useRef } from 'react';
import { moteflux } from 'moteflux';

export default function Story() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const morph = moteflux({ root: root.current! });
    return () => morph.destroy();
  }, []);

  return (
    <main ref={root}>
      <h2 data-morph-group="story">One</h2>
      <h2 data-morph-group="story">Two</h2>
    </main>
  );
}
```

</details>

<details>
<summary>Vue</summary>

```vue
<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { moteflux, type Moteflux } from 'moteflux';

const root = useTemplateRef<HTMLElement>('root');
let morph: Moteflux;

onMounted(() => {
  morph = moteflux({ root: root.value! });
});
onBeforeUnmount(() => morph.destroy());
</script>

<template>
  <main ref="root">
    <h2 data-morph-group="story">One</h2>
    <h2 data-morph-group="story">Two</h2>
  </main>
</template>
```

</details>

<details>
<summary>Svelte</summary>

```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import { moteflux } from 'moteflux';

  let root: HTMLElement;

  onMount(() => {
    const morph = moteflux({ root });
    return () => morph.destroy();
  });
</script>

<main bind:this={root}>
  <h2 data-morph-group="story">One</h2>
  <h2 data-morph-group="story">Two</h2>
</main>
```

</details>

## Reference

### `moteflux(options?)`

Finds every group and starts. It takes any of the [options](#options), and these:

| Option | Type | Default | |
|---|---|---|---|
| `root` | `ParentNode` | `document` | Where to look for groups. |
| `observe` | `boolean` | `true` | Follow changes to the page: elements added or removed, edited text, changed attributes. |
| `container` | `HTMLElement` | `document.body` | The element the canvases are added to. A CSS `transform` on it moves them too. |
| `patterns` | `Record<string, PatternFunction>` | `{}` | Patterns that attributes can [name](#names-in-attributes). |
| `particles` | `Record<string, ParticleSource>` | `{}` | Particles that attributes can name. |
| `presets` | `Record<string, Preset>` | `{}` | Motions and looks that attributes can name. |

### The instance

`moteflux()` returns a `Moteflux`:

| Member | |
|---|---|
| `group(name)` | A promise of the group's [handle](#the-group-handle), once it is built. Rejects if no element has that name. |
| `refresh()` | Looks for groups again, measures them, and redraws text in its current font and color. Call it after a change of theme or stylesheet. |
| `disable()` | Hides the particles and shows the original elements. A morph under way reaches its end at once. |
| `enable()` | Brings the particles back, if WebGL and the visitor's settings allow it. |
| `enabled` | Whether particles can be drawn. Read-only. |
| `destroy()` | Removes the canvases, the listeners and the styles. |

While disabled, groups keep their options and listeners, and `goTo()` still changes their state.

### The group handle

`await morph.group(name)` gives a `MorphGroupHandle`. It stays valid when the group is rebuilt, for
example after its text changes.

| Member | |
|---|---|
| `goTo(index)` | Morphs straight to a state. Resolves `true` once it has formed. Resolves `false` if another `goTo()`, a `seek()` or a rebuild comes first, or if there is no such state. |
| `seek(progress)` | Jumps to a position, such as `1.5`. Use it to tie the morph to a slider or a timeline of your own. |
| `configure(options)` | Changes any of the [options](#options) of this group. |
| `rebuild()` | Draws every element of the group again. Call it after drawing on a `<canvas>`. |
| `on(event, listener)` | Listens to an event. Returns a function that stops listening. |
| `index` | The state it is at, or heading to. Read-only. |
| `progress` | The current position, from `0` to `elements.length - 1`. Read-only. |
| `elements` | The elements of the group, in order. Read-only. |
| `ready` | Whether it is built and can morph. Read-only. |
| `name` | Its `data-morph-group`. Read-only. |

With a scroll navigation, `goTo()` and `seek()` hold until the next scroll.

| Event | Fires | The listener gets |
|---|---|---|
| `progress` | whenever the progress changes | the progress |
| `change` | when the group heads to another state | the index of that state |
| `settled` | when the particles have formed a state and come to rest | the index of that state |
| `ready` | after each build | the number of states |

```js
const stop = title.on('settled', index => console.log('formed', index));
```

### Options

Set them in `moteflux()`, in a handle's `configure()`, or as attributes on any element of a
group: `dotSize` becomes `data-morph-dot-size`. When several are set, the strongest wins:

`configure()` → attributes → `data-morph-preset` → `moteflux()` → defaults

Invalid values fall back to the default, with a warning in the console. The defaults are exported
as `defaults`.

#### Particles

| Option | Default | |
|---|---|---|
| `count` | `1024` | How many particles the group has. Smaller elements are denser. Ignored when `spacing` is set. |
| `spacing` | `0` | Distance between particles in px, the same in every element: larger elements get more particles, up to 16384. `0` uses `count`. |
| `particle` | `'circle'` | What a particle looks like: `'circle'`, SVG markup, an image URL, an image or canvas, or a [drawing function](#your-own-particle). |
| `dotSize` | `3.1` | Size of a particle in px. Shapes other than the circle need 6 or more to read. |
| `spin` | `false` | Turn each particle by a random angle. |
| `pattern` | `grid` | How the particles are laid out inside an element: a [pattern function](#your-own-pattern), ready-made or your own. `data-morph-pattern` sets it for one element. |

#### Motion

| Option | Default | |
|---|---|---|
| `duration` | `720` | How long a `goTo()` or a snap takes, in ms. |
| `easing` | `'cubic-bezier(0.25, 1, 0.5, 1)'` | How the speed changes along the way: any CSS timing function, or `t => number`. |
| `stagger` | `0.6` | How spread out the departures are, `0` to `2`. At `0` all the particles leave together; higher, they leave one after the other. |
| `drift` | `0.065` | How much the paths bend sideways. `0` is a straight line, `1` half the width of the screen. |
| `spring` | `100` | How tightly a particle holds to its path, as if on an elastic. Low is loose and lags behind, high is stiff. `0` turns the spring off, and the pointer with it. |
| `bounce` | `0.05` | How far the elastic overshoots before it settles, `0` to `0.9`. |

For an exact `'linear'` or `'steps()'`, also set `spring`, `stagger` and `drift` to `0`.

#### Trail

| Option | Default | |
|---|---|---|
| `trail` | `0` | How long the trace behind a moving particle takes to fade, in ms. `0` leaves none. `Infinity` keeps the whole path until the next state is reached. |
| `trailLength` | `1` | With `trail: Infinity`, how much of the path stays visible: `1` all of it, `0` none. |
| `trailShare` | `1` | How many of the particles leave a trail: `1` all of them, `0.1` one in ten. |

#### Navigation

| Option | Default | |
|---|---|---|
| `navigation` | `'scrub'` | What changes the state. `'scrub'` follows the scroll, `'snap'` follows it and completes a state when near, `'manual'` leaves it to `goTo()` and `seek()`. |
| `snapRadius` | `0.12` | With `'snap'`, how near a state has to be, `0` to `0.5`. |
| `anchor` | `0.24` | How far down the screen an element is when it is complete: `0` is the top, `1` the bottom. |
| `hold` | `0.18` | How much to scroll before the particles leave a state, as a part of the screen. |
| `keepInView` | `true` | While an element is still off screen, gather its particles inside the screen, so the morph can be seen. |

`anchor` and `hold` do not apply inside a [pinned stage](#pin-the-shapes-while-the-page-scrolls).

#### At rest

| Option | Default | |
|---|---|---|
| `solid` | `true` | Show the real element once formed. With `false` the particles stay. |
| `fadeIn` | `520` | How long the element takes to appear over its particles, in ms. |
| `fadeOut` | `144` | How long it takes to turn back into particles, in ms. |
| `idle` | `1.2` | How much the particles sway while they wait, in px. At `0` nothing is drawn until something moves. |

#### Pointer

| Option | Default | |
|---|---|---|
| `pointer` | `'move'` | When the mouse or a finger pushes the particles away: `'off'`, `'move'` (while it moves) or `'hover'` (while it is over them). |
| `pointerRadius` | `100` | How far from the pointer they feel it, in px. |
| `pointerForce` | `82` | How hard they are pushed. |

### Ready-made values

Two kinds. A value answers one option: `ring` is a `particle`, `spiral` a `pattern`. A preset
answers several at once: it is a piece of config to spread, a motion or a look, and sets every
option of its kind, so one replaces another of its kind whole. A bundler leaves out what you do not
import.

| Module | Exports | |
|---|---|---|
| `moteflux/particles` | `circle`, `square`, `triangle`, `hexagon`, `ring`, `cross` | Values for `particle`. |
| `moteflux/patterns` | `grid`, `hex`, `spiral`, `rings`, `halton`, `jitter` | Values for `pattern`. |
| `moteflux/presets` | `standard`, `bouncy`, `rigid`, `float`, `jelly`, `wander`, `linear`, `scatter` | Motions: every [motion](#motion) option, and `idle`. `standard` is the defaults. |
| `moteflux/presets` | `bubbles`, `blueprint`, `fireflies`, `swarm` | Looks: every option of [particles](#particles), [trail](#trail), [rest](#at-rest) and [pointer](#pointer). |

Each look was made with a motion: `bubbles` with `float`, `blueprint` with `linear`, `fireflies`
with `wander`, `swarm` with `scatter`.

### Attributes

| Attribute | On | |
|---|---|---|
| `data-morph-group="name"` | each element | Puts the element in a group. |
| `data-morph-order="n"` | each element | Its place in the group, instead of the order of the page. |
| `data-morph-pattern="name"` | any element | The pattern of that element only, by [name](#names-in-attributes). For the whole group, use the `pattern` option. |
| `data-morph-preset="names"` | one element | Presets for the group, by name: a look, a motion, or both, as `"bubbles float"`. |
| `data-morph-container="selector"` | one element | An ancestor to clip the group's particles to. If it scrolls, the group follows its scroll instead of the page's. |
| `data-morph-…` | one element | Any of the [options](#options) but `pattern`, for the group. |
| `data-morph-obstacle` | anything | Makes the element solid for the particles. |

These are set by moteflux, for your CSS to use:

| Attribute | On | |
|---|---|---|
| `data-morph-on` | `<html>` | Particles can be drawn on this page. |
| `data-morph-ready` | each element | The element is built and belongs to its particles. |
| `data-morph-shown` | one element per group | The element on show, at rest. |

### CSS variables

| Variable | On | |
|---|---|---|
| `--morph-color` | an element of a group | The color of its particles, instead of its text color. |
| `--morph-z` | the page | The `z-index` of the canvases (`10`). |

### Names in attributes

Attributes hold text, so they can only name a pattern, a particle or a preset. Give `moteflux()`
the ones you want to name. `import * as` takes a whole module:

```js
import { moteflux } from 'moteflux';
import * as particles from 'moteflux/particles';
import * as patterns from 'moteflux/patterns';
import * as presets from 'moteflux/presets';

moteflux({ patterns, particles, presets });
```

```html
<h2 data-morph-group="hero" data-morph-preset="fireflies bouncy" data-morph-particle="ring">Archive</h2>
<img data-morph-group="hero" data-morph-pattern="spiral" src="/logo.svg" alt="…">
```

`grid` and `circle` can always be named.

### Your own particle

SVG markup, or a function that draws in a square of side 1 centered on 0:

```js
moteflux({
  particle: '<svg viewBox="0 0 2 2"><rect width="2" height="2" rx=".4"/></svg>',
  dotSize: 6,
});

moteflux({
  particle: context => context.fillRect(-0.5, -0.1, 1, 0.2),
  dotSize: 8,
});
```

A particle takes the color of the point it forms. A drawing in one color, black included, is used
as a plain shape; in a drawing with several, the darker parts shade that color.

### Your own pattern

A function that calls `visit(x, y)` for each point, about one every `spacing` px. Points outside the
shape are dropped for you.

```js
const zigzag = (width, height, spacing, visit) => {
  for (let y = 0; y < height; y += spacing) {
    const shift = (y / spacing) % 2 * spacing / 2;
    for (let x = 0; x < width; x += spacing) visit(x + shift, y);
  }
};

moteflux({ pattern: zigzag });
```

If you need chance, use the `random()` it receives as fifth argument instead of `Math.random()`: an
element is then always laid out the same way.

### Types

`moteflux` exports `Moteflux`, `MotefluxOptions`, `MorphGroupHandle`, `MorphEvent`,
`MorphElement`, `MorphOptions`, `Navigation`, `PointerMode`, `Easing`, `EasingFunction`,
`ParticleSource`, `DrawParticle`, `Context2D`, `PatternFunction` and `EngineOptions`.
`Preset` comes from `moteflux/presets`, and `MorphAttributes` from `moteflux/attributes`.

### Attributes in your editor

The options, the instance and the group handle are typed and described, so your editor suggests
them. For the `data-morph-*` [attributes](#attributes), with their values, tell it where to look.

**React and Vue**: add the attributes to the framework's elements in `tsconfig.json`. A wrong value
is then also a type error.

```json
{ "compilerOptions": { "types": ["moteflux/attributes/react"] } }
```

Use `moteflux/attributes/vue` for Vue. If `types` already lists something, such as `vite/client`,
add it to the list.

**HTML and Svelte**: Svelte's tools do not check `data-*` attributes, so there it is VS Code's
HTML data, which its Vue and Svelte extensions read too. In `.vscode/settings.json`:

```json
{ "html.customData": ["./node_modules/moteflux/dist/attributes/html-data.json"] }
```

JetBrains IDEs find the attributes on their own, through `web-types` in moteflux's `package.json`.

## Browser support and limits

Chrome and Edge 87+, Safari 15.4+, Firefox 125+, with WebGL 1. Elsewhere, with
`prefers-reduced-motion` or with `forced-colors`, nothing is drawn and your elements stay visible.

- **Images** from another domain need CORS headers, or their pixels cannot be read.
- **Text** is drawn in one font and one color per element: an `<em style="color: red">` inside a
  title takes the title's color while it is particles.
- **Skipping states**: a `goTo()` between two that are not next to each other may cross some paths.

## Contributing

You need [Node.js](https://nodejs.org) 22.18+ or 24.11+, and [pnpm](https://pnpm.io). Then:

```sh
git clone https://github.com/chielorenz/moteflux.git
cd moteflux
pnpm install
pnpm dev
```

`pnpm dev` builds the library once, then opens the site at `http://localhost:5173`, with the
playground at `/playground.html`. Both run the sources in `src/`, so a change shows at once.

### Where things are

| Folder | |
|---|---|
| `src/core/` | The math, with no DOM: sampling points, matching them, the springs, the timeline. |
| `src/dom/` | What touches the page: reading elements, measuring, the WebGL renderer, the options. |
| `src/moteflux.ts` | `moteflux()` and the group handles. |
| `src/*.ts` | The ready-made particles, patterns and presets. |
| `src/attributes.ts`, `src/attributes/` | The `data-morph-*` attributes for editors: one per option, described like it. Add one there when you add an option. |
| `tools/` | What the build writes besides the code: the attributes for HTML editors. |
| `site/` | The landing page and the playground. |
| `test/` | Unit tests; those that need a browser are in `test/browser/`. |

### Commands

| Command | |
|---|---|
| `pnpm dev` | Runs the site locally. |
| `pnpm typecheck` | Checks the types of the sources and the tests. |
| `pnpm test` | Runs the unit tests. |
| `pnpm test:browser` | Runs the checks in Chromium. The first time, install it with `pnpm exec playwright install chromium`. |
| `pnpm perf` | Checks the performance budgets. |
| `pnpm build` | Builds the library into `dist/`. |
| `pnpm build:site` | Builds the library, then the site into `site/dist/`. |

### Before you send a change

1. Run `pnpm typecheck`, `pnpm test` and `pnpm test:browser`.
2. Add a test for what you fixed or added.
3. If you add or change an option, update its row above, its help text in
   `site/playground/help.js` and its control in `site/playground.html`. The tests check that all
   three are there.

## License

[MIT](LICENSE)
