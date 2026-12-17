// Usage: node test/browser/smoke.mjs [outDir]. Exits 1 on any failed check.
import { check, consoleErrors, failures, launch } from './harness.mjs';

const out = process.argv[2];
const { browser, url, close } = await launch('test/browser/fixtures');
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
const errors = consoleErrors(page);
// Count requestAnimationFrame callbacks to check the loop sleeps.
await page.addInitScript(() => {
  window.__frames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => raf(time => { window.__frames++; callback(time); });
});
await page.goto(`${url}/scroll.html`);
await page.waitForFunction(() => window.morph);
const screenshot = name => out && page.screenshot({ path: `${out}/${name}.png` });
const progress = () => page.evaluate(async () => (await window.morph.group('hero')).progress);

const elements = await page.evaluate(async () => (await window.morph.group('hero')).elements.length);
check('the group has every element', elements === 4, elements);
await page.waitForTimeout(1500);
await screenshot('0-start');
const shown = await page.evaluate(() => [...document.querySelectorAll('[data-morph-shown]')].map(e => e.textContent));
check('the first state is shown at rest', shown.join() === 'Shape', shown);

let previous = 0;
for (const [index, fraction] of [0.5, 1, 1.6, 2.5, 3].entries()) {
  await page.evaluate(f => scrollTo(0, innerHeight * f), fraction);
  await page.waitForTimeout(fraction % 1 ? 120 : 1500);
  const value = await progress();
  check(`scroll ${fraction}vh advances`, value > previous, +value.toFixed(3));
  previous = value;
  await screenshot(`${index + 1}-scroll-${fraction}`);
}
check('the end of the page is the last state', previous === 3, previous);

/** Animation frames run in 1.5 s, after letting a configuration settle. */
const frames = async options => {
  await page.evaluate(async options => (await window.morph.group('hero')).configure(options), options);
  await page.waitForTimeout(1200);
  const before = await page.evaluate(() => window.__frames);
  await page.waitForTimeout(1500);
  return (await page.evaluate(() => window.__frames)) - before;
};
const solid = await frames({});
check('the loop sleeps once the element is shown', solid === 0, solid);
const swaying = await frames({ solid: false });
check('particles keep swaying without it', swaying > 10, swaying);
const still = await frames({ idle: 0 });
check('and sleep without sway', still === 0, still);
check('no console errors', !errors.length, errors);

await close();
process.exit(failures.length ? 1 : 0);
