// Usage: node test/browser/regressions.mjs. Exits 1 on any failed check.
import { check, failures, launch } from './harness.mjs';
import { particlePixels, scrollLag } from './measure.mjs';

const { browser, url, close } = await launch('test/browser/fixtures');

/** Opens a blank page with `body`, runs `setup`, then starts moteflux (or runs `start`). */
async function open(body, setup = () => {}, start = () => { window.morph = window.lib.moteflux(); }) {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.errors = [];
  page.warnings = [];
  page.on('pageerror', error => page.errors.push(error.message));
  page.on('console', message => message.type() === 'warning' && !message.text().includes('GL Driver') && page.warnings.push(message.text()));
  await page.addInitScript(() => {
    // Measured from outside the library: whether a frame is scheduled, and the particles of the last draw.
    window.loop = { pending: new Set(), particles: 0, reads: 0 };
    // Every rasterization reads its pixels once.
    for (const proto of [CanvasRenderingContext2D.prototype, OffscreenCanvasRenderingContext2D.prototype]) {
      const { getImageData } = proto;
      proto.getImageData = function (...args) {
        window.loop.reads++;
        return getImageData.apply(this, args);
      };
    }
    const { requestAnimationFrame: request, cancelAnimationFrame: cancel } = window;
    window.requestAnimationFrame = callback => {
      const id = request(now => {
        window.loop.pending.delete(id);
        callback(now);
      });
      window.loop.pending.add(id);
      return id;
    };
    window.cancelAnimationFrame = id => {
      window.loop.pending.delete(id);
      cancel(id);
    };
    const { drawArrays } = WebGLRenderingContext.prototype;
    WebGLRenderingContext.prototype.drawArrays = function (mode, first, count) {
      window.loop.particles = count;
      return drawArrays.call(this, mode, first, count);
    };
    window.textures = 0;
    const { createTexture, deleteTexture } = WebGLRenderingContext.prototype;
    WebGLRenderingContext.prototype.createTexture = function () { window.textures++; return createTexture.call(this); };
    WebGLRenderingContext.prototype.deleteTexture = function (texture) { window.textures--; deleteTexture.call(this, texture); };
  });
  await page.goto(`${url}/blank.html`);
  await page.waitForFunction(() => window.lib);
  await page.evaluate(body => document.body.insertAdjacentHTML('afterbegin', body), body);
  await page.evaluate(setup);
  await page.evaluate(start);
  await page.waitForTimeout(1500);
  return page;
}

const shown = page => page.evaluate(() => [...document.querySelectorAll('[data-morph-shown]')].map(e => e.tagName));

{
  const page = await open(`<h1 data-morph-group="a">Healthy</h1>
    <svg data-morph-group="b" width="100" height="100"><rect width="100" height="100" fill="white" fill-opacity="0.5"/></svg>
    <svg data-morph-group="c" width="100" height="100"><rect width="100" height="100" fill="none"/></svg>`);
  const tags = await shown(page);
  check('faint and empty SVGs do not stop the engine', tags.join() === 'H1,svg' && !page.errors.length, { tags, errors: page.errors });
  const hidden = await page.evaluate(() => getComputedStyle(document.querySelectorAll('svg')[1]).opacity);
  check('an empty SVG is left visible', hidden === '1', hidden);
}

for (const [name, style, text] of [
  ['wrapped text', 'width:300px', 'Particles that morph nicely'],
  ['centered wrapped text', 'width:420px;text-align:center;line-height:.9', 'Particles that morph nicely'],
  ['line breaks', 'width:600px;text-transform:uppercase', 'One<br>Two<br>Three'],
]) {
  const page = await open(`<h1 data-morph-group="a" data-morph-solid="false" style="margin:40px;font-size:60px;${style}">${text}</h1>`);
  const compare = async label => {
    const box = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('h1'));
      return range.getBoundingClientRect().toJSON();
    });
    const { box: [left, top, right, bottom] } = await particlePixels(page);
    // Ink sits inside the line boxes, and covers most of them.
    const ok = left >= box.left - 8 && right <= box.right + 8 && top >= box.top - 8 && bottom <= box.bottom + 8
      && right - left > box.width * 0.8 && bottom - top > box.height * 0.65;
    check(label, ok, { particles: [left, top, right, bottom], text: [box.left, box.top, box.right, box.bottom].map(Math.round) });
  };
  await compare(name);
  if (name === 'wrapped text') {
    await page.evaluate(() => { document.querySelector('h1').style.width = '700px'; });
    await page.waitForTimeout(1500);
    await compare('text rewraps after a resize');
  }
}

{
  const page = await open(`<img data-morph-group="bad" src="missing.png" style="width:100px;height:100px">
    <h1 data-morph-group="count" data-morph-count="-1">Count</h1><h1 data-morph-group="ok">Ok</h1>`);
  const result = await page.evaluate(async () => {
    const ready = {};
    for (const name of ['ok', 'bad', 'count']) ready[name] = (await window.morph.group(name)).ready;
    return ready;
  }).catch(error => error.message);
  check('a failing group stays contained', result.ok && result.count && result.bad === false && !page.errors.length, result);
}

