import { describe, expect, it } from 'vitest';
import { normalizeCity, type RawCity } from '../../src/map/loadCity';
import { makeFixture } from '../../src/dev/fixture';
import { buildRoadGraph, routeBetween } from '../../src/map/route';

describe('city loader', () => {
  it('decodes compact v2 buildings and passes v1 through', () => {
    const base = makeFixture();
    const raw = { ...base, bk: ['res', 'com', 'civic', 'church', 'ancient', 'museum', 'other'], buildings: [[4, 5, -948, 161, 0, -10, -5, -2, -10, 2, 0, 10, 8, 0, 2, 2], [1, 30, 0, 0, 10, 0, 0, 10, -10, 0]] } as unknown as RawCity;
    const c = normalizeCity(raw);
    expect(c.perFootprint).toBe(true);
    expect(c.buildings[0]).toEqual({ k: 'ancient', h: 5, p: [[-948, 161], [-948, 151], [-953, 149], [-963, 151], [-963, 161], [-955, 161], [-953, 163]] });
    expect(c.buildings[1].p).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
    const v1 = normalizeCity(base);
    expect(v1.perFootprint).toBe(false);
    expect(v1.buildings[7]).toEqual(base.buildings[7]);
  });
  it('routes along streets and falls back to a straight leg', () => {
    const city = makeFixture();
    const g = buildRoadGraph(city);
    const line = city.roads[0][1]; // the fixture's avenues are not noded together, so stay on one
    const a: [number, number] = [line[0][0] + 5, line[0][1] + 5], b: [number, number] = [line[line.length - 1][0] - 4, line[line.length - 1][1] + 3];
    const path = routeBetween(g, a, b);
    expect(path.length).toBeGreaterThan(2);
    expect(path[0]).toEqual(a); expect(path[path.length - 1]).toEqual(b);
    let len = 0; for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    const direct = Math.hypot(b[0] - a[0], b[1] - a[1]);
    expect(len).toBeGreaterThanOrEqual(direct - 1); expect(len).toBeLessThan(direct * 2);
    expect(routeBetween(g, [90000, 90000], [90010, 90000])).toEqual([[90000, 90000], [90010, 90000]]);
  });
});
