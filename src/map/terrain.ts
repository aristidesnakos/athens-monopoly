// Terrain: a height field built from the hill contours in city.json, quantised into terraces.
// Heights here are metres above the surrounding street level (hill.base), times EXAG.
import type { City, Hill, Ring } from './types';
import { bbox, chaikin, distToRing, pointInRing } from './geom';
import { noise2 } from './prng';

export const EXAG = 1.3;   // vertical exaggeration of hills
export const STEP = 6;     // lowest terrace and the nominal riser (exaggerated metres)
/** Terrace levels: irregular, so slopes read as rock bands rather than ploughed stripes. */
export const LEVELS: number[] = (() => {
  const inc = [11, 8, 15, 10, 18, 12, 9, 16], out = [STEP];
  for (let i = 0; out[out.length - 1] < 400; i++) out.push(out[out.length - 1] + inc[i % inc.length]);
  return out;
})();
/** The terrace level at or below a smooth height (0 below the first level). */
export function levelOf(h: number): number {
  if (h < STEP) return 0;
  let z = STEP;
  for (const l of LEVELS) { if (l > h) break; z = l; }
  return z;
}
const CELL = 4;            // grid resolution in metres

export interface Terrace {
  z: number;                // top height of this terrace
  dz: number;               // riser height: down to the level below
  rings: Ring[];            // level set {h >= z}, even-odd
  bb: [number, number, number, number];
}

export interface Region { bb: [number, number, number, number]; terraces: Terrace[]; hills: string[] }

const PLATEAU: Record<string, boolean> = { acropolis: true };
/** Extra vertical emphasis and a conical summit for the hills that are landmarks by silhouette. */
const PEAKED: Record<string, number> = { lycabettus: 1.3, strefi: 1.1, philopappos: 1.05 };

export class Terrain {
  x0: number; y0: number; nx: number; ny: number;
  f: Float32Array;          // smooth height at grid nodes
  wall: Uint8Array;         // 1 where the surface is built masonry (Acropolis walls and plateau)
  maxH = 0;
  regions: Region[] = [];

  constructor(city: City) {
    const [minX, minY, maxX, maxY] = city.bb;
    this.x0 = minX - CELL * 2; this.y0 = minY - CELL * 2;
    this.nx = Math.ceil((maxX - minX) / CELL) + 5;
    this.ny = Math.ceil((maxY - minY) / CELL) + 5;
    this.f = new Float32Array(this.nx * this.ny);
    this.wall = new Uint8Array(this.nx * this.ny);
    const boxes: [number, number, number, number][] = [];
    for (const hill of city.hills ?? []) {
      const b = this.rasterHill(hill);
      if (b) boxes.push(b);
    }
    // merge overlapping boxes into regions, then extract terraces per region
    const merged: [number, number, number, number][] = [];
    for (const b of boxes) {
      let cur = b;
      for (let again = true; again;) {
        again = false;
        for (let i = 0; i < merged.length; i++) {
          const m = merged[i];
          if (cur[0] <= m[2] && cur[2] >= m[0] && cur[1] <= m[3] && cur[3] >= m[1]) {
            cur = [Math.min(cur[0], m[0]), Math.min(cur[1], m[1]), Math.max(cur[2], m[2]), Math.max(cur[3], m[3])];
            merged.splice(i, 1); again = true; break;
          }
        }
      }
      merged.push(cur);
    }
    for (const m of merged) {
      const reg = this.extract(m);
      reg.hills = (city.hills ?? []).filter(h => h.peak[0] >= reg.bb[0] && h.peak[0] <= reg.bb[2] && h.peak[1] >= reg.bb[1] && h.peak[1] <= reg.bb[3]).map(h => h.id);
      this.regions.push(reg);
    }
  }