{
  const page = await open(`<div id="top"></div><section><h1 data-morph-group="a">One</h1></section>
    <section><h1 data-morph-group="a">Two</h1></section><section></section>`);
  await page.evaluate(() => { document.getElementById('top').style.height = '1500px'; });
  await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, 1500));
  await page.waitForTimeout(800);
  const progress = await page.evaluate(async () => (await window.morph.group('a')).progress);
  check('scroll stays in sync after content is added above', progress === 0, progress);
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-particle="<svg viewBox='0 0 1 1'><path d='M.5 0 1 1H0z'/></svg>"
    data-morph-solid="false">Star</h1>
    <div style="height:4000px"></div>`);
  for (let index = 0; index < 3; index++) {
    for (const top of [3000, 0]) {
      await page.evaluate(top => scrollTo(0, top), top);
      await page.waitForTimeout(400);
    }
  }
  const textures = await page.evaluate(() => window.textures);
  check('sprite textures are not leaked', textures === 1, textures);
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-navigation="manual" data-morph-easing="steps(2)"
      data-morph-spring="0" data-morph-stagger="0">One</h1>
    <h1 data-morph-group="a">Two</h1><h1 data-morph-group="b" data-morph-easing="wobble">Bad</h1>`);
  await page.evaluate(async () => (await window.morph.group('a')).goTo(1));
  await page.waitForTimeout(1500);
  const tags = await shown(page);
  const second = await page.evaluate(() => document.querySelectorAll('h1')[1].hasAttribute('data-morph-shown'));
  check('a custom easing without spring arrives', second && tags.length === 2 && !page.errors.length, { tags, errors: page.errors });
}

{
  const page = await open(`<style>h1 { position: absolute; margin: 0; }</style>
    <h1 data-morph-group="a" data-morph-navigation="manual" data-morph-solid="false" data-morph-pointer="off"
      data-morph-duration="1000" data-morph-spring="0" style="left:40px;top:40px">One</h1>
    <h1 data-morph-group="a" style="left:400px;top:600px">Two</h1>
    <h1 data-morph-group="a" style="left:700px;top:40px">Three</h1>`);
  // Not awaiting the promise of goTo: the checks look at the particles mid-flight.
  const goTo = index => page.evaluate(async index => { (await window.morph.group('a')).goTo(index); }, index);
  await goTo(2);
  await page.waitForTimeout(350);
  const { box } = await particlePixels(page);
  // Passing through the second state would take the particles to the bottom of the page.
  check('goTo morphs straight to its destination', box[3] < 250, box);
  // Interrupting carries on from where the particles are.
  await goTo(1);
  const { box: after } = await particlePixels(page);
  check('an interrupted goTo does not jump', after[3] < 420, after);
  await page.waitForTimeout(1500);
  const { box: end } = await particlePixels(page);
  check('and still arrives', end[1] > 560 && end[0] > 380 && end[2] < 600, end);
}

{
  const page = await open(`<h1 data-morph-group="a">One</h1><h1 data-morph-group="a">Two</h1>
    <svg data-morph-group="a" width="100" height="100"><rect width="100" height="100" fill="white"/></svg>`);
  const result = await page.evaluate(async () => {
    const elements = [...document.querySelectorAll('[data-morph-group]')];
    let most = 0;
    let done = false;
    const watch = () => {
      most = Math.max(most, elements.filter(element => +getComputedStyle(element).opacity > 0.05).length);
      if (!done) requestAnimationFrame(watch);
    };
    watch();
    const handle = await window.morph.group('a');
    await handle.rebuild();
    elements[1].textContent = 'Edited';
    await new Promise(resolve => setTimeout(resolve, 800));
    done = true;
    return { most, members: handle.elements.length };
  });
  check('a rebuild never shows the hidden members', result.most <= 1 && result.members === 3, result);
}

