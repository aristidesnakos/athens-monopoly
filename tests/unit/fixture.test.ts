import { describe, expect, it } from 'vitest';
import { makeFixture } from '../../src/dev/fixture';
import { Terrain } from '../../src/map/terrain';

describe('fixture', () => {
  const city = makeFixture();
  it('follows the contract shape and is deterministic', () => {
    expect(city.proj[0]).toBeCloseTo(37.9755);
    expect(city.buildings.length).toBeGreaterThan(5000);
    expect(Object.keys(city.landmarks)).toContain('socrates_prison');
    expect(city.hills.length).toBeGreaterThan(4);
    for (const b of city.buildings.slice(0, 200)) { expect(b.p.length).toBeGreaterThanOrEqual(3); expect(b.h).toBeGreaterThan(0); }
    const again = makeFixture();
    expect(again.buildings.length).toBe(city.buildings.length);
    expect(again.buildings[1234]).toEqual(city.buildings[1234]);
  });
  it('builds terrain with the Acropolis as a plateau and Lycabettus tallest', () => {
    const t0 = performance.now();
    const t = new Terrain(city);
    console.log('terrain ms', Math.round(performance.now() - t0), 'bld', city.buildings.length, 'roads', city.roads.length, 'trees', city.trees.length,
      'terraces', t.regions.map(r => r.terraces.length).join(','), 'json MB', (JSON.stringify(city).length / 1e6).toFixed(2));
    const a = city.landmarks.parthenon.p, l = city.landmarks.lycabettus_chapel.p;
    expect(t.ground(a[0], a[1])).toBeGreaterThan(60);
    expect(t.ground(l[0], l[1])).toBeGreaterThan(t.ground(a[0], a[1]));
    expect(t.ground(0, 0)).toBe(0);
  });
});
