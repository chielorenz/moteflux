// Usage: node test/browser/playground.mjs [outDir]. Exits 1 on any failed check.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { check, consoleErrors, failures, launch } from './harness.mjs';
import { inside, particlePixels } from './measure.mjs';

const out = process.argv[2];
const { browser, url, close } = await launch('site');
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = consoleErrors(page);
await page.goto(`${url}/playground.html`);
await page.waitForSelector('[data-morph-ready]');
await page.waitForTimeout(1000);
const playing = await page.locator('#play').getAttribute('aria-pressed');
check('the loop plays on load', playing === 'true', playing);
await page.waitForFunction(() => document.querySelectorAll('.destination')[1].getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
// Stop it and go back to the first state, so the checks below start from there.
await page.locator('.destination').first().click();
await page.waitForTimeout(1800);

const rectOf = selector => page.locator(selector).first().evaluate(element => element.getBoundingClientRect().toJSON());
const targetsBox = selector => page.evaluate(selector => {
  const rects = [...document.querySelectorAll(selector)].map(element => element.getBoundingClientRect()).filter(rect => rect.width);
  return [Math.min(...rects.map(r => r.left)), Math.min(...rects.map(r => r.top)), Math.max(...rects.map(r => r.right)), Math.max(...rects.map(r => r.bottom))];
}, selector);

/** Starts a transition, samples it mid-way and at rest, and checks where the particles are. */
async function checkMorph(name, start, { targets = '[data-morph-group]', midDelay = 200, formed = 1 } = {}) {
  await start();
  await page.waitForTimeout(midDelay);
  const mid = await particlePixels(page);
  if (out) await page.screenshot({ path: `${out}/pg-${name}-mid.png` });
  const preview = await rectOf('.scroll-preview');
  const [l, t, r, b] = await targetsBox(targets);
  const near = { left: l, top: t, right: r, bottom: b };
  await page.waitForTimeout(1800);
  const rest = await particlePixels(page);
  if (out) await page.screenshot({ path: `${out}/pg-${name}-rest.png` });
  const shown = await page.evaluate(() => [...document.querySelectorAll('[data-morph-shown]')].map(e => e.textContent.trim().slice(0, 12) || e.tagName));
  const problems = [];
  if (mid.count < 300) problems.push(`only ${mid.count} particle pixels mid-morph`);
  if (!inside(mid.box, preview, 1)) problems.push(`particles outside the preview ${JSON.stringify(mid.box)}`);
  if (!inside(mid.box, near, 60)) problems.push(`particles far from the targets ${JSON.stringify(mid.box)} vs ${JSON.stringify([l, t, r, b].map(Math.round))}`);
  if (shown.length !== formed) problems.push(`shown at rest: ${JSON.stringify(shown)}`);
  console.log(`${problems.length ? '✗' : '✓'} ${name}: mid ${mid.count}px ${JSON.stringify(mid.box)}, rest ${rest.count}px, shown ${JSON.stringify(shown)}${problems.length ? `\n    ${problems.join('\n    ')}` : ''}`);
  if (problems.length) failures.push(name);
}

/** What a file of the export dialog says now. */
async function exported(tab, path) {
  await page.click('#open-export');
  await page.click(`[data-export="${tab}"]`);
  await page.waitForFunction(tab => document.querySelector(`[data-export="${tab}"]`).getAttribute('aria-pressed') === 'true'
    && document.querySelector('#export').classList.contains('is-config') === (tab === 'config'), tab);
  if (path) await page.click(`[data-path="${path}"]`);
  const text = await page.textContent('#export-code');
  await page.click('#close-export');
  return text;
}

// The playground starts from the library's defaults: nothing to write.
const first = await page.locator('#navigation').inputValue();
const blank = await exported('config');
check('it starts with an empty config', first === 'scrub' && blank.includes('export const config: MotefluxOptions = {};'), { first, blank });
await page.locator('#navigation').selectOption('manual');

const destination = index => () => page.locator('.destination').nth(index).click();

await checkMorph('lab-to-word', destination(1), { midDelay: 900 });
// Buttons answer at once (manual); with a scroll navigation the scroll drives the morph.
await page.locator('#navigation').selectOption('scrub');
await checkMorph('lab-scroll-to-end', () => page.locator('.scroll-preview').evaluate(element => { element.scrollTop = element.scrollHeight; }), { midDelay: 150 });
// The shapes hold still, all in sight, while a wheel moves the marker along.
const centers = () => page.evaluate(() => [...document.querySelectorAll('.lab-target')].map(element => {
  const box = element.getBoundingClientRect();
  return [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)];
}));
const marker = () => page.evaluate(() => Number(document.querySelector('.timeline-marker').value));
for (const navigation of ['scrub', 'snap']) {
  await page.locator('#navigation').selectOption(navigation);
  await page.locator('#timeline').fill('0');
  await page.waitForTimeout(900);
  const [from, still] = [await marker(), await centers()];
  await page.mouse.move(400, 250);
  await page.mouse.wheel(0, 480);
  await page.waitForTimeout(1200);
  const [to, after] = [await marker(), await centers()];
  check(`${navigation}: the wheel moves the marker, not the shapes`, from === 1 && to > 1.5 && after.join() === still.join(), { from, to });
}
await page.locator('#navigation').selectOption('scrub');
for (const [layout, state] of [['pinned', .6], ['pinned', 2], ['page', .6], ['page', 1], ['page', 2.3]]) {
  await page.locator('#layout').selectOption(layout);
  await page.locator('#timeline').fill(String(state));
  await page.waitForTimeout(300);
  const [shown, top] = await page.evaluate(() => [Number(document.querySelector('.timeline-marker').value), document.querySelector('.scroll-preview').scrollTop]);
  check(`${layout}: the timeline scrolls to ${state}`, Math.abs(shown - 1 - state) < .02 && top > 0, { shown, top });
}
const scrollable = await page.evaluate(() => ['#anchor', '#hold', '#keepInView'].every(id => document.querySelector(id).checkVisibility()));
check('a page that scrolls shows its own settings', scrollable, scrollable);
await page.locator('#navigation').selectOption('manual');
await page.locator('[name="shape"]').nth(2).selectOption('star');
await page.waitForTimeout(800);
await checkMorph('lab-to-star-shape', destination(2), { midDelay: 700 });
await page.locator('[name="word"]').nth(1).fill('Hello');
await page.waitForTimeout(800);
await checkMorph('lab-edited-word', destination(1), { midDelay: 900 });
const layout = await page.evaluate(() => [...document.querySelectorAll('.lab-target')].map(element => {
  const box = element.getBoundingClientRect();
  return [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)];
}));
// Side by side, each above its card and its pin on the timeline.
const below = await page.evaluate(() => [...document.querySelectorAll('.target-card')].map((card, index) => {
  const box = card.getBoundingClientRect();
  const pin = document.querySelectorAll('.timeline-pins i')[index].getBoundingClientRect();
  return [Math.round(box.left + box.width / 2), Math.round(pin.left)];
}));
check('each target is above its card and its pin', layout.every(([x], index) => below[index].every(other => Math.abs(other - x) <= 3)), { layout, below });

