// Usage: node test/browser/built.mjs. The site as it is deployed: built, then served as plain files.
// The other scripts use Vite's dev server, which bundles nothing, so they cannot see what a build
// leaves out. Exits 1 on any failed check.
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { build, preview } from 'vite';
import { check, consoleErrors, failures } from './harness.mjs';

const root = resolve(import.meta.dirname, '../../site');
await build({ root, logLevel: 'error' });
const server = await preview({ root, logLevel: 'error', preview: { port: 0 } });
const url = `http://localhost:${server.httpServer.address().port}`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const landing = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const landingErrors = consoleErrors(landing);
await landing.goto(`${url}/`);
await landing.waitForSelector('[data-morph-ready]');
check('the landing page runs', !landingErrors.length, landingErrors);

const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = consoleErrors(page);
await page.goto(`${url}/playground.html`);
await page.waitForSelector('[data-morph-ready]');

// Each of these modules is imported only for what it does to the page, which a build could drop.
const helps = await page.locator('button.help').count();
if (helps) await page.locator('button.help').first().focus();
const bubble = helps ? await page.locator('#help p').textContent() : null;
check('the help buttons are there and explain', helps > 10 && Boolean(bubble), { helps, bubble });

await page.locator('#show-stats').check();
await page.waitForTimeout(500);
const stats = await page.locator('#stats').evaluate(element => !element.hidden && element.textContent.trim());
check('the performance stats show', Boolean(stats), stats);

await page.locator('#open-export').click();
await page.waitForFunction(() => document.querySelector('#export').open, null, { timeout: 5000 }).catch(() => {});
const code = await page.locator('#export-code').textContent();
check('Export opens the dialog with the code', await page.locator('#export').evaluate(dialog => dialog.open) && code.includes('moteflux'), code.slice(0, 60));

check('no console errors', !errors.length, errors);
await browser.close();
await server.close();
process.exit(failures.length ? 1 : 0);
