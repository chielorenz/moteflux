import { STRIDE } from '../core/sim';
import { TRAIL_STRIDE } from '../core/trail';

/** Bytes per float. */
const BYTES = 4;

const vertexSource = `
attribute vec2 position;
attribute float opacity;
attribute vec3 color;
attribute float variation;
uniform float aspect;
uniform float pixelRatio;
uniform vec2 pixel;
uniform float time;
uniform float scatter;
uniform float swayLimit;
uniform vec2 idle;
uniform float fade;
uniform float dotSize;
varying mediump vec4 tint;
varying mediump float diameter;
varying mediump float turn;

void main() {
  turn = variation * 6.283185;
  float phase = variation * 6.283185;
  float free = mix(idle.x, idle.y, variation);
  float amplitude = mix(min(free, swayLimit), free, scatter);
  vec2 sway = amplitude * vec2(
    sin(time * (0.95 + variation * 0.6) + phase),
    cos(time * (1.25 - variation * 0.45) + phase * 2.3)
  );
  gl_Position = vec4(position.x + sway.x * pixel.x, 1.0 - position.y * aspect + sway.y * pixel.y, 0.0, 1.0);
  diameter = dotSize * pixelRatio;
  gl_PointSize = diameter;
  tint = vec4(color, opacity * fade);
}
`;

const fragmentSource = `
precision mediump float;
uniform float useSprite;
uniform float spin;
uniform sampler2D sprite;
varying mediump vec4 tint;
varying mediump float diameter;
varying mediump float turn;

void main() {
  vec2 p = gl_PointCoord - 0.5;
  if (spin > 0.5) {
    float c = cos(turn), s = sin(turn);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }
  float coverage;
  vec3 shade = vec3(1.0);
  if (useSprite > 0.5) {
    // Premultiplied gray: its color, relative to the sprite's brightest part, shades the tint.
    vec4 texel = texture2D(sprite, clamp(p + 0.5, 0.0, 1.0));
    coverage = texel.a;
    if (texel.a > 0.0) shade = texel.rgb / texel.a;
  } else {
    // A circle as a signed distance (the point spans -0.5…0.5), smooth at any size.
    float edge = min(0.30, 0.85 / max(1.0, diameter));
    coverage = 1.0 - smoothstep(-edge, 0.0, length(p) - 0.5);
  }
  float alpha = tint.a * coverage;
  gl_FragColor = vec4(tint.rgb * shade * alpha, alpha);
}
`;

const trailVertexSource = `
attribute vec2 position;
attribute float side;
attribute vec4 color;
uniform float aspect;
uniform float fade;
varying mediump vec4 tint;
varying mediump float across;

void main() {
  gl_Position = vec4(position.x, 1.0 - position.y * aspect, 0.0, 1.0);
  tint = vec4(color.rgb, color.a * fade);
  across = side;
}
`;

const trailFragmentSource = `
precision mediump float;
varying mediump vec4 tint;
varying mediump float across;

void main() {
  // Soft toward the edges: the canvas has no antialiasing.
  float alpha = tint.a * (1.0 - smoothstep(0.3, 1.0, abs(across)));
  gl_FragColor = vec4(tint.rgb * alpha, alpha);
}
`;

export interface DrawUniforms {
  /** Idle sway amplitude range in CSS pixels. */
  idle: readonly [number, number];
  /** Sway cap in CSS pixels for formed shapes. */
  swayLimit: number;
  /** 0 on a formed shape, 1 mid-morph: lifts the sway cap. */
  scatter: number;
  /** Overall opacity, for crossfades. */
  fade: number;
  /** Particle diameter in CSS pixels. */
  dotSize: number;
  /** A sprite from createSprite(), or null for circles. */
  sprite: WebGLTexture | null;
  /** Rotate each particle by a random angle. */
  spin: boolean;
}

