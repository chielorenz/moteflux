// Which elements stay still on screen while the page scrolls: those inside a fixed element, or a
// sticky one while it sticks. Their particles are drawn on the engine's fixed layer.

/** A fixed or sticky element, with the offsets a sticky one sticks at (NaN for `auto`). */
export interface Pin {
  element: Element;
  fixed: boolean;
  top: number;
  bottom: number;
}

/**
 * The nearest element, from `element` up, that keeps it still on screen while the page scrolls:
 * a fixed one, or a sticky one that sticks to the viewport (not to a scroller of its own).
 */
export function pinOf(element: Element): Pin | null {
  let scroller = false;
  for (let node: Element | null = element; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.position === 'fixed') return { element: node, fixed: true, top: NaN, bottom: NaN };
    if (style.position === 'sticky' && !scroller) {
      return { element: node, fixed: false, top: parseFloat(style.top), bottom: parseFloat(style.bottom) };
    }
    // A sticky element further up sticks inside this scroller, which itself scrolls with the page.
    if (node !== element && style.overflowY !== 'visible') scroller = true;
  }
  return null;
}

/** Whether a pin holds its content still now: always if fixed, while stuck if sticky. */
export function holdsStill(pin: Pin | null): boolean {
  if (!pin) return false;
  if (pin.fixed) return true;
  const rect = pin.element.getBoundingClientRect();
  return Math.abs(rect.top - pin.top) < 1 || Math.abs(rect.bottom - (innerHeight - pin.bottom)) < 1;
}
