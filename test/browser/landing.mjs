// Usage: node test/browser/landing.mjs [outDir].
import { readFile } from 'node:fs/promises';
import { check, consoleErrors, failures, launch } from './harness.mjs';
import { particlePixels } from './measure.mjs';

const out = process.argv[2];
// The documentation is the README on GitHub: links are compared with it, not fetched.
const { homepage } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
const { browser, url, close } = await launch('site');
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, colorScheme: 'light' });
  const errors = consoleErrors(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(url);

  const waitForShown = selector => page.locator(`${selector}[data-morph-shown]`).waitFor();
  const scrollTo = (selector, offset) => page.evaluate(([selector, offset]) => {
    window.scrollTo({ top: document.querySelector(selector).getBoundingClientRect().top + scrollY - offset, behavior: 'instant' });
  }, [selector, offset]);
  const shot = async name => { if (out) await page.screenshot({ path: `${out}/landing-${name}.png` }); };
  const top = () => page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

  await waitForShown('#hero-stage svg');
  const heroPaint = () => page.locator('#hero-stage svg > path').evaluateAll(shapes =>
    shapes.map(shape => {
      const { fill, stroke } = getComputedStyle(shape);
      return fill === 'none' ? stroke : fill;
    }));
  const lightPaint = await heroPaint();
  check('the hero mark resolves to the palette and its ink', new Set(lightPaint).size === 4, lightPaint);
  const heroCredit = page.locator('#hero-credit');
  check('Riga is the wordmark icon, favicon, and initial SVG',
    (await page.locator('.site-header .wordmark img').getAttribute('src')).endsWith('/logo/riga.svg')
    && (await page.locator('link[rel="icon"]').first().getAttribute('href')).endsWith('/logo/riga-square.svg')
    && (await page.locator('#hero-stage svg').getAttribute('aria-label')).startsWith('Three in a row'));
  check('the hero keeps its three target controls and hides the image credit on the SVG tab', await page.locator('.hero-demo button').count() === 3
    && await heroCredit.isHidden()
    && await page.getByText('Choose a target', { exact: true }).count() === 0);
  const heroActions = page.locator('.hero-actions');
  const heroPlayground = heroActions.getByRole('link', { name: 'playground', exact: true });
  const heroDocs = heroActions.getByRole('link', { name: 'Docs', exact: true });
  check('the hero offers Copy, Playground, and Docs with reachable destinations',
    await heroActions.getByRole('button', { name: 'Copy npm install moteflux' }).isVisible()
    && await heroActions.getByRole('button').count() === 1
    && (await page.request.get(new URL(await heroPlayground.getAttribute('href'), url).href)).ok()
    && await heroDocs.getAttribute('href') === homepage);
  const installBox = await heroActions.locator('.install').boundingBox();
  const docsBox = await heroDocs.boundingBox();
  const tryBox = await heroPlayground.boundingBox();
  check('Docs sits beside the install button and the playground line below both',
    docsBox.x > installBox.x + installBox.width && docsBox.y === installBox.y && docsBox.height === installBox.height
    && tryBox.y > installBox.y + installBox.height, [installBox, docsBox, tryBox]);
  const headerLine = () => page.locator('.site-header').evaluate(element => element.classList.contains('is-scrolled'));
  const lineAtTop = await headerLine();
  await page.evaluate(() => window.scrollTo({ top: 40, behavior: 'instant' }));
  await page.locator('.site-header.is-scrolled').waitFor();
  await top();
  await page.locator('.site-header:not(.is-scrolled)').waitFor();
  check('the header line shows only once the page is scrolled', !lineAtTop && await page.locator('#rail-progress').textContent() === '1.00');
  await shot('hero');

  const title = page.getByRole('heading', { name: 'Morph text, SVGs and images with particles' });
  const titleSize = () => title.evaluate(element => [element.offsetWidth, element.offsetHeight]);
  const initialTitleSize = await titleSize();
  await waitForShown('[data-morph-group="title-target"]:text-is("SVGs")');
  await waitForShown('[data-morph-group="title-medium"]:text-is("motes")');
  await waitForShown('[data-morph-group="title-target"]:text-is("images")');
  await waitForShown('[data-morph-group="title-medium"]:text-is("dots")');
  const titleColors = group => title.locator(`[data-morph-group="${group}"]`).evaluateAll(words =>
    words.map(word => getComputedStyle(word).color));
  const [targetColors, mediumColors] = await Promise.all([titleColors('title-target'), titleColors('title-medium')]);
  check('the two headline groups reach their timed states without shifting the layout',
    new Set(targetColors).size === 3 && new Set(mediumColors).size === 3
    && targetColors.every((color, index) => color !== mediumColors[index] && color !== mediumColors.at(index - 1))
    && JSON.stringify(await titleSize()) === JSON.stringify(initialTitleSize));
  await shot('headline');

  await page.getByRole('button', { name: 'Text', exact: true }).evaluate(button => button.click());
  await waitForShown('.hero-word');
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await waitForShown('#hero-stage img');
  check('the hero settles on the Kandinsky reproduction with a public domain credit',
    await page.locator('.hero-controls [data-state="2"]').getAttribute('aria-pressed') === 'true'
    && (await page.locator('#hero-stage img').getAttribute('src')).endsWith('/gelb-rot-blau.jpg')
    && await heroCredit.isVisible()
    && (await heroCredit.getByRole('link', { name: 'Public Domain Mark 1.0' }).getAttribute('href')).endsWith('Kandinsky.jpg#Licensing')
    && await page.locator('#hero-stage img').evaluate(image =>
      Math.abs(image.clientWidth / image.clientHeight - image.naturalWidth / image.naturalHeight) < .02));
  if (out) {
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#hero-stage img')).opacity) > .99);
    await shot('photo');
  }
  const copy = page.locator('#copy-install');
  const copyBox = await copy.boundingBox();
  await copy.click();
  await page.getByRole('button', { name: 'Copied', exact: true }).waitFor();
  check('install command copies', await page.evaluate(() => navigator.clipboard.readText()) === 'npm install moteflux');
  await page.waitForFunction(() => !document.querySelector('#copy-install [data-morph-shown]'));
  await page.waitForTimeout(360);
  const copyParticles = await particlePixels(page, '.site-header, #copy-install');
  check('the Copy morph sends particles far beyond the button',
    // Only below it: the headline above has particles of its own.
    copyParticles.box && copyParticles.box[3] > copyBox.y + copyBox.height + 65, copyParticles);
  await waitForShown('.copy-confirmed');
  check('the Copied icon keeps the button size fixed', (await copy.boundingBox()).width === copyBox.width);

  const firstChapter = '.scroll-chapter:nth-of-type(1)';
  const firstHeight = await page.locator(firstChapter).evaluate(element => element.getBoundingClientRect().height);
  await scrollTo(firstChapter, 430 - firstHeight / 2);
  await waitForShown('#scroll-mark');
  await scrollTo(firstChapter, 430 - firstHeight);
  await page.waitForFunction(() => !document.querySelector('[data-morph-group="travel"][data-morph-shown]'));
  const chapterParticles = await particlePixels(page, '.site-header');
  check('the shape travels while all scroll headings remain static', chapterParticles.count > 300
    && await page.locator('#examples :is(h2,h3)[data-morph-group], #deck :is(h2,h3)[data-morph-group]').count() === 0
    && await page.locator('.scroll-chapter h3:visible').count() === 2, chapterParticles.count);
  const railValue = Number(await page.locator('#rail-progress').textContent());
  check('the rail beside the chapters shows the progress between their states',
    await page.locator('.scroll-rail').isVisible() && Math.abs(railValue - 1.5) < .05, railValue);

  const railAt = async middle => {
    await page.evaluate(y => window.scrollTo({ top: y - innerHeight / 2, behavior: 'instant' }), middle);
    await page.waitForTimeout(120);
    return page.evaluate(() => {
      const box = document.querySelector('.rail-marker').getBoundingClientRect();
      return [document.querySelector('#rail-progress').value, Math.round(box.top + box.height / 2 + scrollY)];
    });
  };
  const stops = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.scroll-chapter')].map(chapter => chapter.getBoundingClientRect());
    return boxes.map(box => box.top + box.height / 2 + scrollY);
  });
  const railReadings = [];
  for (const middle of [stops[0] - 200, ...stops, stops[1] + 200]) railReadings.push(await railAt(middle));
  check('the rail joins the middles of the chapters: its marker reads 1 and 2 there, and waits outside them',
    railReadings.every(([value, place], index) => {
      const stop = [0, 0, 1, 1][index];
      return Math.abs(value - [1, 2][stop]) < .01 && Math.abs(place - stops[stop]) <= 2;
    }), railReadings);

  for (let i = 2; i <= 2; i++) {
    const chapter = `.scroll-chapter:nth-of-type(${i})`;
    const height = await page.locator(chapter).evaluate(element => element.getBoundingClientRect().height);
    await scrollTo(chapter, 430 - height / 2);
    await waitForShown(`${chapter} .travel-mark`);
    check(`the moving illustration settles in chapter ${i}`,
      await page.locator('.scroll-chapter .travel-mark[data-morph-shown]').count() === 1);
    if (i === 2) {
      await shot('travel');
      await scrollTo(chapter, 430 - height);
      await page.waitForFunction(() => !document.querySelector('.scroll-chapter .travel-mark[data-morph-shown]'));
      await shot('travel-transition');
    }
  }

  const storyTrack = await page.locator('.story').evaluate(track => track.offsetHeight - track.querySelector('.story-stage').offsetHeight);
  check('the full-screen deck adds half a viewport of scroll per slide', storyTrack === 1.5 * 860, storyTrack);
  for (const [index, fraction] of [.17, .5, .83].entries()) {
    await scrollTo('.story', -storyTrack * fraction);
    const slide = page.locator(`.story-slide:nth-child(${index + 1})`);
    await page.locator(`.story-slide:nth-child(${index + 1}).is-shown`).waitFor();
    // The first plate rests in particles, the middle slide is the journey, the last one is the real element.
    if (index === 2) await waitForShown('.story-slide:nth-child(3) .story-art');
    const particles = index < 2 ? await particlePixels(page, '.site-header, .story-diagram') : null;
    check(`deck slide ${index + 1} shows its step`,
      await slide.locator('.story-art').count() === (index === 1 ? 0 : 1)
      && (index < 2 ? particles.count > 300 && await page.locator('.story-art[data-morph-shown]').count() === 0 : true), particles?.count);
    const stage = await page.locator('.story-stage').boundingBox();
    check(`deck slide ${index + 1} stays in the same full-screen stage`, Math.abs(stage.y) < 2
      && stage.x === 0 && stage.width === 1280 && stage.height === 860, stage);
    const filled = await page.locator('.deck-rail').evaluate(rail => Number(rail.style.getPropertyValue('--deck-progress')));
    const number = Number(await page.locator('#deck-progress').textContent());
    check(`the marker under deck slide ${index + 1} follows the scroll`, Math.abs(filled - fraction) < .01
      && number === index + 1, [filled, number]);
    if (index < 2) await shot(index === 0 ? 'deck-group' : 'deck');
  }
  await shot('deck-settle');
  // Back to the first slide: the plate forms again without any more scroll.
  for (const [fraction, slide] of [[.5, 2], [.32, 1], [.68, 3]]) {
    await scrollTo('.story', -storyTrack * fraction);
    await page.locator(`.story-slide:nth-child(${slide}).is-shown`).waitFor();
    check(`deck slide ${slide} is reached from either side`, await page.locator('.story-slide.is-shown').count() === 1);
  }

  const commandStates = page.locator('#command-stage img');
  const commandPosition = index => commandStates.nth(index).evaluate(element => {
    const stage = element.parentElement.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return [box.x - stage.x, box.y - stage.y, box.width, box.height];
  });
  const toSecond = page.getByRole('button', { name: 'Show Pyramid', exact: true });
  const toFirst = page.getByRole('button', { name: 'Show Orbit', exact: true });
  await page.evaluate(() => {
    const track = document.querySelector('.story');
    const from = track.getBoundingClientRect().top + scrollY + (track.offsetHeight - track.querySelector('.story-stage').offsetHeight);
    const command = document.querySelector('#command-stage').getBoundingClientRect();
    const to = command.top + scrollY + command.height / 2 - innerHeight * .60;
    window.scrollTo({ top: (from + to) / 2, behavior: 'instant' });
  });
  await page.waitForFunction(() => !document.querySelector('[data-morph-group="travel"][data-morph-shown]'));
  const handoffParticles = await particlePixels(page, '.site-header');
  check('the deck uses the same particles in the handoff to the command', handoffParticles.count > 300
    && await page.locator('#command-stage [data-morph-group="travel"]').count() === 12, handoffParticles.count);
  await shot('handoff');
  await scrollTo('#command-stage', 170);
  await waitForShown('#command-stage img:nth-child(1)');
  const position = await commandPosition(0);
  await toSecond.click();
  await page.waitForFunction(() => !document.querySelector('#command-stage img[data-morph-shown]'));
  const commandParticles = await particlePixels(page, '.site-header');
  check('the button triggers a particle transition', commandParticles.count > 300, commandParticles.count);
  await waitForShown('#command-stage img:nth-child(2)');
  check('Orbit morphs into Pyramid in the same place, and one counter says so', await toFirst.isVisible()
    && (await commandStates.nth(1).getAttribute('src')).endsWith('/t04.svg')
    && await page.locator('.command-names h3:visible').textContent() === 'Pyramid'
    && await page.locator('#command-count').textContent() === '2'
    && JSON.stringify(await commandPosition(1)) === JSON.stringify(position));
  await toFirst.click();
  await page.getByRole('button', { name: 'Show Signature', exact: true }).click();
  await waitForShown('#command-stage img:nth-child(12)');
  check('the previous arrow wraps around to the last mark', await page.locator('.command-count').textContent() === '12 / 12'
    && await page.locator('.command-names h3:visible').textContent() === 'Signature');
  await toFirst.click();
  await toSecond.click();
  await waitForShown('#command-stage img:nth-child(2)');
  await shot('command');

  await scrollTo('.motion-row', 100);
  check('the motion row has four motions, plus one of the page\'s own',
    await page.locator('.motion-tile').count() === 5 && await page.locator('.motion-tile.specimen--yours').count() === 1);
  await page.waitForFunction(() => document.querySelectorAll('.motion-tile [data-morph-ready]').length === 15);
  await page.waitForFunction(() => [...document.querySelectorAll('.motion-tile svg.is-current')].every(shape => shape.querySelector('rect')), null, { timeout: 8000 });
  const tileParticles = await particlePixels(page, '.site-header');
  check('every tile turns its triangle into a square on its own', tileParticles.count > 300
    && await page.locator('.motion-tile svg[data-morph-shown]').count() === 0, tileParticles.count);
  await shot('motions');
  await waitForShown('#command-stage img:nth-child(2)');
  await scrollTo('.story', -storyTrack * .83);
  await waitForShown('.story-slide:nth-child(3) .story-art');
  await scrollTo('#command-stage', 170);
  await waitForShown('#command-stage img:nth-child(2)');
  check('scrolling away and back keeps the manual state', await toFirst.isVisible());
  await toFirst.click();
  await waitForShown('#command-stage img:nth-child(1)');
  check('the reverse morph restores Orbit and its action', await toSecond.isVisible()
    && await page.locator('.command-names h3:visible').textContent() === 'Orbit');

  const preview = page.locator('main pre');
  const docs = page.getByRole('link', { name: /Read the documentation/ });
  check('one code preview leads to the Playground and documentation', await preview.count() === 1
    && (await preview.textContent()).includes('moteflux(')
    && await page.locator('main [role="tablist"]').count() === 0
    && await page.getByRole('link', { name: /Open the Playground/ }).getAttribute('href') === 'playground.html'
    && await docs.getAttribute('href') === homepage);
  if (out) {
    await scrollTo('#start', 85);
    await shot('resources');
  }

  await scrollTo('#obstacle-stage', 120);
  const word = page.locator('.obstacle-word');
  await waitForShown('.obstacle-word');
  const disk = page.locator('.obstacle-disk');
  // A key press stops the disk, which glides on its own otherwise.
  await disk.press('ArrowLeft');
  const diskBox = await disk.boundingBox();
  const wordBox = await word.boundingBox();
  await page.mouse.move(diskBox.x + diskBox.width / 2, diskBox.y + diskBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(wordBox.x + wordBox.width * .3, wordBox.y + wordBox.height / 2, { steps: 12 });
  await page.waitForFunction(() => !document.querySelector('.obstacle-word[data-morph-shown]'));
  const pushed = await particlePixels(page, '.site-header, .obstacle-disk');
  check('dragging the obstacle into the word keeps it in particles, pushed aside', pushed.count > 300, pushed.count);
  await shot('obstacle');
  await page.mouse.move(wordBox.x + wordBox.width / 2, wordBox.y + wordBox.height * 2.4, { steps: 12 });
  await page.mouse.up();
  await waitForShown('.obstacle-word');
  check('moving the obstacle away lets the word form again', true);

  await scrollTo('#particles', 80);
  await page.waitForFunction(() => document.querySelectorAll('.specimen-art[data-morph-ready]').length === 10);
  check('the grain section shows five patterns and five particles, the last of each the page\'s own, kept in particles',
    await page.locator('.specimen-art[data-morph-shown]').count() === 0
    && await page.locator('[data-morph-pattern]').count() === 4
    && await page.locator('.specimen--yours .specimen-art').count() === 2);
  await shot('grain');

  await scrollTo('#fallback', 80);
  const fallbackToggle = page.locator('#fallback-toggle');
  check('the fallback sheet reports this browser', await page.locator('#check-webgl').textContent() === 'available'
    && await page.locator('#check-motion').textContent() === 'no-preference'
    && await page.locator('#check-enabled').textContent() === 'drawing');
  await fallbackToggle.click();
  check('the header switch follows the fallback button', await page.locator('#motion-off').getAttribute('aria-pressed') === 'true'
    && await page.locator('#motion-off').getAttribute('aria-label') === 'Turn the particles back on');
  check('the fallback button shows the page without particles', (await page.locator('body > .morph-canvas').evaluateAll(canvases => canvases.every(canvas => canvas.hidden)))
    && await page.locator('[data-morph-ready]').count() === 0
    && await page.locator('.story-slide h3:visible').count() === 3
    && await page.locator('#check-enabled').textContent() === 'turned off'
    && await fallbackToggle.textContent() === 'Turn them back on'
    && await fallbackToggle.isVisible());
  await fallbackToggle.click();
  check('and turns them back on', await page.locator('html').getAttribute('data-morph-on') !== null
    && await page.locator('#check-enabled').textContent() === 'drawing');
  const offBox = await page.locator('#motion-off').boundingBox();
  const anchorTop = () => page.locator('#fallback-toggle').evaluate(button => Math.round(button.getBoundingClientRect().top));
  const anchorBefore = await anchorTop();
  await page.mouse.click(offBox.x + offBox.width / 2, offBox.y + offBox.height / 2);
  const anchorOff = await anchorTop();
  check('the header switch turns the particles off and keeps the page in place', await page.locator('html').getAttribute('data-morph-on') === null
    && Math.abs(anchorOff - anchorBefore) <= 1, [anchorBefore, anchorOff]);
  await page.mouse.click(offBox.x + offBox.width / 2, offBox.y + offBox.height / 2);
  await page.locator('html[data-morph-on]').waitFor();
  check('and back on, still in place', Math.abs(await anchorTop() - anchorBefore) <= 1
    && await page.locator('#motion-off').getAttribute('aria-pressed') === 'false');

  await top();
  await waitForShown('#hero-stage img');
  check('scrolling back restores the selected hero image', true);
  // Start from the left margin, so the path to the test points never crosses the photo.
  await page.mouse.move(4, 600);
  await waitForShown('#hero-stage img');
  const photo = page.locator('#hero-stage img');
  const photoBox = await photo.boundingBox();
  await page.mouse.move(photoBox.x + photoBox.width / 2, photoBox.y + photoBox.height + 65);
  await page.waitForTimeout(160);
  check('the smaller pointer radius keeps the photo formed from outside the stage artwork',
    await photo.getAttribute('data-morph-shown') !== null);
  await page.mouse.move(photoBox.x + photoBox.width / 2, photoBox.y + photoBox.height / 2, { steps: 4 });
  await page.waitForFunction(() => !document.querySelector('#hero-stage img').hasAttribute('data-morph-shown'));
  await page.mouse.move(0, 400);
  await waitForShown('#hero-stage img');

  await page.locator('#theme').click();
  await page.reload();
  await page.locator('#theme').waitFor();
  await waitForShown('#hero-stage svg');
  const darkPaint = await heroPaint();
  check('theme switches and persists', await page.locator('html').getAttribute('data-theme') === 'dark'
    && new Set(darkPaint).size === 4 && darkPaint.at(-1) !== lightPaint.at(-1), darkPaint);

  const motionPhone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const motionPhoneErrors = consoleErrors(motionPhone);
  await motionPhone.goto(url);
  await motionPhone.locator('#hero-stage svg[data-morph-shown]').waitFor();
  const targets = await motionPhone.locator('.hero-controls .segments').boundingBox();
  check('the target buttons are visible on the first mobile screen', targets.y + targets.height < 844, targets);
  const mobileLinks = await motionPhone.locator('.hero-try').boundingBox();
  check('the hero calls to action fit on the first mobile screen',
    mobileLinks.x >= 0 && mobileLinks.x + mobileLinks.width <= 390 && mobileLinks.y + mobileLinks.height < 844, mobileLinks);
  if (out) await motionPhone.screenshot({ path: `${out}/landing-mobile.png` });
  const mobileOff = await motionPhone.locator('#motion-off').boundingBox();
  check('the motion switch fits in the mobile header', mobileOff.x >= 0 && mobileOff.x + mobileOff.width <= 390
    && await motionPhone.evaluate(() => document.documentElement.scrollWidth) === 390, mobileOff);
  await motionPhone.evaluate(() => {
    const chapter = document.querySelector('.scroll-chapter').getBoundingClientRect();
    window.scrollTo({ top: chapter.top + scrollY + chapter.height / 2 - innerHeight / 2, behavior: 'instant' });
  });
  await motionPhone.locator('#scroll-mark[data-morph-shown]').waitFor();
  check('on mobile the shape forms in its first chapter',
    await motionPhone.locator('#scroll-mark[data-morph-shown]').count() === 1);
  const phoneMarker = await motionPhone.locator('.rail-marker').boundingBox();
  const phoneText = await motionPhone.locator('.chapter-copy h3').first().boundingBox();
  check('on mobile the rail runs in the margin, clear of the text', phoneMarker.x >= 0
    && phoneMarker.x + phoneMarker.width + 12 <= phoneText.x, [phoneMarker, phoneText.x]);
  await motionPhone.locator('.story').evaluate(track => {
    const distance = track.offsetHeight - track.querySelector('.story-stage').offsetHeight;
    window.scrollTo({ top: track.getBoundingClientRect().top + scrollY + distance * .45, behavior: 'instant' });
  });
  await motionPhone.locator('.story-slide:nth-child(2).is-shown').waitFor();
  const mobileStage = await motionPhone.locator('.story-stage').boundingBox();
  check('the deck fills the viewport on mobile', Math.abs(mobileStage.y) < 2 && mobileStage.width === 390 && mobileStage.height === 844, mobileStage);
  if (out) await motionPhone.screenshot({ path: `${out}/landing-mobile-deck.png` });
  await motionPhone.close();

  const phone = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });
  const phoneErrors = consoleErrors(phone);
  await phone.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await phone.goto(url);
  await phone.locator('.hero-controls').waitFor();
  const widths = await phone.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  check('the mobile layout fits and includes the install command', widths[0] === widths[1]
    && await phone.locator('#install-command').isVisible(), widths);
  await phone.getByRole('button', { name: 'Copy npm install moteflux', exact: true }).click();
  await phone.getByRole('button', { name: 'Copied', exact: true }).waitFor();
  check('with reduced motion, Copy confirms immediately and the headline remains static',
    await phone.locator('#motion-off').isHidden()
    && await phone.locator('.copy-confirmed').isVisible()
    && await phone.locator('[data-morph-group="title-target"].is-current').textContent() === 'text');
  await phone.getByRole('button', { name: 'Text', exact: true }).click();
  await phone.locator('.hero-word').waitFor();
  await phone.getByRole('button', { name: 'Show Pyramid', exact: true }).click();
  const fallback = {
    motionDisabled: await phone.locator('html').getAttribute('data-morph-on') === null,
    commandState: await phone.locator('.command-names h3:visible').textContent(),
    slidesVisible: await phone.locator('.story-slide h3:visible').count(),
    settingsHidden: await phone.locator('#motion-off').isHidden(),
  };
  check('interactive states and the deck have a reduced-motion fallback', fallback.motionDisabled
    && fallback.commandState === 'Pyramid' && fallback.slidesVisible === 3 && fallback.settingsHidden, fallback);
  check('with reduced motion the fallback sheet says so, and the disk and toggle are gone',
    await phone.locator('#check-motion').textContent() === 'reduce → plain HTML'
    && await phone.locator('#check-enabled').textContent() === 'off'
    && await phone.locator('#fallback-toggle').isHidden()
    && await phone.locator('.obstacle-disk').isHidden()
    && await phone.locator('.story-slide.is-shown').count() === 3);

  // Jumping to the end right after the hero formed: its last frame must not stay on the canvas.
  const jumper = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await jumper.goto(url);
  await jumper.locator('#hero-stage svg[data-morph-shown]').waitFor();
  await jumper.evaluate(() => scrollTo({ top: document.querySelector('#start').getBoundingClientRect().top + scrollY - 60, behavior: 'instant' }));
  await jumper.waitForTimeout(3000);
  const left = await particlePixels(jumper, '.site-header');
  check('no particles stay behind a group that left the view', left.count === 0, left);

  const allErrors = [...errors, ...motionPhoneErrors, ...phoneErrors];
  check('no console errors', allErrors.length === 0, allErrors);
} finally {
  await close();
}
process.exitCode = failures.length ? 1 : 0;