  private rasterHill(hill: Hill): [number, number, number, number] | null {
    const cs = (hill.contours ?? []).filter(c => c.ring && c.ring.length >= 3).slice().sort((a, b) => a.z - b.z);
    if (!cs.length) return null;
    const base = hill.base;
    const peakH = Math.max(hill.h, cs[cs.length - 1].z) - base;
    const z0 = cs[0].z - base;
    const fall = Math.max(30, z0 * 3);
    const ob = bbox(cs[0].ring);
    const i0 = Math.max(1, Math.floor((ob[0] - fall - this.x0) / CELL)), i1 = Math.min(this.nx - 2, Math.ceil((ob[2] + fall - this.x0) / CELL));
    const j0 = Math.max(1, Math.floor((ob[1] - fall - this.y0) / CELL)), j1 = Math.min(this.ny - 2, Math.ceil((ob[3] + fall - this.y0) / CELL));
    const plateau = !!PLATEAU[hill.id];
    const seed = hill.id.length * 131 + hill.h;
    const n = cs.length;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = this.x0 + i * CELL, y = this.y0 + j * CELL;
        let k = 0;
        while (k < n && pointInRing(x, y, cs[k].ring)) k++;
        let h: number;
        let isWall = 0;
        if (k === 0) {
          const d = distToRing(x, y, cs[0].ring);
          if (d >= fall) continue;
          const t = 1 - d / fall;
          h = z0 * t * t * (3 - 2 * t);
        } else if (k < n) {
          const da = distToRing(x, y, cs[k - 1].ring), db = distToRing(x, y, cs[k].ring);
          const t = da / Math.max(1e-6, da + db);
          // under a plateau the rock stops short, leaving a wall
          const hi = plateau && k === n - 1 ? Math.max(cs[k - 1].z, cs[k].z - 9) : cs[k].z;
          h = (cs[k - 1].z - base) + (hi - cs[k - 1].z) * t;
        } else if (plateau) {
          h = peakH; isWall = 1;
        } else {
          const da = distToRing(x, y, cs[n - 1].ring), db = Math.hypot(x - hill.peak[0], y - hill.peak[1]);
          const t = da / Math.max(1e-6, da + db);
          h = (cs[n - 1].z - base) + (peakH - (cs[n - 1].z - base)) * (PEAKED[hill.id] ? t : t * (2 - t));
        }
        if (!isWall) h *= 0.92 + 0.16 * noise2(x / 55, y / 55, seed);
        const pk = PEAKED[hill.id];
        if (pk) h = peakH * pk * Math.pow(Math.min(1, h / peakH), 1.22);
        h *= EXAG;
        const idx = j * this.nx + i;
        if (h > this.f[idx]) { this.f[idx] = h; this.wall[idx] = isWall; }
        if (h > this.maxH) this.maxH = h;
      }
    }
    return [i0, j0, i1, j1];
  }

  /** Smooth ground height (bilinear). */
  height(x: number, y: number): number {
    const gx = (x - this.x0) / CELL, gy = (y - this.y0) / CELL;
    const i = Math.floor(gx), j = Math.floor(gy);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1) return 0;
    const n = j * this.nx + i, f = this.f;
    const a = f[n], b = f[n + 1], c = f[n + this.nx], d = f[n + this.nx + 1];
    if (a === 0 && b === 0 && c === 0 && d === 0) return 0;
    const u = gx - i, v = gy - j;
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  /** Terrace height: what buildings, roads and landmarks stand on. */
  ground(x: number, y: number): number {
    return levelOf(this.height(x, y));
  }

  isWall(x: number, y: number): boolean {
    const i = Math.round((x - this.x0) / CELL), j = Math.round((y - this.y0) / CELL);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return false;
    return this.wall[j * this.nx + i] === 1;
  }

  /** Marching squares over a grid box for each terrace level. */
  private extract(box: [number, number, number, number]): Region {
    const [i0, j0, i1, j1] = box;
    const nx = this.nx, f = this.f;
    let top = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = f[j * nx + i]; if (v > top) top = v; }
    const terraces: Terrace[] = [];
    let below = 0;
    for (const L of LEVELS) {
      if (L > top) break;
      const dz = L - below; below = L;
      const next = new Map<number, number[]>();
      const pos = new Map<number, [number, number]>();
      const link = (a: number, b: number) => {
        let l = next.get(a); if (!l) next.set(a, l = []); l.push(b);
        l = next.get(b); if (!l) next.set(b, l = []); l.push(a);
      };
      const edge = (n: number, horiz: boolean): number => {
        const key = n * 2 + (horiz ? 0 : 1);
        if (!pos.has(key)) {
          const i = n % nx, j = (n - i) / nx;
          const a = f[n], b = horiz ? f[n + 1] : f[n + nx];
          let t = (L - a) / (b - a);
          t = t < 0.02 ? 0.02 : t > 0.98 ? 0.98 : t;
          pos.set(key, horiz ? [this.x0 + (i + t) * CELL, this.y0 + j * CELL] : [this.x0 + i * CELL, this.y0 + (j + t) * CELL]);
        }
        return key;
      };
      for (let j = j0 - 1; j <= j1; j++) {
        for (let i = i0 - 1; i <= i1; i++) {
          const n = j * nx + i;
          const a = f[n] >= L ? 1 : 0, b = f[n + 1] >= L ? 2 : 0, c = f[n + nx + 1] >= L ? 4 : 0, d = f[n + nx] >= L ? 8 : 0;
          const code = a | b | c | d;
          if (code === 0 || code === 15) continue;
          const T = () => edge(n, true), R = () => edge(n + 1, false), B = () => edge(n + nx, true), Lf = () => edge(n, false);
          switch (code) {
            case 1: case 14: link(Lf(), T()); break;
            case 2: case 13: link(T(), R()); break;
            case 4: case 11: link(R(), B()); break;
            case 8: case 7: link(B(), Lf()); break;
            case 3: case 12: link(Lf(), R()); break;
            case 6: case 9: link(T(), B()); break;
            case 5: case 10: {
              const mid = (f[n] + f[n + 1] + f[n + nx] + f[n + nx + 1]) / 4 >= L;
              if ((code === 5) === mid) { link(Lf(), B()); link(T(), R()); } else { link(Lf(), T()); link(R(), B()); }
              break;
            }
          }
        }
      }
      const rings: Ring[] = [];
      const seen = new Set<number>();
      for (const start of next.keys()) {
        if (seen.has(start)) continue;
        const ring: Ring = [];
        let cur = start, prev = -1;
        while (!seen.has(cur)) {
          seen.add(cur);
          ring.push(pos.get(cur)!);
          const l = next.get(cur)!;
          const nxt = l[0] !== prev ? l[0] : l[1];
          prev = cur;
          if (nxt === undefined) break;
          cur = nxt;
        }
        if (ring.length >= 6) rings.push(chaikin(decimate(ring), 1));
      }
      if (!rings.length) continue;
      let bb: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const r of rings) { const q = bbox(r); bb = [Math.min(bb[0], q[0]), Math.min(bb[1], q[1]), Math.max(bb[2], q[2]), Math.max(bb[3], q[3])]; }
      terraces.push({ z: L, dz, rings, bb });
    }
    return {
      bb: [this.x0 + i0 * CELL, this.y0 + j0 * CELL, this.x0 + i1 * CELL, this.y0 + j1 * CELL],
      terraces, hills: [],
    };
  }
}

/** Drop every other vertex of a dense marching-squares ring to tame the staircase. */
function decimate(r: Ring): Ring {
  if (r.length < 16) return r;
  const out: Ring = [];
  for (let i = 0; i < r.length; i += 2) out.push(r[i]);
  return out;
}