{
  const page = await open('');
  const shades = await page.evaluate(async () => {
    const { renderSprite } = window.internals;
    const center = async source => {
      const canvas = await renderSprite(source);
      const context = canvas.getContext('2d');
      return [16, 48].map(x => [...context.getImageData(x, 32, 1, 1).data]);
    };
    return {
      // Black on the left, mid gray on the right: one color, so all of it takes the target's.
      black: await center('<svg viewBox="0 0 2 1"><rect width="2" height="1"/></svg>'),
      // White and gray: gray darkens the target's color.
      shaded: await center(context => {
        context.fillRect(-0.5, -0.5, 0.5, 1);
        context.fillStyle = '#808080';
        context.fillRect(0, -0.5, 0.5, 1);
      }),
    };
  });
  const gray = ([red, green, blue]) => red === green && green === blue;
  const ok = shades.black.every(pixel => gray(pixel) && pixel[0] === 255 && pixel[3] === 255)
    && gray(shades.shaded[0]) && shades.shaded[0][0] === 255 && Math.abs(shades.shaded[1][0] - 128) < 4;
  check('particle sprites turn colors into shading', ok, shades);
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-idle="0" style="position:absolute;top:40px;left:40px;margin:0">Obstacle</h1>`);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend',
    '<div><div data-morph-obstacle style="position:fixed;top:20px;left:60px;width:80px;height:80px"></div></div>'));
  await page.waitForTimeout(1000);
  const tags = await shown(page);
  check('an obstacle added inside a wrapper is noticed', tags.length === 0, tags);
}

{
  const page = await open(`<h1 data-morph-group="a">One</h1><h1 data-morph-group="a" data-morph-pattern="zigzag">Two</h1>`);
  const added = await page.evaluate(async () => {
    document.body.insertAdjacentHTML('beforeend', '<section id="late"><h2 data-morph-group="late">Late</h2></section>');
    await new Promise(resolve => setTimeout(resolve, 400));
    return (await window.morph.group('late')).ready;
  });
  check('a group added later is built', added, added);
  const removed = await page.evaluate(async () => {
    const element = document.querySelector('#late h2');
    document.getElementById('late').remove();
    await new Promise(resolve => setTimeout(resolve, 400));
    const missing = await window.morph.group('late').then(() => false, () => true);
    return { missing, restored: !element.hasAttribute('data-morph-ready') };
  });
  check('a removed group is released', removed.missing && removed.restored, removed);
  // Losing one member of a text group used to loop forever while the DOM change was pending.
  const left = await page.evaluate(async () => {
    document.querySelector('h1').remove();
    await new Promise(resolve => setTimeout(resolve, 600));
    return (await window.morph.group('a')).elements.length;
  });
  check('removing a member does not freeze the page', left === 1, left);
  const destroyed = await page.evaluate(() => {
    window.morph.destroy();
    return {
      canvas: document.querySelectorAll('.morph-canvas').length,
      marked: document.querySelectorAll('[data-morph-ready], [data-morph-shown], [data-morph-on]').length,
      styles: [...document.querySelectorAll('h1')].map(element => element.getAttribute('style')).join(''),
    };
  });
  check('destroy leaves the page as it was', !destroyed.canvas && !destroyed.marked && !destroyed.styles && !page.errors.length, destroyed);
}

{
  // Not solid: the particles keep drawing at rest, so the last draw counts them.
  const page = await open(`<h1 data-morph-group="a" data-morph-navigation="manual" data-morph-solid="false">One</h1><h1 data-morph-group="a">Two</h1>`);
  const result = await page.evaluate(async () => {
    const handle = await window.morph.group('a');
    const events = { change: [], ready: [] };
    handle.on('change', value => events.change.push(value));
    handle.on('ready', value => events.ready.push(value));
    await handle.configure({ count: 256 });
    handle.goTo(1);
    await new Promise(resolve => setTimeout(resolve, 1200));
    return { ...events, progress: handle.progress, index: handle.index, particles: window.loop.particles };
  });
  check('a handle reconfigures, navigates and reports',
    result.ready.join() === '2' && result.change.at(-1) === 1 && result.progress === 1 && result.index === 1 && result.particles === 256, result);
}

/** Progress of group "a" once settled at a scroll position, in viewport heights. */
const progressAt = async (page, fraction) => {
  await page.evaluate(fraction => scrollTo(0, innerHeight * fraction), fraction);
  await page.waitForTimeout(1200);
  return page.evaluate(async () => (await window.morph.group('a')).progress);
};

{
  const page = await open(`<style>h1 { margin: 0; }</style>
    <section><h1 data-morph-group="a" data-morph-navigation="snap" data-morph-anchor="0" data-morph-hold="0">One</h1></section>
    <section><h1 data-morph-group="a">Two</h1></section>`);
  const progress = [await progressAt(page, 0.05), await progressAt(page, 0.55), await progressAt(page, 0.97)];
  check('snap navigation', progress[0] === 0 && progress[1] > 0.3 && progress[1] < 0.7 && progress[2] === 1, progress);
}

{
  const page = await open(`<style>h1 { margin: 0; }</style><div style="height:2100px"><div style="position:sticky;top:0;height:700px">
    <h1 data-morph-group="a">One</h1><h1 data-morph-group="a">Two</h1><h1 data-morph-group="a">Three</h1></div></div>`);
  const progress = await progressAt(page, 1);
  check('a sticky stage splits its scroll range', Math.abs(progress - 1) < 0.02, progress);
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-solid="false">Context</h1>`);
  const before = (await particlePixels(page)).count;
  await page.evaluate(async () => {
    const extension = document.querySelector('.morph-canvas').getContext('webgl').getExtension('WEBGL_lose_context');
    extension.loseContext();
    await new Promise(resolve => setTimeout(resolve, 200));
    extension.restoreContext();
  });
  await page.waitForTimeout(800);
  const after = (await particlePixels(page)).count;
  check('particles come back after a lost context', before > 300 && after > before * 0.8 && !page.errors.length, { before, after, errors: page.errors });
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-navigation="manual">One</h1><h1 data-morph-group="a">Two</h1>`);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async () => (await window.morph.group('a')).goTo(1));
  await page.waitForTimeout(600);
  const result = await page.evaluate(() => ({
    enabled: window.morph.enabled,
    opacity: [...document.querySelectorAll('h1')].map(element => getComputedStyle(element).opacity),
  }));
  check('reduced motion shows the real elements', !result.enabled && result.opacity.join() === '1,1', result);
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-navigation="manual" data-morph-duration="6000" style="opacity:.65">One</h1>
    <h1 data-morph-group="a">Two</h1><h2 data-morph-group="b" data-morph-solid="false">Another group</h2>`);
  const disabled = await page.evaluate(async () => {
    const morph = window.morph;
    const handle = window.handle = await morph.group('a');
    const flight = handle.goTo(1);
    morph.disable();
    morph.disable();
    const flag = document.documentElement.hasAttribute('data-morph-on');
    const canvasHidden = document.querySelector('.morph-canvas').hidden;
    const opacity = [...document.querySelectorAll('h1,h2')].map(element => getComputedStyle(element).opacity);
    const arrived = await flight;
    await handle.configure({ count: 256 });
    const stillOriginal = !document.querySelector('[data-morph-ready], [data-morph-shown]');
    return { enabled: morph.enabled, flag, canvasHidden, opacity, arrived, stillOriginal, progress: handle.progress };
  });
  check('disable reveals the original elements immediately and survives a rebuild',
    !disabled.enabled && !disabled.flag && disabled.canvasHidden && disabled.opacity.join() === '0.65,1,1'
    && disabled.arrived && disabled.stillOriginal && disabled.progress === 1, disabled);
  await page.waitForFunction(() => !window.loop.pending.size);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page.evaluate(() => {
    window.morph.enable();
    return { enabled: window.morph.enabled, canvasHidden: document.querySelector('.morph-canvas').hidden };
  });
  check('enable still respects reduced motion', !reduced.enabled && reduced.canvasHidden, reduced);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => !document.querySelector('.morph-canvas').hidden
    && document.querySelector('h1:nth-of-type(2)[data-morph-shown]'));
  const resumed = await page.evaluate(async () => ({
    enabled: window.morph.enabled,
    sameHandle: await window.morph.group('a') === window.handle,
    progress: window.handle.progress,
    canvasHidden: document.querySelector('.morph-canvas').hidden,
  }));
  check('enabling restores rendering and keeps the original group handle and state',
    resumed.enabled && resumed.sameHandle && resumed.progress === 1 && !resumed.canvasHidden && !page.errors.length, resumed);
  await page.close();
}