// Draw on a canvas target: the stroke lands on the canvas and the group builds again.
await page.locator('[name="shape"]').nth(3).selectOption('drawing');
await page.waitForTimeout(800);
await destination(3)();
await page.waitForTimeout(2600);
const canvas = await page.locator('canvas.lab-target').boundingBox();
await page.mouse.move(canvas.x + canvas.width * .1, canvas.y + canvas.height * .9);
await page.mouse.down();
for (let step = 1; step <= 12; step++) await page.mouse.move(canvas.x + canvas.width * (.1 + step * .05), canvas.y + canvas.height * .9);
await page.mouse.up();
await page.waitForTimeout(1200);
const stroke = await page.evaluate(() => {
  const element = document.querySelector('canvas.lab-target');
  const [, , , alpha] = element.getContext('2d').getImageData(element.width * .4, element.height * .9, 1, 1).data;
  return { alpha, ready: element.hasAttribute('data-morph-ready') };
});
check('drawing on a canvas target', stroke.alpha > 200 && stroke.ready, stroke);

await page.locator('#ball').check();
await page.waitForTimeout(300);
const ball = await page.evaluate(() => {
  const element = document.querySelector('.obstacle-disk');
  return { shown: !element.hidden, obstacle: element.hasAttribute('data-morph-obstacle') };
});
await page.locator('#ball').uncheck();
check('the solid ball is an obstacle', ball.shown && ball.obstacle, ball);

