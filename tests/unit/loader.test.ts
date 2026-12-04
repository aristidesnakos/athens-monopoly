import { describe, expect, it } from 'vitest';
import { normalizeCity, type RawCity } from '../../src/map/loadCity';
import { makeFixture } from '../../src/dev/fixture';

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
});
