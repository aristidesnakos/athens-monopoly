import { describe, expect, it } from 'vitest';
import { hash3, hashf, hashStr, mulberry32, noise2 } from '../../src/map/prng';

describe('prng', () => {
  it('mulberry32 is deterministic per seed and in [0, 1)', () => {
    const a = mulberry32(1830), b = mulberry32(1830), c = mulberry32(1831);
    const sa = Array.from({ length: 50 }, a), sb = Array.from({ length: 50 }, b), sc = Array.from({ length: 50 }, c);
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
    for (const v of sa) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
    expect(mulberry32(1)()).toBeCloseTo(0.6270739405881613, 12); // pinned: art must not shift between builds
  });
  it('is roughly uniform', () => {
    const r = mulberry32(7); let sum = 0; const n = 20000; const buckets = new Array(10).fill(0);
    for (let i = 0; i < n; i++) { const v = r(); sum += v; buckets[Math.floor(v * 10)]++; }
    expect(sum / n).toBeGreaterThan(0.48); expect(sum / n).toBeLessThan(0.52);
    for (const b of buckets) expect(Math.abs(b - n / 10)).toBeLessThan(n * 0.015);
  });
  it('hashes are stable, unsigned and spread', () => {
    expect(hash3(1, 2, 3)).toBe(hash3(1, 2, 3));
    expect(hash3(1, 2, 3)).not.toBe(hash3(3, 2, 1));
    expect(hash3(-5, -9)).toBeGreaterThanOrEqual(0);
    expect(hashStr('parthenon')).not.toBe(hashStr('erechtheion'));
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(Math.floor(hashf(i, 7) * 100));
    expect(seen.size).toBeGreaterThan(95);
  });
  it('value noise is continuous and bounded', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.137, y = i * 0.071, v = noise2(x, y, 3);
      expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(noise2(x + 0.001, y, 3) - v)).toBeLessThan(0.01);
    }
  });
});
