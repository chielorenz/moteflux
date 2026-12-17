// Options can be your own functions: here a pattern, a particle and an easing. The playground prints
// their source, so each one stands alone.

/** Rows of close points, as many as the grid places. */
export const stripes = (width, height, spacing, visit) => {
  const row = spacing * 2;
  const step = spacing / 2;
  for (let y = ((height - 1) % row) / 2; y <= height - 1; y += row) {
    for (let x = ((width - 1) % step) / 2; x <= width - 1; x += step) visit(x, y);
  }
};

/** Drawn in a unit square centered on 0. */
export const crescent = context => {
  context.beginPath();
  context.arc(0, 0, .48, 0, Math.PI * 2);
  context.fill();
  context.globalCompositeOperation = 'destination-out';
  context.beginPath();
  context.arc(.2, -.12, .38, 0, Math.PI * 2);
  context.fill();
  context.globalCompositeOperation = 'source-over';
};

/** Drops and bounces like a ball. */
export const ballDrop = t => {
  const k = 7.5625, d = 2.75;
  if (t < 1 / d) return k * t * t;
  if (t < 2 / d) return k * (t -= 1.5 / d) * t + .75;
  if (t < 2.5 / d) return k * (t -= 2.25 / d) * t + .9375;
  return k * (t -= 2.625 / d) * t + .984375;
};
