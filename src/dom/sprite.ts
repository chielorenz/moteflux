import { createContext, type Context2D } from './rasterize';
import { isSvgUrl, loadSizedSvg, sizeSvg } from './svg';

/** Draws a particle in a unit square centered on the origin ([-0.5, 0.5] on both axes, y down). */
export type DrawParticle = (context: Context2D) => void;

/**
 * What a particle looks like: `'circle'` (drawn by the shader, sharp at any size), SVG markup,
 * an image URL, an image, canvas or bitmap, or a drawing function. Its colors become shading of
 * the target's color, relative to its brightest part: a white or single-color drawing takes the
 * target's color as it is, grays darken it.
 */
export type ParticleSource = 'circle' | (string & {}) | DrawParticle | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap;

/** Side of a sprite texture in pixels. */
const SIZE = 64;

async function load(source: string): Promise<HTMLImageElement> {
  const markup = source.trimStart().startsWith('<');
  if (!markup && isSvgUrl(source)) {
    const sized = await loadSizedSvg(source);
    if (sized) return sized;
  }
  const named = markup && !source.includes('xmlns') ? source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"') : source;
  // Markup with a viewBox and no size (as in moteflux/particles) gets one, so every browser draws it square.
  const svg = markup ? sizeSvg(named) ?? named : named;
  const url = markup ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : source;
  try {
    const image = new Image();
    if (!markup) image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    return image;
  } finally {
    if (markup) URL.revokeObjectURL(url);
  }
}

/** Turns colors into gray shading relative to the brightest opaque pixel; an all-dark drawing becomes white. */
function shade(context: Context2D) {
  const pixels = context.getImageData(0, 0, SIZE, SIZE);
  const { data } = pixels;
  const luminance = (index: number) => 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
  let brightest = 0;
  for (let index = 0; index < data.length; index += 4) if (data[index + 3] > 0) brightest = Math.max(brightest, luminance(index));
  for (let index = 0; index < data.length; index += 4) {
    const gray = brightest < 5 ? 255 : Math.round(255 * luminance(index) / brightest);
    data[index] = data[index + 1] = data[index + 2] = gray;
  }
  context.putImageData(pixels, 0, 0);
}

/** Draws a particle source into a square texture, fitted with a pixel of margin so filtering fades its edges. */
export async function renderSprite(source: Exclude<ParticleSource, 'circle'>): Promise<Context2D['canvas']> {
  const context = createContext(SIZE, SIZE);
  if (typeof source === 'function') {
    context.setTransform(SIZE - 2, 0, 0, SIZE - 2, SIZE / 2, SIZE / 2);
    context.fillStyle = '#fff';
    context.strokeStyle = '#fff';
    source(context);
    context.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    const image = typeof source === 'string' ? await load(source) : source;
    if (image instanceof HTMLImageElement) await image.decode();
    const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
    const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
    if (!width || !height) throw new Error('The particle image has no size.');
    const scale = (SIZE - 2) / Math.max(width, height);
    context.drawImage(image, (SIZE - width * scale) / 2, (SIZE - height * scale) / 2, width * scale, height * scale);
  }
  shade(context);
  return context.canvas;
}
