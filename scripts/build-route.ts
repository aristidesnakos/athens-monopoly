// Build step: snap the 44 board spaces to real streets and route every leg of the loop over the
// walkability raster (src/map/routing.ts). Writes public/data/route.json.
// Run: npm run route   (add -- -v for the full per-space and per-leg report)
import fs from 'node:fs';
import { normalizeCity } from '../src/map/loadCity';
import { buildRoute, type RouteSpaceIn } from '../src/map/routing';

const root = process.cwd() + '/';
const city = normalizeCity(JSON.parse(fs.readFileSync(root + 'public/data/city.json', 'utf8')));
const board = JSON.parse(fs.readFileSync(root + 'content/board.json', 'utf8'));
const [lat0, lon0, mLon, mLat] = city.proj;
const spaces: RouteSpaceIn[] = board.spaces.slice().sort((a: any, b: any) => a.order - b.order)
  .map((s: any) => ({ id: s.id, kind: s.kind, en: s.en, el: s.el, landmark: s.landmark, p: [(s.lon - lon0) * mLon, (lat0 - s.lat) * mLat] }));

const t0 = Date.now();
const route = buildRoute(city, spaces);
fs.writeFileSync(root + 'public/data/route.json', JSON.stringify(route));

const verbose = process.argv.includes('-v');
const st = route.stats;
console.log(`route.json: ${route.legs.length} legs, ${(st.length / 1000).toFixed(2)} km (${st.mapped} m on mapped roads and paths, ${st.open} m open street space, ${st.hill} m hillside off-path, ${st.forced} m forced), ${st.cells} cells of ${st.cell} m, ${Date.now() - t0} ms`);
for (const s of route.spaces) if (verbose || s.moved > 50) console.log(`  ${s.moved > 50 ? 'MOVED' : '     '} ${s.id.padEnd(24)} ${String(s.moved).padStart(4)} m  ${s.via}${s.street ? ' ' + s.street : ''}`);
for (const l of route.legs) {
  const a = l.pts[0], b = l.pts[l.pts.length - 1];
  if (verbose || l.straight.length || l.hill > 0) console.log(`  leg ${l.from} -> ${l.to}: ${l.len} m (direct ${Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]))}; mapped ${l.mapped}, open ${l.open}, hill ${l.hill})${l.straight.length ? ' FORCED ' + JSON.stringify(l.straight) : ''}`);
}