{
  const page = await open('');
  const result = await page.evaluate(async () => {
    window.morph.destroy();
    document.body.insertAdjacentHTML('afterbegin', `<section id="first"><h1 data-morph-group="a">One</h1></section>
      <section id="second"><h1 data-morph-group="b">Two</h1></section>`);
    const first = window.lib.moteflux({ root: document.querySelector('#first') });
    const second = window.lib.moteflux({ root: document.querySelector('#second') });
    await Promise.all([first.group('a'), second.group('b')]);
    first.disable();
    const isolated = !document.querySelector('#first [data-morph-ready]')
      && !!document.querySelector('#second [data-morph-ready]')
      && document.documentElement.hasAttribute('data-morph-on') && second.enabled;
    first.destroy();
    const stillOn = document.documentElement.hasAttribute('data-morph-on');
    second.destroy();
    first.enable();
    return { isolated, stillOn, cleared: !document.documentElement.hasAttribute('data-morph-on'), destroyed: !first.enabled };
  });
  check('disabling or destroying one instance leaves another instance rendering',
    result.isolated && result.stillOn && result.cleared && result.destroyed && !page.errors.length, result);
  await page.close();
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-fade-in="900" data-morph-fade-out="50">Fade</h1>`);
  const durations = await page.evaluate(async () => {
    const element = document.querySelector('h1');
    const shown = getComputedStyle(element).transitionDuration;
    (await window.morph.group('a')).configure({ solid: false });
    await new Promise(resolve => setTimeout(resolve, 300));
    return [shown, getComputedStyle(element).transitionDuration];
  });
  check('fade in and fade out have their own duration', durations.join() === '0.9s,0.05s', durations);
}

{
  const square = size => `<svg data-morph-group="a" viewBox="0 0 1 1" style="display:block;width:${size}px;height:${size}px"
    ${size === 300 ? 'data-morph-spacing="6" data-morph-solid="false"' : ''}><rect width="1" height="1" fill="white"/></svg>`;
  const page = await open(square(300) + square(60));
  const particles = () => page.evaluate(() => window.loop.particles);
  // 300² px at 6 px apart: 2500 points, plus headroom.
  const large = await particles();
  check('spacing sizes a group by its largest target', large > 2500 && large < 3400 && !page.errors.length, { large, errors: page.errors });
  await page.evaluate(async () => (await window.morph.group('a')).configure({ spacing: 12 }));
  await page.waitForTimeout(800);
  const sparse = await particles();
  check('a new spacing rebuilds the group', sparse > 600 && sparse < 900, { sparse });
  const readsBefore = await page.evaluate(() => window.loop.reads);
  await page.evaluate(() => { document.querySelector('svg').style.width = document.querySelector('svg').style.height = '600px'; });
  await page.waitForTimeout(1500);
  const grown = await particles();
  const reads = await page.evaluate(() => window.loop.reads) - readsBefore;
  check('a target that outgrows its particles gets more, without drawing it again',
    grown > 2500 && grown < 3400 && reads === 0 && !page.errors.length, { grown, reads, errors: page.errors });
}

{
  const page = await open(`<svg data-morph-group="a" data-morph-solid="false" width="200" height="200" style="margin:100px;display:block">
    <rect width="200" height="200" fill="white"/></svg>`);
  const { box } = await particlePixels(page);
  check('an SVG without a viewBox fills its box', box && box[0] < 112 && box[1] < 112 && box[2] > 288 && box[3] > 288, box);
}

{
  const circle = encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><circle cx='50' cy='50' r='50' fill='white'/></svg>`);
  const page = await open(`<img data-morph-group="a" data-morph-solid="false" src="data:image/svg+xml,${circle}"
    style="margin:100px;display:block;width:300px;height:100px;object-fit:contain">`);
  const { box } = await particlePixels(page);
  // A 100 × 100 circle in the middle of the 300 × 100 box.
  check('an image keeps its object-fit', box && box[0] > 180 && box[2] < 320, box);
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-solid="false" style="color:rgb(255,0,0)">Colors</h1>`);
  const colors = async () => {
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 400, height: 120 } });
    return page.evaluate(async data => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      let red = 0, blue = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] > 150 && pixels[index + 2] < 80) red++;
        if (pixels[index + 2] > 150 && pixels[index] < 80) blue++;
      }
      return { red, blue };
    }, shot.toString('base64'));
  };
  const before = await colors();
  await page.evaluate(async () => {
    document.querySelector('h1').style.color = 'rgb(0,0,255)';
    await window.morph.refresh();
  });
  await page.waitForTimeout(800);
  const after = await colors();
  check('refresh() draws text in its new color', before.red > 300 && after.blue > 300 && after.red < 30, { before, after });
}

{
  const ring = (size, extra = '') => `<svg data-morph-group="a" ${extra} viewBox="0 0 10 10" style="display:block;width:${size}px;height:${size}px">
    <circle cx="5" cy="5" r="4" fill="none" stroke="white" stroke-width="2"/></svg>`;
  const page = await open(ring(400, 'data-morph-spacing="40"') + ring(30));
  const ready = await page.evaluate(async () => (await window.morph.group('a')).ready);
  check('a target too small for its spacing keeps the group', ready && !page.errors.length, { ready, errors: page.errors });
}

for (const [name, style, text] of [
  ['justified text', 'width:420px;text-align:justify;font-size:40px', 'Particles that morph rather nicely across many words of text'],
  ['Arabic text', 'font-size:60px;direction:rtl;width:600px', 'مرحبا بالعالم'],
]) {
  const page = await open(`<h1 data-morph-group="a" data-morph-solid="false" style="margin:40px;${style}">${text}</h1>`);
  const box = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('h1'));
    return range.getBoundingClientRect().toJSON();
  });
  const { box: ink } = await particlePixels(page);
  const ok = ink && ink[0] >= box.left - 8 && ink[2] <= box.right + 8 && ink[1] >= box.top - 8 && ink[3] <= box.bottom + 8
    && ink[2] - ink[0] > box.width * 0.85;
  check(`${name} lands on the page text`, ok, { particles: ink, text: [box.left, box.top, box.right, box.bottom].map(Math.round) });
}

{
  // An obstacle far down the page does not keep the loop awake; once scrolled into view it does.
  const page = await open(`<h1 data-morph-group="a" data-morph-idle="0" style="margin:40px">Still</h1>
    <div style="height:3000px"></div><div data-morph-obstacle style="width:80px;height:80px"></div>
    <h1 data-morph-group="b" data-morph-idle="0" style="margin:40px">Near</h1>`);
  await page.waitForTimeout(1500);
  const asleep = await page.evaluate(() => window.loop.pending.size === 0);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(500);
  const watching = await page.evaluate(() => window.loop.pending.size > 0);
  check('an obstacle off screen lets the loop sleep, and is watched once on screen', asleep && watching && !page.errors.length,
    { asleep, watching, errors: page.errors });
  await page.close();
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-pointer="hover" data-morph-idle="0" style="margin:40px">Hover</h1>`);
  await page.mouse.move(800, 600);
  await page.mouse.move(820, 620);
  await page.waitForTimeout(1500);
  const far = await page.evaluate(() => window.loop.pending.size > 0);
  await page.mouse.move(80, 60);
  await page.waitForTimeout(100);
  const shownNear = await shown(page);
  await page.waitForTimeout(2000);
  const still = await page.evaluate(() => window.loop.pending.size > 0);
  check('hover far from a group lets the loop sleep', far === false, far);
  check('a hovering pointer that stops lets the loop sleep', still === false && shownNear.length === 0, { still, shownNear });
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-pointer="hover" data-morph-idle="0" style="margin:40px">Touch</h1>`);
  const point = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('h1'));
    const rect = range.getBoundingClientRect();
    return { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
  });
  const touch = (type, buttons) => page.evaluate(([type, point, buttons]) => {
    dispatchEvent(new PointerEvent(type, { ...point, pointerType: 'touch', buttons, bubbles: true }));
  }, [type, point, buttons]);
  await touch('pointerdown', 1);
  await touch('pointermove', 1);
  await page.waitForTimeout(300);
  const pressed = await shown(page);
  await touch('pointerup', 0);
  await page.waitForTimeout(1500);
  const released = await shown(page);
  check('a finger pushes particles while it touches', pressed.length === 0 && released.join() === 'H1', { pressed, released });
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-navigation="manual" data-morph-duration="300">One</h1>
    <h1 data-morph-group="a">Two</h1><h1 data-morph-group="a">Three</h1>`);
  const result = await page.evaluate(async () => {
    const handle = await window.morph.group('a');
    const settled = [];
    handle.on('settled', index => settled.push(index));
    const superseded = handle.goTo(1);
    const arrived = await handle.goTo(2);
    const again = await handle.goTo(2);
    const invalid = await handle.goTo(7);
    return { superseded: await superseded, arrived, again, invalid, settled, index: handle.index };
  });
  check('goTo resolves when the particles settle', result.superseded === false && result.arrived && result.again
    && result.invalid === false && result.settled.join() === '2', result);
  const destroyed = await page.evaluate(async () => {
    const handle = await window.morph.group('a');
    window.morph.destroy();
    return handle.goTo(0);
  });
  check('goTo after destroy resolves false', destroyed === false && !page.errors.length, { destroyed, errors: page.errors });
}

