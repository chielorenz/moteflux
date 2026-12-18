/// <reference types="react" />
/**
 * Adds the `data-morph-*` attributes to React's elements, for editors to suggest them. Add
 * `"moteflux/attributes/react"` to `compilerOptions.types` in tsconfig.json; nothing to import.
 */
import type { MorphAttributes } from '../attributes.js';

declare module 'react' {
  interface HTMLAttributes<T> extends MorphAttributes {}
  interface SVGAttributes<T> extends MorphAttributes {}
}
