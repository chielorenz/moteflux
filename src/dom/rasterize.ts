import { toInk, type InkMask } from '../core/sample';
import { isSvgUrl, loadSizedSvg } from './svg';

/** The 2D context a `DrawParticle` draws with. */
export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Longest side of a mask, in pixels. Text is drawn at this font size. */
export const SAMPLE_SIZE = 420;

export interface TextRaster {
  kind: 'text';
  mask: InkMask;
  /** Left edge of the element's content and baseline of its first line, in mask pixels. */
  originX: number;
  baseline: number;
  /** Lines, font and color the mask was drawn with: drawn again when it changes. */
  layout: string;
  /** Font ascent at SAMPLE_SIZE, to find the baseline from a Range rect. */
  ascent: number;
  /** Opacity of the text color (alpha is drawn opaque, then applied to particles). */
  alpha: number;
}

export interface BoxRaster {
  kind: 'box';
  /** Mask covering the element box. */
  mask: InkMask;
  alpha: number;
  /** What the mask was drawn with (see `boxKey()`): rasterized again when it changes. */
  key: string;
}

export type Raster = TextRaster | BoxRaster;

export function createContext(width: number, height: number): Context2D {
  if (typeof OffscreenCanvas !== 'undefined') {
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    if (context) return context;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

function resize(context: Context2D, width: number, height: number) {
  context.canvas.width = width;
  context.canvas.height = height;
}

function read(context: Context2D): InkMask {
  const { width, height } = context.canvas;
  return toInk({ width, height, rgba: context.getImageData(0, 0, width, height).data });
}

/** The color particles take: `--morph-color`, or the text color. */
const colorOf = (style: CSSStyleDeclaration) => style.getPropertyValue('--morph-color').trim() || style.color;

/**
 * Resolves a CSS color to a fill and its alpha. Colors serialized as rgba() are made opaque
 * and their alpha returned; other formats (e.g. color(display-p3 …)) are drawn as they are
 * and their alpha read back from the mask.
 */
function resolveColor(context: Context2D, style: CSSStyleDeclaration): [string, number] {
  context.fillStyle = '#fff';
  context.fillStyle = colorOf(style);
  const value = String(context.fillStyle);
  const match = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(value);
  if (match) {
    const alpha = Number(match[4]);
    // A transparent color (for example hidden text with an outline) falls back to white.
    if (alpha === 0) return ['#fff', 1];
    return [`rgb(${match[1]}, ${match[2]}, ${match[3]})`, alpha];
  }
  if (value.startsWith('#')) return [value, 1];
  const probe = createContext(1, 1);
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  return probe.getImageData(0, 0, 1, 1).data[3] === 0 ? ['#fff', 1] : [value, 1];
}

/** A piece of text drawn on its own: a grapheme, or a whole word in scripts that join letters. */
interface Glyph {
  text: string;
  /** Left edge and top of its box, from the element's content box, in CSS pixels. */
  left: number;
  top: number;
}

/** Scripts whose letters change shape with their neighbors, so words are drawn whole. */
const JOINING = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Script=Myanmar}\p{Script=Khmer}]/u;

let segmenters: { word: Intl.Segmenter; grapheme: Intl.Segmenter } | null = null;

function transformed(text: string, transform: string, wordStart: boolean): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize' && wordStart) return text.toUpperCase();
  return text;
}

/**
 * Every visible piece of the element's text where the browser lays it out, so wrapping,
 * alignment, letter and word spacing, kerning and bidi all come from the page.
 */