{
  const page = await open(`<h1 data-morph-group="a">Live</h1>`);
  const before = await shown(page);
  await page.evaluate(() => document.querySelector('h1').setAttribute('data-morph-solid', 'false'));
  await page.waitForTimeout(800);
  const after = await shown(page);
  check('data-morph-* options apply when they change', before.join() === 'H1' && after.length === 0, { before, after });
}

{
  // A group's options can sit on any of its elements: moving the elements around changes nothing.
  const page = await open(`<h1 data-morph-group="a">One</h1><h1 data-morph-group="a" data-morph-solid="false">Two</h1>`);
  const second = await shown(page);
  await page.evaluate(() => document.querySelectorAll('h1')[1].removeAttribute('data-morph-solid'));
  await page.waitForTimeout(800);
  const removed = await shown(page);
  check('an option on the second element applies to the group, and so does its change', second.length === 0 && removed.join() === 'H1',
    { second, removed });
  await page.evaluate(() => {
    const [one, two] = document.querySelectorAll('h1');
    one.setAttribute('data-morph-dot-size', '4');
    two.setAttribute('data-morph-dot-size', '8');
  });
  await page.waitForTimeout(800);
  check('two elements that disagree make a warning naming both', page.warnings.some(text =>
    text.includes('Group "a" has data-morph-dot-size="4" on its element 1 and "8" on its element 2')) && !page.errors.length,
  { warnings: page.warnings, errors: page.errors });
}

