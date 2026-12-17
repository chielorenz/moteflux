// Performance, measured from outside the library: the paints of its canvas and the particles drawn.
import { $ } from '../shared/dom.js';

const INTERVAL = 250;
const output = $('#stats');
const paints = { frames: 0, particles: 0, ms: 0, startedAt: 0 };

const gl = WebGLRenderingContext.prototype;
const { clear, drawArrays } = gl;
const ours = context => context.canvas.classList?.contains('morph-canvas');
gl.clear = function (mask) {
  if (ours(this)) {
    paints.frames++;
    paints.particles = 0;
    paints.startedAt = performance.now();
  }
  return clear.call(this, mask);
};
gl.drawArrays = function (mode, first, count) {
  const result = drawArrays.call(this, mode, first, count);
  if (ours(this)) {
    paints.particles += count;
    paints.ms = performance.now() - paints.startedAt;
  }
  return result;
};

let counted = 0;
setInterval(() => {
  output.hidden = !$('#show-stats').checked;
  if (output.hidden) return;
  const fps = (paints.frames - counted) * 1000 / INTERVAL;
  counted = paints.frames;
  output.value = `draw ${paints.ms.toFixed(2)} ms\n${paints.particles} particles · ${fps} paints/s · loop ${fps ? 'running' : 'asleep'}`;
}, INTERVAL);
