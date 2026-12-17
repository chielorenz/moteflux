// SVG files and markup given a size of their own before they are drawn on a canvas.

/**
 * SVG markup with a size of its own, or null when it has one already (or cannot be read). An SVG
 * with a viewBox but no width and height has no intrinsic size, and some browsers then draw it on a
 * canvas as 300×150, squeezing a square drawing to half its width: it gets the viewBox's
 * proportions instead, at a size large enough to draw sharply.
 */
export function sizeSvg(markup: string): string | null {
  const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || (root.hasAttribute('width') && root.hasAttribute('height'))) return null;
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (box.length !== 4 || !(box[2] > 0) || !(box[3] > 0)) return null;
  const scale = 512 / Math.max(box[2], box[3]);
  root.setAttribute('width', String(box[2] * scale));
  root.setAttribute('height', String(box[3] * scale));
  return new XMLSerializer().serializeToString(root);
}

/** Whether a URL names an SVG file. */
export const isSvgUrl = (url: string) => /^data:image\/svg\+xml|\.svg(?:[?#]|$)/i.test(url);

/**
 * The SVG file at `url` as an image with a size of its own (see `sizeSvg()`), or null when it has
 * one, cannot be fetched, or refers to other files, which a copy would not find.
 */
export async function loadSizedSvg(url: string, credentials: RequestCredentials = 'same-origin'): Promise<HTMLImageElement | null> {
  try {
    const response = await fetch(url, { credentials });
    if (!response.ok) return null;
    const text = await response.text();
    if (/(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#)/i.test(text)) return null;
    const sized = sizeSvg(text);
    if (!sized) return null;
    const blob = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
    try {
      const image = new Image();
      image.src = blob;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(blob);
    }
  } catch {
    return null;
  }
}