{
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    WebGLRenderingContext.prototype.createProgram = () => null;
  });
  await page.goto(`${url}/blank.html`);
  await page.waitForFunction(() => window.lib);
  const result = await page.evaluate(async () => {
    document.body.insertAdjacentHTML('afterbegin', '<h1 data-morph-group="a">Fallback</h1>');
    const morph = window.lib.moteflux();
    const handle = await morph.group('a');
    return { enabled: morph.enabled, ready: handle.ready, opacity: getComputedStyle(document.querySelector('h1')).opacity };
  }).catch(error => error.message);
  check('a broken WebGL falls back to the elements', result.enabled === false && result.opacity === '1' && !errors.length, { result, errors });
}

{
  const page = await open('');
  const curves = await page.evaluate(async () => {
    const { resolveEasing } = window.internals;
    const at = (easing, t) => resolveEasing(easing)?.(t);
    return {
      linear: at('linear', 0.3),
      ease: at('ease', 0.5),
      steps: [at('steps(4)', 0.3), at('step-end', 0.99), at('step-start', 0.01)],
      piecewise: at('linear(0, 0.25 75%, 1)', 0.375),
      overshoot: at('cubic-bezier(0.34, 1.56, 0.64, 1)', 0.6),
      invalid: resolveEasing('wobble'),
      own: at(t => t * t, 0.5),
    };
  });
  const near = (a, b) => Math.abs(a - b) < 0.01;
  check('easings come from the browser', near(curves.linear, 0.3) && near(curves.ease, 0.8024)
    && near(curves.steps[0], 0.25) && curves.steps[1] === 0 && near(curves.steps[2], 1) && near(curves.piecewise, 0.125)
    && curves.overshoot > 1 && curves.invalid === null && curves.own === 0.25, curves);
}

