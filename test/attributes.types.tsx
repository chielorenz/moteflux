// Checked by `pnpm typecheck`, not run: the attributes each framework's elements accept.
import type { HTMLAttributes as VueHTML, SVGAttributes as VueSVG } from 'vue';
import type { MorphAttributes, MorphOptionAttributes } from '../src/attributes';
import type { MorphOptions } from '../src/dom/options';

/** Every kind of attribute, with values written as a page would. */
const good = {
  'data-morph-group': 'title',
  'data-morph-order': 2,
  'data-morph-pattern': 'spiral',
  'data-morph-preset': 'bouncy',
  'data-morph-container': '.panel',
  'data-morph-obstacle': '',
  'data-morph-dot-size': '4',
  'data-morph-trail': 'Infinity',
  'data-morph-solid': false,
  'data-morph-keep-in-view': 'true',
  'data-morph-navigation': 'snap',
  'data-morph-pointer': 'hover',
  'data-morph-particle': 'ring',
  'data-morph-easing': 'ease-out',
} satisfies MorphAttributes;

export const react = [
  <h2 {...good}>Title</h2>,
  <svg data-morph-group="title" data-morph-dot-size={4} />,
  // @ts-expect-error: not a navigation.
  <h2 data-morph-navigation="scrol" />,
  // @ts-expect-error: present means solid, so false would not turn it off.
  <div data-morph-obstacle={false} />,
  // @ts-expect-error: a number.
  <h2 data-morph-dot-size="big" />,
];

// Each attribute is a property of the framework's own element types, with its own values.
export const vue: VueHTML['data-morph-pointer'][] = ['hover',
  // @ts-expect-error: not a pointer mode.
  'click'];
export const vueSvg: VueSVG['data-morph-solid'][] = [false,
  // @ts-expect-error: true or false.
  'yes'];
export const options: MorphAttributes = {
  // @ts-expect-error: the group's pattern is an option; the attribute names the element's own.
  'data-morph-pattern': grid,
};
declare const grid: () => void;

// One attribute per option but `pattern`, and none more: `dotSize` is `data-morph-dot-size`.
type Kebab<S extends string> = S extends `${infer Head}${infer Tail}`
  ? `${Head extends Lowercase<Head> ? Head : `-${Lowercase<Head>}`}${Kebab<Tail>}`
  : S;
type Expected = `data-morph-${Kebab<Exclude<keyof MorphOptions, 'pattern'>>}`;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const everyOption: Same<keyof MorphOptionAttributes, Expected> = true;
