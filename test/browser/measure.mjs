/**
 * Finds the pixels the particle canvas adds to the page: screenshot with and without
 * the canvas, then diff them in the page. Returns the count and bounding box.
 */
export async function particlePixels(page, ignore = '.transport, .bar, #stats, .panel') {
  // UI that changes during a morph would show up in the diff: hide it for both shots.
  await page.evaluate(ignore => { for (const element of document.querySelectorAll(ignore)) element.style.visibility = 'hidden'; }, ignore);
  const withCanvas = await page.screenshot();
  await page.evaluate(() => { for (const canvas of document.querySelectorAll('.morph-canvas, .morph-snapshot')) canvas.style.visibility = 'hidden'; });
  const without = await page.screenshot();
  await page.evaluate(ignore => {
    for (const canvas of document.querySelectorAll('.morph-canvas, .morph-snapshot')) canvas.style.visibility = '';
    for (const element of document.querySelectorAll(ignore)) element.style.visibility = '';
  }, ignore);
  return page.evaluate(async ([a, b]) => {
    const load = async data => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height);
    };
    const [first, second] = await Promise.all([load(a), load(b)]);
    let count = 0, left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let index = 0; index < first.data.length; index += 4) {
      const difference = Math.abs(first.data[index] - second.data[index]) + Math.abs(first.data[index + 1] - second.data[index + 1])
        + Math.abs(first.data[index + 2] - second.data[index + 2]);
      if (difference < 40) continue;
      count++;
      const x = (index / 4) % first.width, y = Math.floor(index / 4 / first.width);
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const scale = first.width / innerWidth;
    return { count, box: count ? [left, top, right, bottom].map(value => Math.round(value / scale)) : null };
  }, [withCanvas.toString('base64'), without.toString('base64')]);
}

export function inside(box, rect, margin = 0) {
  return box && box[0] >= rect.left - margin && box[1] >= rect.top - margin && box[2] <= rect.right + margin && box[3] <= rect.bottom + margin;
}

/**
 * How far particles trail their element while the page scrolls, read from the frames the browser
 * presents (a screencast, not screenshots, which would wait for the page to catch up). `frame` is a
 * black-bordered box on a white page, holding red particles; for each frame, the offset between
 * the top of the red and of the border, minus the offset at rest. Returns every offset in px.
 */
export async function scrollLag(page, frame, { steps = 40, step = 12, rounds = 2 } = {}) {
  const box = await page.locator(frame).boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
    frames.push(data);
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await page.mouse.move(10, 10);
  for (let round = 0; round < rounds; round++) {
    for (const direction of [1, -1]) {
      for (let index = 0; index < steps; index++) {
        await page.mouse.wheel(0, direction * step);
        await page.waitForTimeout(8);
      }
      await page.waitForTimeout(250);
    }
  }
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  const offsets = await page.evaluate(async ({ frames, left, right }) => {
    const result = [];
    for (const data of frames) {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const scale = image.width / innerWidth;
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const { data: pixels, width, height } = context.getImageData(0, 0, image.width, image.height);
      const at = (x, y) => (y * width + Math.round(x * scale)) * 4;
      let border = -1;
      let red = -1;
      for (let y = 0; y < height && border < 0; y++) {
        const i = at(left + 2, y);
        if (pixels[i] < 60 && pixels[i + 1] < 60 && pixels[i + 2] < 60) border = y;
      }
      for (let y = 0; y < height && red < 0; y++) {
        for (let x = left + 10; x < right - 10; x += 2) {
          const i = at(x, y);
          if (pixels[i] > 180 && pixels[i + 1] < 110 && pixels[i + 2] < 110) { red = y; break; }
        }
      }
      if (border >= 0 && red >= 0) result.push(Math.round((red - border) / scale));
    }
    return result;
  }, { frames, left: box.x, right: box.x + box.width });
  const counts = new Map();
  for (const offset of offsets) counts.set(offset, (counts.get(offset) ?? 0) + 1);
  const rest = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  return offsets.map(offset => offset - rest);
}
