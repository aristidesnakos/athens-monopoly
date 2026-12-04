import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeCity } from '../../src/map/loadCity';
import { buildRoute, streetMatcher, type RouteData, type RouteSpaceIn } from '../../src/map/routing';

const city = normalizeCity(JSON.parse(fs.readFileSync('public/data/city.json', 'utf8')));
const board = JSON.parse(fs.readFileSync('content/board.json', 'utf8'));
const committed = JSON.parse(fs.readFileSync('public/data/route.json', 'utf8')) as RouteData;
const [lat0, lon0, mLon, mLat] = city.proj;
const spaces: RouteSpaceIn[] = board.spaces.slice().sort((a: any, b: any) => a.order - b.order)
  .map((s: any) => ({ id: s.id, kind: s.kind, en: s.en, el: s.el, landmark: s.landmark, p: [(s.lon - lon0) * mLon, (lat0 - s.lat) * mLat] }));

function inRing(x: number, y: number, r: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}

describe('board route', () => {
  it('matches streets by the significant words of a space name, in either language', () => {
    const m = streetMatcher({ en: 'Persefonis Street & Technopolis', el: 'Οδός Περσεφόνης & Τεχνόπολη' });
    expect(m('Persefonis|Περσεφόνης')).toBe(true);
    expect(m('Ermou|Ερμού')).toBe(false);
    expect(streetMatcher({ en: 'Veikou Street', el: 'Οδός Βείκου' })('Veikou|Βεΐκου')).toBe(true);
    expect(streetMatcher({ en: 'Adrianou Street', el: 'Οδός Αδριανού' })('Adrianoupoleos|Αδριανουπόλεως')).toBe(false);
    expect(streetMatcher({ en: 'Kolonaki Square', el: 'Πλατεία Κολωνακίου' })(undefined)).toBe(false);
  });

  it('public/data/route.json is what the router builds from city.json and board.json (run `npm run route`)', () => {
    expect(buildRoute(city, spaces)).toEqual(committed);
  });

  it('is a closed loop through all 44 spaces in board order', () => {
    expect(committed.spaces.map(s => s.id)).toEqual(spaces.map(s => s.id));
    expect(committed.legs.length).toBe(spaces.length);
    committed.legs.forEach((leg, i) => {
      const a = committed.spaces[i], b = committed.spaces[(i + 1) % spaces.length];
      expect(leg.from).toBe(a.id); expect(leg.to).toBe(b.id);
      expect(leg.pts[0]).toEqual(a.p); expect(leg.pts[leg.pts.length - 1]).toEqual(b.p);
      const direct = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]);
      expect(leg.len).toBeGreaterThanOrEqual(Math.floor(direct));
      expect(leg.len, `${leg.from} -> ${leg.to} wanders`).toBeLessThan(direct * 3.2 + 150);
    });
  });

  it('keeps to streets and paths: no space inside a footprint, almost nothing forced', () => {
    for (const s of committed.spaces) expect(city.buildings.some(b => inRing(s.p[0], s.p[1], b.p)), s.id).toBe(false);
    expect(committed.stats.forced).toBeLessThanOrEqual(10);
    expect(committed.stats.mapped / committed.stats.length).toBeGreaterThan(0.8);
    // sample every leg: the line may brush a footprint corner but never runs through a block
    let inside = 0, n = 0;
    for (const leg of committed.legs) for (let i = 1; i < leg.pts.length; i++) {
      const a = leg.pts[i - 1], b = leg.pts[i], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
      for (let q = 0; q <= steps; q++) { const x = a[0] + ((b[0] - a[0]) * q) / steps, y = a[1] + ((b[1] - a[1]) * q) / steps; n++; if (city.buildings.some(bd => inRing(x, y, bd.p))) inside++; }
    }
    expect(inside / n).toBeLessThan(0.03);
  });
});
