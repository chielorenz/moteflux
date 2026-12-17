import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    index: 'src/index.ts', motions: 'src/motions.ts', particles: 'src/particles.ts',
    patterns: 'src/patterns.ts', presets: 'src/presets.ts',
  },
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  dts: true,
  minify: true,
  clean: true,
});
