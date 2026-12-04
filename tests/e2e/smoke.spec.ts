import { expect, test, type Page } from '@playwright/test';

declare global { interface Window { athensMap: any } }

async function ready(page: Page, query = 'palette=day&still'): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  // `explore` skips the welcome dialog: these tests are about the map itself
  await page.goto('/?explore&' + query);
  await page.waitForFunction(() => window.athensMap?.settled, null, { timeout: 90_000 });
  expect(errors).toEqual([]);
}

/** Count distinct colours in a sparse sample of the canvas. */
async function colours(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.getElementById('map') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3));
    return seen.size;
  });
}

test('loads, draws a non-blank city and keeps the attribution visible', async ({ page }) => {
  await ready(page);
  expect(await colours(page)).toBeGreaterThan(60);
  // the building encoding must decode: a city with no buildings must never pass silently
  const counts = await page.evaluate(() => ({ b: window.athensMap.scene.buildings.length, raw: window.athensMap.scene.city.buildings.length, build: window.athensMap.stats.sceneMs }));
  console.log('buildings', counts.b, 'of', counts.raw, 'scene build ms', Math.round(counts.build));
  expect(counts.raw).toBeGreaterThan(1000);
  expect(counts.b).toBeGreaterThan(counts.raw * 0.9);
  await expect(page.locator('#attribution')).toBeVisible();
  await expect(page.locator('#attribution')).toContainText('OpenStreetMap contributors');
});

test('pans, zooms and rotates with sane frame times', async ({ page }) => {
  await ready(page, 'palette=day');
  const start = await page.evaluate(() => ({ ...window.athensMap.camera }));
  // drag
  await page.mouse.move(640, 400); await page.mouse.down();
  await page.mouse.move(520, 330, { steps: 8 }); await page.mouse.up();
  const panned = await page.evaluate(() => ({ cx: window.athensMap.camera.cx, cy: window.athensMap.camera.cy }));
  expect(Math.hypot(panned.cx - start.cx, panned.cy - start.cy)).toBeGreaterThan(50);
  // wheel zoom about the cursor, down to street level
  await page.mouse.move(640, 400);
  for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, -260); await page.waitForTimeout(40); }
  await page.waitForFunction(() => window.athensMap.settled, null, { timeout: 90_000 });
  const zoomed = await page.evaluate(() => window.athensMap.camera.zoom);
  expect(zoomed).toBeGreaterThan(start.zoom * 4);
  expect(await colours(page)).toBeGreaterThan(60);
  // rotate by keyboard
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.athensMap.settled, null, { timeout: 90_000 });
  expect(await page.evaluate(() => window.athensMap.camera.rot)).toBe((start.rot + 1) % 4);
  // steady-state frame time once tiles are cached: let it run, then read the rolling stats
  await page.waitForTimeout(2500);
  const stats = await page.evaluate(() => window.athensMap.stats);
  console.log('steady frame ms avg', stats.avg.toFixed(2), 'max', stats.max.toFixed(2), 'tiles', stats.tiles);
  expect(stats.avg).toBeLessThan(16);
});

test('picks landmarks and converts between world and screen', async ({ page }) => {
  await ready(page);
  const res = await page.evaluate(() => {
    const m = window.athensMap;
    const L = m.scene.landmarks.find((l: any) => l.id === 'parthenon');
    m.flyTo(L.x, L.y, 4, 0);
    const s = m.worldToScreen(L.x, L.y);
    const w = m.screenToWorld(s[0], s[1]);
    return { pick: m.pick(s[0], s[1] - 20), err: Math.hypot(w[0] - L.x, w[1] - L.y) };
  });
  expect(res.pick?.type).toBe('landmark');
  expect(res.pick?.id).toBe('parthenon');
  expect(res.err).toBeLessThan(12);
});

// brightness is averaged over a patch: a single centre pixel can now fall on the board route
test('switches palette and language, and shows the sample board overlay', async ({ page }) => {
  await ready(page, 'palette=day&still&board=1');
  const day = await page.evaluate(() => { const c = document.getElementById('map') as HTMLCanvasElement; const d = c.getContext('2d')!.getImageData(c.width / 2 - 30, c.height / 2 - 30, 60, 60).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return t / (d.length / 4); });
  await page.getByRole('button', { name: 'Night' }).click();
  await page.waitForFunction(() => window.athensMap.palette === 'night' && window.athensMap.settled, null, { timeout: 90_000 });
  await page.waitForTimeout(200);
  const night = await page.evaluate(() => { const c = document.getElementById('map') as HTMLCanvasElement; const d = c.getContext('2d')!.getImageData(c.width / 2 - 30, c.height / 2 - 30, 60, 60).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return t / (d.length / 4); });
  expect(night).toBeLessThan(day);
  await page.getByRole('button', { name: 'Ελληνικά' }).click();
  await expect(page.locator('.title')).toHaveText('ΠΕΡΙΠΑΤΟΣ');
  const hit = await page.evaluate(() => {
    const m = window.athensMap;
    m.flyTo(0, 0, 0.5, 0);
    // scan the view for any board pin: the overlay's hit test must win over the city beneath it
    return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
      for (let y = 20; y < m.camera.h; y += 6) for (let x = 20; x < m.camera.w; x += 6) { const p = m.pick(x, y); if (p && p.type === 'space') return r(p); }
      r(null);
    })));
  });
  expect(hit).toMatchObject({ type: 'space' });
});
