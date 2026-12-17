import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // The art of the dark theme: without this a build would leave it out.
  html: { additionalAssetSources: { img: { srcAttributes: ['data-dark-src'] } } },
  build: {
    rolldownOptions: {
      input: [
        fileURLToPath(new URL('./index.html', import.meta.url)),
        fileURLToPath(new URL('./playground.html', import.meta.url)),
      ],
    },
  },
});