{
  const page = await open(`<canvas data-morph-group="a" data-morph-solid="false" width="200" height="100" style="margin:100px;display:block"></canvas>`,
    () => {
      const context = document.querySelector('canvas').getContext('2d');
      context.fillStyle = 'white';
      context.fillRect(100, 0, 100, 100);
    });
  const { box } = await particlePixels(page);
  check('a canvas is a target', box && box[0] > 190 && box[2] < 310 && box[1] < 110, box);
}

{
  const circle = encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'><rect width='1' height='1'/></svg>`);
  const page = await open(`<h1 data-morph-group="a" data-morph-solid="false" data-morph-dot-size="12" data-morph-count="64"
    data-morph-particle="data:image/svg+xml,${circle}">Square</h1>`);
  const before = (await particlePixels(page)).count;
  await page.evaluate(async () => (await window.morph.group('a')).configure({ particle: 'circle' }));
  await page.waitForTimeout(300);
  const after = (await particlePixels(page)).count;
  // Square dots cover more pixels than round ones of the same size (4 / π).
  check('a particle can be an image URL', before > after * 1.15 && !page.errors.length, { before, after, errors: page.errors });
}

{
  // Names in attributes resolve against what moteflux() was given; a look and a motion go together.
  const page = await open(`<h1 data-morph-group="a" data-morph-preset="bubbles jelly" data-morph-pattern="spiral"
    data-morph-count="1024" data-morph-dot-size="10">Named</h1>`, () => {}, () => {
    const { presets, particles, patterns } = window.modules;
    window.morph = window.lib.moteflux({ patterns, particles, presets });
  });
  const textures = await page.evaluate(() => window.textures);
  check('registered names resolve without warnings, and the look of a preset brings its particle',
    textures === 1 && !page.warnings.length && !page.errors.length && (await particlePixels(page)).count > 300,
    { textures, warnings: page.warnings, errors: page.errors });
}

{
  const page = await open(`<h1 data-morph-group="a" data-morph-preset="nowhere" data-morph-particle="ring">Plain</h1>
    <h1 data-morph-group="b" data-morph-pattern="spiral">Grid</h1>`);
  const warned = kind => page.warnings.some(text => text.includes(kind));
  check('unregistered names warn with a hint and fall back, and the page still draws',
    warned('No preset named "nowhere"') && warned('No particle named "ring"') && warned("import * as patterns from 'moteflux/patterns'")
    && (await shown(page)).length === 2 && !page.errors.length, { warnings: page.warnings, errors: page.errors });
}

{
  // An instance whose root is held still on screen makes only the fixed layer.
  const page = await open(`<header style="position:sticky;top:0"><h1 data-morph-group="mark" data-morph-solid="false" style="margin:0">Mark</h1></header>
    <div style="height:2000px"></div>`, () => {}, () => { window.morph = window.lib.moteflux({ root: document.querySelector('header') }); });
  const canvases = await page.evaluate(() => document.querySelectorAll('.morph-canvas').length);
  const drawn = (await particlePixels(page)).count;
  check('a root inside a sticky element makes a single canvas, and draws on it', canvases === 1 && drawn > 200 && !page.errors.length,
    { canvases, drawn, errors: page.errors });
  await page.close();
}

{
  // An SVG with a viewBox and no size gets the viewBox's proportions before it is drawn: some
  // browsers draw such an image on a canvas as 300×150, squeezing a square drawing.
  const page = await open('<p>SVG</p>', () => {}, () => {});
  const sized = await page.evaluate(() => {
    const { sizeSvg } = window.internals;
    const read = markup => {
      const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
      return [root.getAttribute('width'), root.getAttribute('height')];
    };
    const ns = 'xmlns="http://www.w3.org/2000/svg"';
    return {
      wide: read(sizeSvg(`<svg ${ns} viewBox="0 0 240 120"><rect width="240" height="120"/></svg>`)),
      unit: read(sizeSvg(`<svg ${ns} viewBox="-.5 -.5 1 1"><circle r=".4"/></svg>`)),
      kept: sizeSvg(`<svg ${ns} width="10" height="20" viewBox="0 0 1 2"/>`),
    };
  });
  check('an SVG without a size gets its viewBox proportions', sized.wide.join() === '512,256' && sized.unit.join() === '512,512'
    && sized.kept === null && !page.errors.length, sized);
  await page.close();
}