export interface Renderer {
  /** Grows the buffers to hold `count` particles. */
  reserve(count: number): void;
  /** Static per-particle variation (0…1) for particles from `first`. */
  setVariation(first: number, values: Float32Array): void;
  /** Uploads `count` particles from `data` (STRIDE floats each) to the slot starting at `first`. */
  upload(first: number, data: Float32Array, count: number): void;
  /** Clears the canvas and sets per-frame uniforms. Returns false while the context is lost. */
  begin(timeSeconds: number): boolean;
  /** Draws a range; `scissor` is [x, y, width, height] in device pixels from the bottom left. */
  draw(first: number, count: number, uniforms: DrawUniforms, scissor?: readonly number[] | null): void;
  /** Draws the triangle strip of `buildTrail()`, under the particles drawn next. */
  drawTrail(vertices: Float32Array, count: number, fade: number, scissor?: readonly number[] | null): void;
  readonly lost: boolean;
  /** Uploads a square sprite (gray shading on transparent) for particles. */
  createSprite(source: TexImageSource): WebGLTexture | null;
  deleteSprite(texture: WebGLTexture): void;
  destroy(): void;
}

export function createRenderer(canvas: HTMLCanvasElement, onRestore: () => void): Renderer | null {
  const context = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
  });
  if (!context) return null;
  const gl: WebGLRenderingContext = context;

  let capacity = 0;
  let variation = new Float32Array(0);
  let lost = false;
  let program: WebGLProgram;
  let dynamicBuffer: WebGLBuffer;
  let staticBuffer: WebGLBuffer;
  let uniforms: Record<string, WebGLUniformLocation | null>;
  /** Made by the first trail drawn. */
  let trails: { program: WebGLProgram; buffer: WebGLBuffer; aspect: WebGLUniformLocation | null; fade: WebGLUniformLocation | null } | null = null;

  function compile(type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Could not create a shader.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader error');
    return shader;
  }

  /** Sizes both buffers for `capacity` particles; leaves the dynamic one bound for uploads. */
  function allocate() {
    gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, variation, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, capacity * STRIDE * BYTES, gl.DYNAMIC_DRAW);
  }

  function link(vertexShader: string, fragmentShader: string): WebGLProgram {
    const created = gl.createProgram();
    if (!created) throw new Error('Could not create a program.');
    const vertex = compile(gl.VERTEX_SHADER, vertexShader);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentShader);
    gl.attachShader(created, vertex);
    gl.attachShader(created, fragment);
    gl.linkProgram(created);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(created, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(created) ?? 'Link error');
    return created;
  }

  /** Points the particle program at its buffers; leaves the dynamic one bound for uploads. */
  function bindParticles() {
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
    const variationLocation = gl.getAttribLocation(program, 'variation');
    gl.enableVertexAttribArray(variationLocation);
    gl.vertexAttribPointer(variationLocation, 1, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    for (const [name, size, offset] of [['position', 2, 0], ['opacity', 1, 2], ['color', 3, 3]] as const) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRIDE * BYTES, offset * BYTES);
    }
  }

  function setupTrails() {
    const trailProgram = link(trailVertexSource, trailFragmentSource);
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error('Could not create the buffers.');
    trails = {
      program: trailProgram, buffer,
      aspect: gl.getUniformLocation(trailProgram, 'aspect'), fade: gl.getUniformLocation(trailProgram, 'fade'),
    };
    return trails;
  }

  function clip(scissor?: readonly number[] | null) {
    if (scissor) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scissor[0], scissor[1], Math.max(0, scissor[2]), Math.max(0, scissor[3]));
    } else {
      gl.disable(gl.SCISSOR_TEST);
    }
  }

  function setup() {
    trails = null;
    program = link(vertexSource, fragmentSource);
    gl.useProgram(program);
    uniforms = Object.fromEntries(
      ['aspect', 'pixelRatio', 'pixel', 'time', 'scatter', 'swayLimit', 'idle', 'fade', 'dotSize', 'useSprite', 'spin', 'sprite']
        .map(name => [name, gl.getUniformLocation(program, name)]),
    );

    const buffers = [gl.createBuffer(), gl.createBuffer()];
    if (!buffers[0] || !buffers[1]) throw new Error('Could not create the buffers.');
    [dynamicBuffer, staticBuffer] = buffers as [WebGLBuffer, WebGLBuffer];
    allocate();
    bindParticles();

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  try {
    setup();
  } catch (error) {
    // Without a working program the page keeps its real elements.
    console.warn('[moteflux] WebGL is unusable, showing the elements instead:', error);
    return null;
  }

  const handleLost = (event: Event) => {
    event.preventDefault();
    lost = true;
  };
  const handleRestored = () => {
    try {
      setup();
    } catch (error) {
      console.warn('[moteflux] Could not restore the WebGL context:', error);
      return;
    }
    lost = false;
    onRestore();
  };
  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);

  return {
    get lost() {
      return lost || gl.isContextLost();
    },
    reserve(count) {
      if (count <= capacity) return;
      capacity = Math.max(count, Math.ceil(capacity * 1.5));
      const next = new Float32Array(capacity);
      next.set(variation);
      variation = next;
      if (!lost) allocate();
    },
    setVariation(first, values) {
      variation.set(values, first);
      if (lost) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, first * BYTES, values);
      gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    },
    upload(first, data, count) {
      if (lost) return;
      gl.bufferSubData(gl.ARRAY_BUFFER, first * STRIDE * BYTES, data.subarray(0, count * STRIDE));
    },
    begin(timeSeconds) {
      if (this.lost) return false;
      const { width, height } = canvas;
      const ratio = Math.max(1, width / Math.max(1, canvas.clientWidth));
      gl.viewport(0, 0, width, height);
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uniforms.aspect, width / height);
      gl.uniform1f(uniforms.pixelRatio, ratio);
      gl.uniform2f(uniforms.pixel, 2 * ratio / width, 2 * ratio / height);
      gl.uniform1f(uniforms.time, timeSeconds);
      return true;
    },
    draw(first, count, { idle, swayLimit, scatter, fade, dotSize, sprite, spin }, scissor) {
      if (!count || fade <= 0) return;
      clip(scissor);
      gl.uniform2f(uniforms.idle, idle[0], idle[1]);
      gl.uniform1f(uniforms.swayLimit, swayLimit);
      gl.uniform1f(uniforms.scatter, scatter);
      gl.uniform1f(uniforms.fade, fade);
      gl.uniform1f(uniforms.dotSize, dotSize);
      gl.uniform1f(uniforms.spin, spin ? 1 : 0);
      gl.uniform1f(uniforms.useSprite, sprite ? 1 : 0);
      if (sprite) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sprite);
        gl.uniform1i(uniforms.sprite, 0);
      }
      gl.drawArrays(gl.POINTS, first, count);
    },
    drawTrail(vertices, count, fade, scissor) {
      if (!count || fade <= 0 || lost) return;
      const { program: trailProgram, buffer, aspect, fade: fadeLocation } = trails ?? setupTrails();
      clip(scissor);
      gl.useProgram(trailProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, count * TRAIL_STRIDE), gl.STREAM_DRAW);
      const enabled: number[] = [];
      for (const [name, size, type, offset] of [
        ['position', 2, gl.FLOAT, 0], ['side', 1, gl.FLOAT, 2], ['color', 4, gl.UNSIGNED_BYTE, 3],
      ] as const) {
        const location = gl.getAttribLocation(trailProgram, name);
        enabled.push(location);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, type, type === gl.UNSIGNED_BYTE, TRAIL_STRIDE * BYTES, offset * BYTES);
      }
      gl.uniform1f(aspect, canvas.width / canvas.height);
      gl.uniform1f(fadeLocation, fade);
      // The particle program has one attribute more: left on, it would be read past its buffer.
      for (let location = 0; location < 4; location++) if (!enabled.includes(location)) gl.disableVertexAttribArray(location);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, count);
      bindParticles();
    },
    createSprite(source) {
      if (lost) return null;
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      // Premultiplied, so filtering does not bleed the color of transparent pixels into edges.
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    },
    deleteSprite(texture) {
      if (!gl.isContextLost()) gl.deleteTexture(texture);
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      if (gl.isContextLost()) return;
      gl.deleteBuffer(dynamicBuffer);
      gl.deleteBuffer(staticBuffer);
      gl.deleteProgram(program);
      if (trails) {
        gl.deleteBuffer(trails.buffer);
        gl.deleteProgram(trails.program);
      }
    },
  };
}