function textGlyphs(element: Element, style: CSSStyleDeclaration): Glyph[] {
  segmenters ??= {
    word: new Intl.Segmenter(undefined, { granularity: 'word' }),
    grapheme: new Intl.Segmenter(undefined, { granularity: 'grapheme' }),
  };
  const range = document.createRange();
  range.selectNodeContents(element);
  const content = range.getBoundingClientRect();
  const transform = style.textTransform;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const glyphs: Glyph[] = [];
  const box = (node: Text, start: number, end: number) => {
    range.setStart(node, start);
    range.setEnd(node, end);
    return Array.from(range.getClientRects()).filter(({ width }) => width > 0);
  };
  const push = (text: string, rect: DOMRect) => glyphs.push({ text, left: rect.left - content.left, top: rect.top - content.top });
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const { segment: word, index } of segmenters.word.segment(node.data)) {
      if (!word.trim()) continue;
      if (JOINING.test(word)) {
        const rects = box(node, index, index + word.length);
        // A word split across lines is drawn letter by letter instead.
        if (rects.length && rects.every(rect => Math.abs(rect.top - rects[0].top) < rect.height / 2)) {
          const left = Math.min(...rects.map(rect => rect.left));
          push(transformed(word, transform, false), new DOMRect(left, rects[0].top));
          continue;
        }
      }
      let first = true;
      for (const { segment, index: offset } of segmenters.grapheme.segment(word)) {
        const rect = box(node, index + offset, index + offset + segment.length)[0];
        if (rect && segment.trim()) push(transformed(segment, transform, first), rect);
        first = false;
      }
    }
  }
  return glyphs;
}

const fontOf = (style: CSSStyleDeclaration) => `${style.fontStyle} ${style.fontWeight} ${SAMPLE_SIZE}px ${style.fontFamily}`;

