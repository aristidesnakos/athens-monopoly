// Renders public/og.jpg (1200x630) from the real app: golden-hour Acropolis plus a title plate.
// Usage: node scripts/deploy/share-image.mjs [baseURL]   (default: starts nothing; point at a running dev/preview server)
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:5173';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`${base}/?palette=golden&still&ui=0&board=0`);
await page.waitForFunction(() => window.athensMap?.settled, null, { timeout: 90000 });
await page.evaluate(() => {
  const m = window.athensMap, p = m.scene.city.landmarks.parthenon.p;
  m.flyTo(p[0], p[1] + 40, 2.4, 0);
});
await page.waitForFunction(() => window.athensMap.settled, null, { timeout: 90000 });
await page.waitForTimeout(800);
await page.evaluate(() => {
  document.getElementById('poster')?.remove();
  document.getElementById('attribution')?.remove();
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:48px;bottom:44px;padding:22px 34px 20px;background:rgba(251,246,234,.93);border-radius:6px;box-shadow:0 6px 24px rgba(40,30,20,.3);z-index:99;text-align:left';
  d.innerHTML = '<div style="font:64px/1 \'GFS Didot\',serif;letter-spacing:.2em;color:#2b2a33">ΠΕΡΙΠΑΤΟΣ</div><div style="font:500 22px/1.2 \'Commissioner Variable\',sans-serif;letter-spacing:.06em;color:#54606b;margin-top:10px">Peripatos · A walk through Athens</div>';
  document.body.append(d);
  const a = document.createElement('div');
  a.textContent = '© OpenStreetMap contributors';
  a.style.cssText = 'position:fixed;right:14px;bottom:10px;font:12px sans-serif;color:#fff;text-shadow:0 1px 2px #000;z-index:99';
  document.body.append(a);
});
await page.evaluate(async () => { await Promise.all([document.fonts.load("64px 'GFS Didot'", 'ΠΕΡΙΠΑΤΟΣ'), document.fonts.load("500px 'Commissioner Variable'", 'Peripatos')]); await document.fonts.ready; });
await page.waitForTimeout(200);
fs.mkdirSync('public', { recursive: true });
await page.screenshot({ path: 'public/og.jpg', type: 'jpeg', quality: 72 });
await browser.close();