// A link from the landing page brings its look, over the saved settings.
await page.goto(`${url}/playground.html?config=${encodeURIComponent(JSON.stringify({ dotSize: 6, pattern: 'hex', solid: false }))}`);
await page.waitForSelector('[data-morph-ready]');
await page.locator('#play').click();
const linked = await page.evaluate(() => [document.querySelector('#dotSize').value, document.querySelector('#pattern').value, document.querySelector('#solid').checked]);
check('a linked look is applied', linked.join() === '6,hex,false', linked);
await page.goto(`${url}/playground.html`);
await page.waitForSelector('[data-morph-ready]');
await page.locator('#play').click();
await page.waitForTimeout(800);

// Choosing a preset shows its name, and leaving it goes back to Custom. A look leaves the motion alone.
await page.locator('#motion-preset').selectOption('bouncy');
await page.locator('#preset').selectOption('look:blueprint');
const chosen = [await page.locator('#preset').inputValue(), await page.locator('#motion-preset').inputValue()];
check('a look and a motion are chosen apart, and both stay', chosen.join() === 'look:blueprint,bouncy', chosen);
await page.locator('#trailMode').selectOption('fade');
await page.locator('#trail').fill('400');
await page.locator('#trailShare').fill('0.25');
const trailing = [await page.locator('#preset').inputValue(), await exported('config')];
check('a trail leaves the preset and joins the code', trailing[0] === '' && /trail: 400,\n +trailShare: 0\.25,/.test(trailing[1]), trailing[0]);
// Functions of your own are printed whole.
await page.locator('#pattern').selectOption('stripes');
await page.locator('#trailMode').selectOption('path');
const own = await exported('config');
check('custom functions and the whole path join the code', /const stripes: PatternFunction = \(/.test(own) && /pattern: stripes,/.test(own) && /trail: Infinity,/.test(own), own.length);
// Every option of the library has a control.
const missing = await page.evaluate(async library => {
  const { defaults } = await import(library);
  return Object.keys(defaults).filter(key => !document.querySelector(`#${key}[data-option]`));
}, `/@fs${resolve(import.meta.dirname, '../../src/index.ts')}`);
check('every option has a control', missing.length === 0, missing);
await page.locator('#motion-preset').selectOption('standard');
await page.locator('button[type="reset"]').click();
await page.waitForTimeout(1200);
await page.locator('#navigation').selectOption('manual');

// Every field of the panel explains itself, under its name in the code.
const silent = await page.evaluate(() => [...document.querySelectorAll('#parameters :is(input, select)')].filter(field => !document.querySelector(`[data-help-for="${field.id}"]`)).map(field => field.id));
await page.locator('[data-help-for="stagger"]').hover();
const help = await page.evaluate(() => [document.querySelector('#help').matches(':popover-open'), document.querySelector('#help code').textContent, document.querySelector('#help p').textContent.length]);
await page.mouse.move(300, 200);
const gone = await page.evaluate(() => !document.querySelector('#help').matches(':popover-open'));
check('every setting has a help text', silent.length === 0 && help[0] && help[1] === 'stagger' && help[2] > 20 && gone, { silent, help, gone });

// The settings alone, copied without opening anything.
await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await page.click('#copy-config');
await page.waitForFunction(() => document.querySelector('#copy-config').textContent === 'Copied');
const config = await page.evaluate(() => navigator.clipboard.readText());
check('the config is copied', config === await exported('config') && /export const config: MotefluxOptions = \{\n  \/\/ Navigation\n  navigation: 'manual',\n\};/.test(config), config);

// A preset is written by name, with what was changed after it.
const set = (id, value) => page.locator(`#${id}`).evaluate((field, value) => {
  field.value = value;
  for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
}, value);
await page.selectOption('#motion-preset', 'rigid');
const rigid = await exported('config');
await set('stagger', '1');
const edited = await exported('config');
await page.selectOption('#preset', 'look:bubbles');
await page.selectOption('#motion-preset', 'rigid');
const mixed = await exported('config');
check('a preset is exported by name', rigid.includes("import { rigid } from 'moteflux/presets';") && rigid.includes("= {\n  ...rigid,\n\n  // Navigation\n  navigation: 'manual',\n};"), rigid);
check('with the options changed after it, under their section',
  edited.includes('  ...rigid,\n\n  // Motion\n  stagger: 1,\n\n  // Navigation\n') && edited.split(':').length === rigid.split(':').length + 1, edited);
check('a look with a motion', mixed.includes("import { bubbles, rigid } from 'moteflux/presets';") && mixed.includes("= {\n  ...bubbles,\n  ...rigid,\n\n  // Navigation\n  navigation: 'manual',\n};"), mixed);

// The code is colored, and what is copied is still exactly the file.
await page.click('#open-export');
for (const [tab, path] of [['config', 'moteflux.config.ts'], ['html', 'index.html'], ['react', 'src/App.tsx'], ['vue', 'src/App.vue'], ['svelte', 'src/App.svelte'], ['react', 'package.json'], ['html', 'moteflux.config.js']]) {
  await page.click(`[data-export="${tab}"]`);
  if (path === 'package.json' || path === 'moteflux.config.js') await page.click(`[data-path="${path}"]`);
  await page.waitForFunction(path => document.querySelector('#export-name').textContent === path && document.querySelector('#export-code span'), path);
  const found = await page.evaluate(() => new Set([...document.querySelectorAll('#export-code span')].map(span => getComputedStyle(span).color)).size);
  const text = await page.textContent('#export-code');
  await page.click('#copy-file');
  await page.waitForFunction(() => document.querySelector('#copy-file').textContent === 'Copied');
  check(`${path} is colored`, found >= 3 && await page.evaluate(() => navigator.clipboard.readText()) === text, found);
}
await page.click('#close-export');

// Each framework is a project with everything it needs, to download or to open in StackBlitz. Nothing is sent.
let posted = null;
await page.context().route('https://stackblitz.com/**', route => {
  posted = { url: route.request().url(), data: new URLSearchParams(route.request().postData()) };
  return route.fulfill({ body: '' });
});
// The library comes from npm, at this version: no copy of it is in the project.
const { version } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
// How each project's editor learns the data-morph-* attributes: types where the framework checks them, VS Code's data elsewhere.
const editor = {
  react: files => files.get('tsconfig.json')?.includes('"moteflux/attributes/react"'),
  vue: files => files.get('tsconfig.json')?.includes('"moteflux/attributes/vue"'),
  svelte: files => files.get('.vscode/settings.json')?.includes('moteflux/dist/attributes/html-data.json'),
  html: files => files.get('.vscode/settings.json')?.includes('moteflux/dist/attributes/html-data.json'),
};
const settings = await exported('config');
await page.click('#open-export');
for (const [framework, file, needs] of [['react', 'src/App.tsx', 'react'], ['vue', 'src/App.vue', 'vue'], ['svelte', 'src/App.svelte', 'svelte'], ['html', 'index.html', 'moteflux']]) {
  await page.click(`[data-export="${framework}"]`);
  await page.waitForFunction(file => document.querySelector('#export-name').textContent === file, file);
  const text = await page.textContent('#export-code');
  check(`${framework} shows ${file}`, text.includes('data-morph-group="demo"') && text.includes('moteflux(config)'), file);

  const configFile = framework === 'html' ? 'moteflux.config.js' : 'src/moteflux.config.ts';
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  // The directory of a zip lists its paths as plain text.
  const archive = (await readFile(await download.path())).toString('latin1');
  const inZip = [file, configFile, 'package.json'].filter(path => !archive.includes(`moteflux-${framework}/${path}`));
  if (archive.includes(`moteflux-${framework}/moteflux/`)) inZip.push('a copy of the library');
  check(`${framework} downloads`, download.suggestedFilename() === `moteflux-${framework}.zip` && inZip.length === 0, inZip);

  posted = null;
  const popup = page.waitForEvent('popup');
  await page.click('#open-project');
  const opened = await popup;
  for (let tries = 0; !posted && tries < 50; tries++) await page.waitForTimeout(100);
  await opened.close();
  const files = new Map([...posted?.data ?? []].flatMap(([key, value]) => (key.startsWith('project[files][') ? [[key.slice(15, -1), value]] : [])));
  const { dependencies = {}, devDependencies = {} } = JSON.parse(files.get('package.json') ?? '{}');
  const problems = [
    ...(needs in { ...dependencies, ...devDependencies } ? [] : [`no ${needs}`]),
    ...(dependencies.moteflux === `^${version}` ? [] : [`moteflux ${dependencies.moteflux}`]),
    ...[file, configFile, 'index.html'].filter(path => !files.has(path)),
    ...[...files.keys()].filter(path => path.startsWith('moteflux/')),
    // The components hold the very file of the Config tab.
    ...(framework === 'html' || files.get(configFile)?.replace(/\r\n/g, '\n') === settings ? [] : ['other settings']),
    ...(posted?.data.get('project[template]') === 'node' && posted.url.endsWith(encodeURIComponent(file)) ? [] : ['wrong address']),
    ...(editor[framework](files) ? [] : ['no attributes for the editor']),
  ];
  check(`${framework} opens in StackBlitz`, problems.length === 0, problems.length ? problems : files.size);
}
await page.keyboard.press('Escape');
check('Escape closes the dialog', !await page.locator('#export').evaluate(element => element.open), true);

// Settings saved before the crossfade was split keep their timing.
await page.evaluate(() => localStorage.setItem('moteflux:playground', JSON.stringify({ fade: '1000' })));
await page.reload();
await page.waitForSelector('[data-morph-ready]');
const fades = await page.evaluate(() => [document.querySelector('#fadeIn').value, document.querySelector('#fadeOut').value]);
check('an old crossfade setting is upgraded', fades.join() === '1000,600', fades);

// The theme switches the stage and the default text color, and is remembered.
const look = () => page.evaluate(() => [
  document.documentElement.dataset.theme,
  document.querySelectorAll('[name="color"]')[1].value,
  getComputedStyle(document.querySelector('.lab-page p.lab-target')).getPropertyValue('--morph-color'),
]);
const light = await look();
await page.click('#theme');
await page.waitForTimeout(1500);
const dark = await look();
check('the theme switches', light.join() === 'light,#1c1c19,#1c1c19' && dark.join() === 'dark,#f5f0e2,#f5f0e2', { light, dark });
await page.reload();
await page.waitForSelector('[data-morph-ready]');
const kept = await look();
check('and is remembered', kept.join() === dark.join(), kept);

// On a phone the stage sticks on top of the page, with a background: the particles must stay over it.
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
const phoneErrors = consoleErrors(phone);
await phone.goto(`${url}/playground.html`);
await phone.waitForSelector('[data-morph-ready]');
// Paused, so only the particles change between the two shots of the measure; then scrolled mid-morph.
await phone.locator('#play').click();
await phone.waitForTimeout(1500);
const phoneStage = await phone.locator('.stage').boundingBox();
await phone.mouse.move(phoneStage.x + phoneStage.width / 2, phoneStage.y + phoneStage.height / 2);
let most = 0;
for (let step = 0; step < 4; step++) {
  await phone.mouse.wheel(0, 120);
  await phone.waitForTimeout(120);
  most = Math.max(most, (await particlePixels(phone)).count);
}
check('on a phone the particles show over the stage', most >= 300 && !phoneErrors.length, { most, phoneErrors });
await phone.close();

console.log('console errors', JSON.stringify(errors));
await close();
process.exit(failures.length || errors.length ? 1 : 0);
