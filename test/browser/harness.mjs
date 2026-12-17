// Shared by the browser scripts: a Vite server, a Chromium with software WebGL and pass/fail checks.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { resolve } from 'node:path';

const repository = resolve(import.meta.dirname, '../..');

/** Serves `directory` (relative to the repository) and launches the browser. */
export async function launch(directory) {
  const server = await createServer({
    root: resolve(repository, directory), logLevel: 'error', server: { port: 0, fs: { allow: [repository] } },
  });
  await server.listen();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  return {
    browser,
    url: `http://localhost:${server.httpServer.address().port}`,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}

/** Collects warnings, errors and exceptions of a page, except the software GPU's own noise. */
export function consoleErrors(page) {
  const errors = [];
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type()) && !message.text().includes('GL Driver')) errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(String(error)));
  return errors;
}

export const failures = [];

export function check(name, ok, detail) {
  console.log(`${ok ? '✓' : '✗'} ${name}: ${JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
}
