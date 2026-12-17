/** Places the center of `element` inside its area: 0…1 on both axes, as `left` and `top`. */
export function placeInside(element, x, y) {
  const within = value => `${Math.min(100, Math.max(0, value * 100))}%`;
  element.style.left = within(x);
  element.style.top = within(y);
}

/** Where the center of `element` is inside its area, as `placeInside` takes it. */
export function positionInside(element, area) {
  const outer = area.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  return [(box.left + box.width / 2 - outer.left) / outer.width, (box.top + box.height / 2 - outer.top) / outer.height];
}

/** Moves `element` around `area` with the arrow keys. `onMove` runs before each step. */
export function nudgeable(element, area, onMove) {
  element.addEventListener('keydown', event => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step) return;
    event.preventDefault();
    onMove?.();
    const [x, y] = positionInside(element, area);
    placeInside(element, x + step[0] * .03, y + step[1] * .06);
  });
}

/** Lets a pointer drag `element`, centered on its `left` and `top`, around `area`. */
export function draggable(element, area, { onStart, onEnd }) {
  element.addEventListener('pointerdown', event => {
    event.preventDefault();
    onStart();
    element.setPointerCapture(event.pointerId);
    // Keep the point that was grabbed under the pointer.
    const box = element.getBoundingClientRect();
    const grabX = event.clientX - box.left - box.width / 2;
    const grabY = event.clientY - box.top - box.height / 2;
    const move = ({ clientX, clientY }) => {
      const { left, top, width, height } = area.getBoundingClientRect();
      placeInside(element, (clientX - grabX - left) / width, (clientY - grabY - top) / height);
    };
    element.addEventListener('pointermove', move);
    element.addEventListener('lostpointercapture', () => {
      element.removeEventListener('pointermove', move);
      onEnd();
    }, { once: true });
  });
}
