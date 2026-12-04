// Picking is exercised without a canvas: the same geometry AthensMap.pick uses
// (Scene index query in iso space, then footprint tests on the roof / base planes).
import { describe, expect, it } from 'vitest';
import { makeFixture } from '../../src/dev/fixture';
import { Scene, T_BUILDING, T_LANDMARK } from '../../src/map/scene';
import { Camera, depth, isoU, isoV } from '../../src/map/projection';
import { pointInRing } from '../../src/map/geom';
import { upper, roadName } from '../../src/map/labels';
import { athensPalette } from '../../src/map/palette';

const scene = new Scene(makeFixture());

function pickBuilding(cam: Camera, sx: number, sy: number): number {
  const r = cam.rot;
  const u = (sx - cam.w / 2) / cam.zoom + isoU(cam.cx, cam.cy, r), v = (sy - cam.h / 2) / cam.zoom + isoV(cam.cx, cam.cy, 0, r);
  const ix = scene.index(r);
  const items = ix.query(u - 0.5, v - 0.5, u + 0.5, v + 0.5, []).sort((a, b) => ix.depth[b] - ix.depth[a]);
  for (const i of items) {
    if (ix.type[i] !== T_BUILDING) continue;
    const b = scene.buildings[ix.ref[i]];
    for (const z of [b.z0 + b.h, b.z0 + b.h * 0.5, b.z0]) { const w = cam.screenToPlane(sx, sy, z); if (pointInRing(w[0], w[1], b.ring)) return b.idx; }
  }
  return -1;
}

describe('scene and picking', () => {
  it('slices blocks into lots and keeps every lot inside the city', () => {
    expect(scene.buildings.length).toBeGreaterThan(10000);
    const [x0, y0, x1, y1] = scene.city.bb;
    for (const b of scene.buildings.slice(0, 3000)) { expect(b.cx).toBeGreaterThan(x0 - 5); expect(b.cx).toBeLessThan(x1 + 5); expect(b.cy).toBeGreaterThan(y0 - 5); expect(b.cy).toBeLessThan(y1 + 5); expect(b.h).toBeGreaterThan(0); }
  });
  it('finds the building whose roof is under the pointer, in every rotation', () => {
    const cam = new Camera(); cam.setViewport(1200, 800); cam.zoom = 4;
    const flat = scene.buildings.filter(b => b.z0 === 0 && b.h > 9 && b.area > 150);
    for (let r = 0; r < 4; r++) {
      cam.rot = r;
      for (const b of [flat[10], flat[500], flat[2500]]) {
        cam.cx = b.cx; cam.cy = b.cy;
        const [sx, sy] = cam.worldToScreen(b.cx, b.cy, b.z0 + b.h);
        const got = pickBuilding(cam, sx, sy);
        // either the building itself or a taller neighbour standing in front of it
        expect(got).toBeGreaterThanOrEqual(0);
        if (got !== b.idx) expect(depth(scene.buildings[got].cx, scene.buildings[got].cy, r)).toBeGreaterThan(depth(b.cx, b.cy, r));
      }
    }
  });
  it('misses over open ground', () => {
    const cam = new Camera(); cam.setViewport(1200, 800); cam.zoom = 4;
    const syn = scene.landmarks.find(l => l.id === 'syntagma_sq')!;
    cam.cx = syn.x; cam.cy = syn.y;
    expect(pickBuilding(cam, 600, 400)).toBe(-1);
  });
  it('indexes landmarks at their terrain height: the Parthenon stands on the rock', () => {
    const p = scene.landmarks.find(l => l.id === 'parthenon')!, s = scene.landmarks.find(l => l.id === 'syntagma_sq')!;
    expect(p.z0).toBeGreaterThan(50); expect(s.z0).toBe(0);
    const ix = scene.index(0);
    const u = isoU(p.x, p.y, 0), v = isoV(p.x, p.y, p.z0, 0);
    const hit = ix.query(u - 1, v - 1, u + 1, v + 1, []).some(i => ix.type[i] === T_LANDMARK && scene.landmarks[ix.ref[i]].id === 'parthenon');
    expect(hit).toBe(true);
  });
  it('hides points behind the Acropolis from the viewer', () => {
    const p = scene.landmarks.find(l => l.id === 'parthenon')!;
    // rotation 0 looks from the south-east: just north-west of the rock is hidden, far away is not
    expect(scene.occludedAt(p.x - 150, p.y - 150, 0, 0)).toBe(true);
    expect(scene.occludedAt(246, 277, 0, 0)).toBe(false); // open lawn in the National Garden
  });
});

describe('labels and clock', () => {
  it('Greek capitals drop their accents', () => {
    expect(upper('Πλάκα', 'el')).toBe('ΠΛΑΚΑ');
    expect(upper('Μοναστηράκι', 'el')).toBe('ΜΟΝΑΣΤΗΡΑΚΙ');
    expect(upper('Plaka', 'en')).toBe('PLAKA');
  });
  it('road names accept "en|el" or a single string', () => {
    expect(roadName('Ermou|Ερμού', 'el')).toBe('Ερμού');
    expect(roadName('Ermou|Ερμού', 'en')).toBe('Ermou');
    expect(roadName('Ermou', 'el')).toBe('Ermou');
  });
  it('picks a palette from the Athens clock', () => {
    expect(athensPalette(new Date('2026-06-21T10:00:00Z'))).toBe('day');     // 13:00 in Athens
    expect(athensPalette(new Date('2026-06-21T23:00:00Z'))).toBe('night');   // 02:00
    expect(athensPalette(new Date('2026-12-04T14:45:00Z'))).toBe('golden');  // 16:45, sunset about 17:05
    expect(athensPalette(new Date('2026-12-04T18:00:00Z'))).toBe('night');
  });
});
