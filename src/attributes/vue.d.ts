/// <reference types="vue" />
/**
 * Adds the `data-morph-*` attributes to Vue's elements, for editors to suggest them. Add
 * `"moteflux/attributes/vue"` to `compilerOptions.types` in tsconfig.json; nothing to import.
 */
import type { MorphAttributes } from '../attributes.js';

declare module 'vue' {
  interface HTMLAttributes extends MorphAttributes {}
  interface SVGAttributes extends MorphAttributes {}
}