// keepInView pulls a target into view only on a morph from a shape in view to one out of it.
for (const [name, markup, scroll, pulled] of [
  ['a shape half out of view morphs in place', 'stacked', 424, false],
  ['a shape just out of view morphs in place, out of view', 'stacked', 520, false],
  ['a morph from a shape in view to one out of it forms in view', 'apart', 0, true],
]) {
  const words = markup === 'stacked'
    ? `<div style="height:400px"></div><div style="position:relative;height:60px;font:700 50px sans-serif">
      <span data-morph-group="a" style="position:absolute">dots</span><span data-morph-group="a" style="position:absolute">particles</span></div>`
    : `<div style="height:100px;font:700 50px sans-serif"><span data-morph-group="a">dots</span></div><div style="height:1400px"></div>
      <div style="font:700 50px sans-serif"><span data-morph-group="a">particles</span></div>`;
  const page = await open(`${words}<div style="height:2000px"></div>`, () => {
    const { Engine } = window.internals;
    const tick = Engine.prototype.tick;
    Engine.prototype.tick = function (now) { window.engine = this; return tick.call(this, now); };
  }, () => { window.morph = window.lib.moteflux({ navigation: 'manual', duration: 900 }); });
  const pull = await page.evaluate(async scroll => {
    scrollTo(0, scroll);
    await new Promise(resolve => setTimeout(resolve, 600));
    const target = window.engine.groups[0].members[1];
    (await window.morph.group('a')).goTo(1);
    let worst = 0;
    const start = performance.now();
    await new Promise(resolve => {
      const frame = () => {
        worst = Math.max(worst, Math.abs(target.place.y - target.rawY) * innerWidth / 2);
        if (performance.now() - start < 1100) requestAnimationFrame(frame); else resolve();
      };
      requestAnimationFrame(frame);
    });
    return Math.round(worst);
  }, scroll);
  check(name, (pulled ? pull > 50 : pull === 0) && !page.errors.length, { pull, errors: page.errors });
  await page.close();
}

// Particles keep up with their element while the page scrolls: in the flow of the page, the
// compositor moves their layer; held still by a sticky ancestor, they are drawn on the fixed one.
for (const [name, wrap] of [
  ['in the flow of the page', body => `<div style="height:700px"></div>${body}<div style="height:2000px"></div>`],
  ['held by a sticky ancestor', body => `<div style="height:2600px"><div style="position:sticky;top:300px;padding-top:1px">${body}</div></div>`],
]) {
  const page = await open(wrap(`<div id="frame" style="margin-left:300px;width:160px;height:160px;border:4px solid #000">
      <svg data-morph-group="a" data-morph-solid="false" data-morph-idle="0" data-morph-pointer="off" data-morph-spacing="6"
        viewBox="0 0 1 1" style="display:block;width:160px;height:160px"><rect width="1" height="1" fill="#f00"/></svg></div>`),
    // The box stays whole on screen, so its border can be found in every frame.
    () => { document.body.style.background = '#fff'; scrollTo(0, 100); });
  await page.setViewportSize({ width: 900, height: 900 });
  await page.waitForTimeout(1500);
  const lag = await scrollLag(page, '#frame');
  const worst = Math.max(...lag.map(Math.abs));
  check(`particles ${name} scroll with it`, lag.length > 40 && worst <= 2 && !page.errors.length,
    { frames: lag.length, worst, errors: page.errors });
  await page.close();
}

// A trail draws more than the particles while they move, for its share of them, and nothing at rest.
for (const [trail, share] of [['0', '1'], ['300', '1'], ['Infinity', '1'], ['Infinity', '0.2'], ['Infinity', '0']]) {
  const page = await open(`<h1 data-morph-group="a" style="font-size:80px">One</h1><h1 data-morph-group="a" style="margin:200px 0 0 300px;font-size:80px">Two</h1>`,
    () => {
      window.ribbons = { now: 0, peak: 0 };
      const { drawArrays } = WebGLRenderingContext.prototype;
      WebGLRenderingContext.prototype.drawArrays = function (mode, first, count) {
        if (mode === this.TRIANGLE_STRIP) window.ribbons.peak = Math.max(window.ribbons.peak, window.ribbons.now = count);
        return drawArrays.call(this, mode, first, count);
      };
    },
    `window.morph = window.lib.moteflux({ navigation: 'manual', count: 1000, idle: 0, trail: ${trail}, trailShare: ${share} })`);
  const result = await page.evaluate(async () => {
    const group = await window.morph.group('a');
    await group.goTo(1);
    const peak = window.ribbons.peak;
    await new Promise(resolve => setTimeout(resolve, 1500));
    return { peak, asleep: window.loop.pending.size === 0 };
  });
  // 24 vertices a ribbon.
  const ribbons = result.peak / 24;
  const expected = trail === '0' ? 0 : 1000 * share;
  check(`trail ${trail} with a share of ${share}`, result.asleep && !page.errors.length
    && (expected ? ribbons > expected * .6 && ribbons < expected * 1.25 : ribbons === 0), { ribbons, ...result, errors: page.errors });
  await page.close();
}

await close();
process.exit(failures.length ? 1 : 0);