const STRETCHES: [number, CanvasFontStretch][] = [
  [50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'],
  [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded'], [200, 'ultra-expanded'],
];
const VARIANT_CAPS = ['normal', 'small-caps', 'all-small-caps', 'petite-caps', 'all-petite-caps', 'unicase', 'titling-caps'];

/** Sets the element's font on the context, with the properties canvas supports beyond `font`. */
function applyFont(context: Context2D, style: CSSStyleDeclaration) {
  context.font = fontOf(style);
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  if ('direction' in context) context.direction = style.direction === 'rtl' ? 'rtl' : 'ltr';
  if ('fontKerning' in context) context.fontKerning = style.fontKerning === 'none' ? 'none' : 'normal';
  if ('fontVariantCaps' in context && VARIANT_CAPS.includes(style.fontVariantCaps)) {
    context.fontVariantCaps = style.fontVariantCaps as CanvasFontVariantCaps;
  }
  if ('fontStretch' in context) {
    const percent = style.fontStretch.endsWith('%') ? parseFloat(style.fontStretch) : 100;
    let nearest = STRETCHES[4];
    for (const stretch of STRETCHES) if (Math.abs(stretch[0] - percent) < Math.abs(nearest[0] - percent)) nearest = stretch;
    context.fontStretch = nearest[1];
  }
}

/**
 * Draws the element's text as the browser lays it out, in its own font and color. Returns
 * null when lines, font and color still match `previous`. A font that is not loaded yet is
 * requested; the engine draws again once it arrives (`loadingdone`).
 */
export function drawText(element: Element, previous?: string): TextRaster | null {
  const style = getComputedStyle(element);
  const fontSize = parseFloat(style.fontSize);
  let glyphs = textGlyphs(element, style);
  const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ');
  if (!glyphs.length) {
    // Not rendered (e.g. display: none): keep what we have, or draw a single line.
    if (previous !== undefined) return null;
    if (!text) throw new Error('The element has no text.');
    glyphs = [{ text: transformed(text, style.textTransform, true), left: 0, top: 0 }];
  }
  const font = fontOf(style);
  const loaded = !document.fonts || document.fonts.check(font, text);
  if (!loaded) void document.fonts.load(font, text).catch(() => {});
  const em = (value: number) => Math.round(value / fontSize * 20);
  // One entry per line: its text, start, top and last glyph, so a rewrap or a new alignment shows.
  const lines: string[] = [];
  let lineTop = NaN;
  for (const glyph of glyphs) {
    if (!(Math.abs(glyph.top - lineTop) < fontSize / 2)) {
      lineTop = glyph.top;
      lines.push(`${em(glyph.left)},${em(glyph.top)}:`);
    }
    lines[lines.length - 1] += `${glyph.text}`;
  }
  const last = glyphs[glyphs.length - 1];
  const layout = [
    ...lines, em(last.left), font, style.fontStretch, style.fontVariantCaps, style.fontKerning, style.direction,
    colorOf(style), loaded,
  ].join('|');
  if (layout === previous) return null;

  const scale = SAMPLE_SIZE / fontSize;
  const context = createContext(1, 1);
  applyFont(context, style);
  const fontAscent = context.measureText(glyphs[0].text).fontBoundingBoxAscent;
  const metrics = new Map<string, TextMetrics>();
  const placed = glyphs.map(glyph => {
    let measured = metrics.get(glyph.text);
    if (!measured) metrics.set(glyph.text, measured = context.measureText(glyph.text));
    return { text: glyph.text, metrics: measured, x: glyph.left * scale, y: glyph.top * scale + fontAscent };
  });
  const left = Math.floor(Math.min(...placed.map(({ x, metrics }) => x - metrics.actualBoundingBoxLeft)));
  const right = Math.ceil(Math.max(...placed.map(({ x, metrics }) => x + metrics.actualBoundingBoxRight)));
  const top = Math.floor(Math.min(...placed.map(({ y, metrics }) => y - metrics.actualBoundingBoxAscent)));
  const bottom = Math.ceil(Math.max(...placed.map(({ y, metrics }) => y + metrics.actualBoundingBoxDescent)));
  const originX = 2 - left;
  const originY = 2 - top;

  resize(context, Math.max(1, right - left + 4), Math.max(1, bottom - top + 4));
  const [color, alpha] = resolveColor(context, style);
  applyFont(context, style);
  context.fillStyle = color;
  for (const { text, x, y } of placed) context.fillText(text, x + originX, y + originY);
  const mask = read(context);
  return {
    kind: 'text', mask, originX, baseline: originY + fontAscent, ascent: fontAscent, alpha: alpha * mask.peak / 255, layout,
  };
}

export async function rasterizeText(element: Element): Promise<TextRaster> {
  await document.fonts.load(fontOf(getComputedStyle(element)), element.textContent ?? '');
  return drawText(element)!;
}

function boxSize(element: Element): [number, number] {
  const { width, height } = element.getBoundingClientRect();
  if (!width || !height) throw new Error('The element has no size.');
  return width >= height
    ? [SAMPLE_SIZE, Math.max(1, Math.round(SAMPLE_SIZE * height / width))]
    : [Math.max(1, Math.round(SAMPLE_SIZE * width / height)), SAMPLE_SIZE];
}

const svgShapes = 'g, path, circle, ellipse, rect, line, polyline, polygon, text, tspan, textPath, use, image';
const svgPaint = [
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  // Not visibility: it is inherited, so a page hiding the SVG while it builds would hide the copy.
  'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit', 'paint-order', 'opacity', 'color', 'display',
  'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'letter-spacing',
];

/**
 * What a box target is drawn from: its proportions, color and, for images, source and fit.
 * When it changes, the target is rasterized again.
 */
export function boxKey(element: Element): string {
  const style = getComputedStyle(element);
  const { width, height } = element.getBoundingClientRect();
  const parts = [height ? (width / height).toFixed(2) : '0', colorOf(style)];
  if (element instanceof HTMLImageElement) parts.push(element.currentSrc || element.src, style.objectFit, style.objectPosition);
  if (element instanceof SVGSVGElement) {
    for (const shape of Array.from(element.querySelectorAll(svgShapes)).slice(0, 64)) {
      const paint = getComputedStyle(shape);
      parts.push(paint.fill, paint.stroke);
    }
  }
  return parts.join('|');
}

/** One side of `object-position`, as an offset into `free` mask pixels. */
function positionOffset(value: string | undefined, free: number, toMask: number): number {
  if (value === undefined) return free / 2;
  const keyword: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };
  if (value in keyword) return free * keyword[value];
  if (value.endsWith('%')) return free * parseFloat(value) / 100;
  if (value.endsWith('px')) return parseFloat(value) * toMask;
  return free / 2;
}

/** Where an image lands in a `width` × `height` mask of its element, after `object-fit` and `object-position`. */
function fitImage(element: HTMLImageElement, source: HTMLImageElement, width: number, height: number): [number, number, number, number] {
  const style = getComputedStyle(element);
  // The source drawn: the element itself, or a copy of its file (loaded lazily, or given a size).
  const naturalWidth = source.naturalWidth || element.naturalWidth;
  const naturalHeight = source.naturalHeight || element.naturalHeight;
  const fit = style.objectFit;
  if (fit === 'fill' || !fit || !naturalWidth || !naturalHeight) return [0, 0, width, height];
  const toMask = width / element.getBoundingClientRect().width;
  const contain = Math.min(width / naturalWidth, height / naturalHeight);
  const scale = fit === 'contain' ? contain
    : fit === 'cover' ? Math.max(width / naturalWidth, height / naturalHeight)
      : fit === 'none' ? toMask
        : Math.min(toMask, contain);
  const drawnWidth = naturalWidth * scale;
  const drawnHeight = naturalHeight * scale;
  const position = style.objectPosition.trim().split(/\s+/);
  const [x, y] = position.length === 2 ? position : [];
  return [
    positionOffset(x, width - drawnWidth, toMask), positionOffset(y, height - drawnHeight, toMask), drawnWidth, drawnHeight,
  ];
}

function drawImage(element: Element, image: CanvasImageSource, key: string, place?: typeof fitImage): BoxRaster {
  const [width, height] = boxSize(element);
  const context = createContext(width, height);
  const [x, y, drawnWidth, drawnHeight] = place && element instanceof HTMLImageElement && image instanceof HTMLImageElement
    ? place(element, image, width, height)
    : [0, 0, width, height];
  context.drawImage(image, x, y, drawnWidth, drawnHeight);
  try {
    const mask = read(context);
    return { kind: 'box', mask, alpha: mask.peak / 255, key };
  } catch (error) {
    throw new Error('The image is cross-origin without CORS, so its pixels cannot be read.', { cause: error });
  }
}

/** Serializes an inline SVG with its computed paint, then draws it as an image. */
export async function rasterizeSvg(svg: SVGSVGElement): Promise<BoxRaster> {
  const key = boxKey(svg);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const sources = [svg, ...svg.querySelectorAll(svgShapes)];
  const targets = [clone, ...clone.querySelectorAll(svgShapes)];
  // The root's own layout styles (margin, border, transform…) would move the drawing inside the image.
  clone.removeAttribute('style');
  for (const [index, source] of sources.entries()) {
    const style = getComputedStyle(source);
    const target = targets[index] as SVGElement;
    for (const property of svgPaint) target.style.setProperty(property, style.getPropertyValue(property));
    // A morphing SVG is hidden by the library itself while it is rebuilt.
    if (source === svg) {
      target.style.opacity = '1';
      target.style.display = 'inline';
    }
  }
  const [width, height] = boxSize(svg);
  // Without a viewBox the drawing keeps its CSS pixels: give it one so it scales to the mask.
  if (!clone.hasAttribute('viewBox')) {
    const rect = svg.getBoundingClientRect();
    clone.setAttribute('viewBox', `0 0 ${svg.clientWidth || rect.width} ${svg.clientHeight || rect.height}`);
  }
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return drawImage(svg, image, key);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Draws a canvas as it is now; call `rebuild()` on its group after drawing something new. */
export async function rasterizeCanvas(canvas: HTMLCanvasElement): Promise<BoxRaster> {
  return drawImage(canvas, canvas, boxKey(canvas));
}

export async function rasterizeImage(image: HTMLImageElement): Promise<BoxRaster> {
  let source = image;
  const url = image.currentSrc || image.src;
  if (isSvgUrl(url)) {
    const sized = await loadSizedSvg(url, image.crossOrigin === 'use-credentials' ? 'include' : 'same-origin');
    if (sized) return drawImage(image, sized, boxKey(image), fitImage);
  }
  // A lazy image out of view would not load: read the same file without waiting for it.
  if (!image.complete && image.loading === 'lazy') {
    source = new Image();
    if (image.crossOrigin !== null) source.crossOrigin = image.crossOrigin;
    if (image.srcset) {
      source.srcset = image.srcset;
      source.sizes = image.sizes === 'auto' ? '' : image.sizes;
    }
    if (image.src) source.src = image.src;
  }
  await source.decode();
  return drawImage(image, source, boxKey(image), fitImage);
}
