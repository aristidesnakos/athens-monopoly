// Browser check of a running/deployed site. Usage: node scripts/deploy/verify.mjs <baseURL> [--bypass=<token>]
import { chromium } from 'playwright';
const base = process.argv[2]; if (!base) { console.error('usage: verify.mjs <baseURL>'); process.exit(2); }
const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const problems = [], responses = {}, fails = [];
page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', e => problems.push('pageerror: ' + e.message));
page.on('requestfailed', r => fails.push(r.url() + ' ' + r.failure()?.errorText));
page.on('response', r => { responses[new URL(r.url()).pathname] = r; });
const resp = await page.goto(base + '/?palette=day&still');
await page.waitForFunction(() => window.athensMap?.settled, null, { timeout: 120000 });
const out = { status: resp.status(), title: await page.title() };
out.canvasColours = await page.evaluate(() => { const c = document.getElementById('map'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 388) s.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3)); return s.size; });
const hdr = async p => { const r = responses[p]; if (!r) return null; const h = await r.allHeaders(); return { 'content-encoding': h['content-encoding'], 'cache-control': h['cache-control'], 'content-type': h['content-type'] }; };
out.cityJson = await hdr('/data/city.json'); out.index = await hdr('/');
const asset = Object.keys(responses).find(p => p.startsWith('/assets/') && p.endsWith('.js')); out.js = { path: asset, ...(await hdr(asset)) };
const fontReq = Object.keys(responses).filter(p => /\.woff2?$/.test(p)); out.fontFiles = fontReq.length;
out.fonts = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.unicodeRange.slice(0, 20)); });
out.csp = (await (await page.request.get(base + '/')).headers())['content-security-policy'] ? 'present' : 'absent';
const before = await page.evaluate(() => document.documentElement.lang);
await page.locator('button.pill', { hasText: 'Ελληνικά' }).first().click();
out.lang = [before, await page.evaluate(() => document.documentElement.lang)];
out.attribution = await page.locator('#attribution').isVisible();
out.consoleProblems = problems; out.failedRequests = fails;
console.log(JSON.stringify(out, null, 1));
const ok = out.status === 200 && out.canvasColours > 60 && out.lang[1] === 'el' && out.attribution && !problems.length && !fails.length && out.cityJson?.['content-encoding'];
await browser.close(); process.exit(ok ? 0 : 1);
