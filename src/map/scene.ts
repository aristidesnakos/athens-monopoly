// Scene: everything derived once from city.json. No canvas state lives here.
import type { BuildingKind, City, Pt, Ring } from './types';
import { Terrain, STEP } from './terrain';
import { bbox, centroid, orientedBox, pointInRing, signedArea, type OBB } from './geom';
import { hash3 } from './prng';
import { K, depth, isoInverse, isoU, isoV, rotX, rotY } from './projection';
import { M } from './palette';
import { LANDMARK_META, landmarkMeta } from './landmarks/meta';

export const enum Style { Poly, House, Glass, Office, Civic, Church, Ruin, Cyclades, Shed }
export const enum Species { Orange, Pine, Cypress, Olive, Plane }

export interface BItem {
  idx: number; ring: Ring; sg: number; cx: number; cy: number; z0: number; h: number; kind: BuildingKind;
  style: Style; wall: number; roof: number; trim: number; seed: number; obb: OBB; area: number; floors: number; shop: boolean;
}
export interface TItem { x: number; y: number; z0: number; sp: Species; size: number; seed: number; live: boolean }
export interface LItem { id: string; x: number; y: number; z0: number; rot: number; fp?: Ring; r: number; h: number; tier: number; flood: boolean; front?: number }

export const T_BUILDING = 0, T_TREE = 1, T_LANDMARK = 2;
const GRID = 128;

export class RotIndex {
  n: number;
  type: Uint8Array; ref: Int32Array;
  u0: Float32Array; v0: Float32Array; u1: Float32Array; v1: Float32Array; depth: Float32Array;
  flag: Uint8Array; // 0 normal, 1 behind a hill (paint before terraces), 2 hidden
  private cells = new Map<number, number[]>();
  private stamp: Int32Array; private tick = 0;

  constructor(n: number) {
    this.n = n; this.type = new Uint8Array(n); this.ref = new Int32Array(n);
    this.u0 = new Float32Array(n); this.v0 = new Float32Array(n); this.u1 = new Float32Array(n); this.v1 = new Float32Array(n);
    this.depth = new Float32Array(n); this.flag = new Uint8Array(n); this.stamp = new Int32Array(n);
  }
  finish(): void {
    for (let i = 0; i < this.n; i++) {
      const a0 = Math.floor(this.u0[i] / GRID), a1 = Math.floor(this.u1[i] / GRID);
      const b0 = Math.floor(this.v0[i] / GRID), b1 = Math.floor(this.v1[i] / GRID);
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
        const key = (a + 4096) * 8192 + (b + 4096);
        let l = this.cells.get(key); if (!l) this.cells.set(key, l = []); l.push(i);
      }
    }
  }
  /** Items whose iso bbox intersects the rect, unsorted. */
  query(u0: number, v0: number, u1: number, v1: number, out: number[]): number[] {
    out.length = 0; this.tick++;
    const a0 = Math.floor(u0 / GRID), a1 = Math.floor(u1 / GRID), b0 = Math.floor(v0 / GRID), b1 = Math.floor(v1 / GRID);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
      const l = this.cells.get((a + 4096) * 8192 + (b + 4096));
      if (!l) continue;
      for (const i of l) {
        if (this.stamp[i] === this.tick) continue;
        this.stamp[i] = this.tick;
        if (this.u1[i] < u0 || this.u0[i] > u1 || this.v1[i] < v0 || this.v0[i] > v1) continue;
        out.push(i);
      }
    }
    return out;
  }
}

const OLD_TOWN = new Set(['plaka', 'monastiraki', 'psyrri', 'psiri', 'thiseio', 'thissio', 'anafiotika', 'makrygianni']);

export interface DistrictInfo { id: string; en: string; el: string; rings: Ring[][]; bb: [number, number, number, number]; label: Pt; hue: number }

export class Scene {
  terrain: Terrain;
  buildings: BItem[] = [];
  trees: TItem[] = [];
  landmarks: LItem[] = [];
  districts: DistrictInfo[] = [];
  maxZ: number;
  private idx: (RotIndex | undefined)[] = [];

  constructor(public city: City) {
    this.terrain = new Terrain(city);
    const t = this.terrain;
    this.maxZ = t.maxH + 60;

    let di = 0;
    for (const id in city.districts ?? {}) {
      const d = city.districts[id];
      let bb: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const poly of d.poly) { const q = bbox(poly[0]); bb = [Math.min(bb[0], q[0]), Math.min(bb[1], q[1]), Math.max(bb[2], q[2]), Math.max(bb[3], q[3])]; }
      this.districts.push({ id, en: d.en, el: d.el, rings: d.poly, bb, label: d.label, hue: di++ });
    }

    // landmarks
    for (const id in city.landmarks ?? {}) {
      const d = city.landmarks[id];
      const m = landmarkMeta(id);
      let rot = d.rot ?? 0;
      const [x, y] = d.p;
      if (m.front !== undefined) { const dd = (((rot + 90 - m.front) % 360) + 540) % 360 - 180; if (Math.abs(dd) > 90) rot += 180; }
      if (m.orient === 'downhill') {
        const th = ((rot + 90) * Math.PI) / 180, bx = Math.sin(th), by = -Math.cos(th);
        if (t.height(x + bx * 40, y + by * 40) > t.height(x - bx * 40, y - by * 40)) rot += 180;
      } else if (m.orient === 'gradient') {
        let best = Infinity, bearing = rot + 90;
        for (let a = 0; a < 360; a += 15) { const th = (a * Math.PI) / 180; const hh = t.height(x + Math.sin(th) * 30, y - Math.cos(th) * 30) - t.height(x - Math.sin(th) * 30, y + Math.cos(th) * 30); if (hh < best) { best = hh; bearing = a; } }
        if (best < -1) rot = bearing - 90;
      } else if (m.orient === 'open-origin') {
        const th = (rot * Math.PI) / 180, ax = Math.sin(th), ay = -Math.cos(th);
        if (Math.hypot(x - ax * 90, y - ay * 90) > Math.hypot(x + ax * 90, y + ay * 90)) rot += 180;
      }
      this.landmarks.push({ id, x: d.p[0], y: d.p[1], z0: t.ground(d.p[0], d.p[1]), rot, fp: d.fp, r: m.r, h: m.h, tier: m.tier, flood: m.flood, front: m.front });
    }
    const clear = this.landmarks.filter(l => landmarkMeta(l.id).clear > 0);

    // green lookup for tree species
    const g = city.green ?? { park: [], cem: [], arch: [] };
    const zones: { ring: Ring; bb: number[]; kind: number }[] = [];
    (g.park ?? []).forEach(p => zones.push({ ring: p[0], bb: bbox(p[0]), kind: 0 }));
    (g.cem ?? []).forEach(p => zones.push({ ring: p[0], bb: bbox(p[0]), kind: 1 }));
    (g.arch ?? []).forEach(p => zones.push({ ring: p[0], bb: bbox(p[0]), kind: 2 }));
    const zoneAt = (x: number, y: number): number => {
      for (const z of zones) if (x >= z.bb[0] && x <= z.bb[2] && y >= z.bb[1] && y <= z.bb[3] && pointInRing(x, y, z.ring)) return z.kind;
      return -1;
    };
    const districtAt = (x: number, y: number): string => {
      for (const d of this.districts) {
        if (x < d.bb[0] || x > d.bb[2] || y < d.bb[1] || y > d.bb[3]) continue;
        for (const poly of d.rings) if (pointInRing(x, y, poly[0])) return d.id;
      }
      return '';
    };

    // buildings
    const src = city.buildings ?? [];
    for (let i = 0; i < src.length; i++) {
      const b = src[i];
      if (!b.p || b.p.length < 3) continue;
      const c = centroid(b.p);
      let skip = false;
      for (const l of clear) {
        const m = landmarkMeta(l.id);
        if (l.fp && l.fp.length > 2 ? (pointInRing(c[0], c[1], l.fp) || Math.hypot(c[0] - l.x, c[1] - l.y) < m.clear * 0.5) : Math.hypot(c[0] - l.x, c[1] - l.y) < m.clear) { skip = true; break; }
      }
      if (skip) continue;
      const area = Math.abs(signedArea(b.p));
      if (area < 6) continue;
      const seed = hash3(Math.round(c[0]), Math.round(c[1]), 7);
      const z0 = t.ground(c[0], c[1]);
      const h = Math.max(1, b.h || 9);
      const obb = orientedBox(b.p);
      const dist = districtAt(c[0], c[1]);
      const old = OLD_TOWN.has(dist);
      const u = (seed & 1023) / 1023;
      let style: Style;
      const k = b.k;
      if (k === 'church') style = Style.Church;
      else if (k === 'ancient') style = Style.Ruin;
      else if (k === 'civic' || k === 'museum') style = Style.Civic;
      else if (k === 'com') style = h > 27 ? Style.Glass : Style.Office;
      else if (z0 > 0 && h < 8 && area < 120 && dist !== '' && (old || dist === 'acropolis')) style = Style.Cyclades;
      else if (h <= 10.5 && area < 420 && u < (old ? 0.92 : 0.3)) style = Style.House;
      else if (k === 'other' && h < 7) style = Style.Shed;
      else style = Style.Poly;
      let wall: number, roof: number;
      const pick = (a: number[], sh: number) => a[(seed >>> sh) % a.length];
      switch (style) {
        case Style.House: wall = pick(M.neo, 3); roof = pick(M.tile, 9); break;
        case Style.Cyclades: wall = M.white; roof = (seed >>> 5) % 3 === 0 ? pick(M.tile, 9) : 0xf1ece0; break;
        case Style.Glass: wall = (seed >>> 4) % 2 ? M.glass : M.glassDark; roof = 0xb9c2c4; break;
        case Style.Office: wall = pick(M.poly, 3); roof = pick(M.flatRoof, 9); break;
        case Style.Civic: wall = (seed >>> 4) % 3 === 0 ? M.neo[5] : M.stone; roof = (seed >>> 7) % 2 ? pick(M.tile, 9) : 0xd9cfba; break;
        case Style.Church: wall = M.brick; roof = pick(M.tile, 9); break;
        case Style.Ruin: wall = M.marbleWarm; roof = M.marble; break;
        case Style.Shed: wall = 0xd8d2c8; roof = 0xb9b4ac; break;
        default: wall = pick(M.poly, 3); roof = pick(M.flatRoof, 9);
      }
      this.buildings.push({
        idx: i, ring: b.p, sg: signedArea(b.p) >= 0 ? 1 : -1, cx: c[0], cy: c[1], z0, h, kind: k, style, wall, roof,
        trim: (seed >>> 14) & 255, seed, obb, area, floors: Math.max(1, Math.round(h / 3.2)), shop: k === 'com' || ((seed >>> 22) & 3) === 0,
      });
    }

    // trees
    for (const p of city.trees ?? []) {
      const [x, y] = p;
      const seed = hash3(x, y, 11);
      const z0 = t.ground(x, y);
      const zone = zoneAt(x, y);
      const u = (seed & 255) / 255;
      let sp: Species;
      if (zone === 1) sp = u < 0.7 ? Species.Cypress : Species.Pine;
      else if (zone === 2) sp = u < 0.5 ? Species.Olive : u < 0.75 ? Species.Cypress : Species.Pine;
      else if (z0 > 0) sp = u < 0.55 ? Species.Pine : u < 0.8 ? Species.Cypress : Species.Olive;
      else if (zone === 0) sp = u < 0.3 ? Species.Pine : u < 0.55 ? Species.Plane : u < 0.7 ? Species.Cypress : u < 0.85 ? Species.Olive : Species.Orange;
      else sp = u < 0.72 ? Species.Orange : u < 0.9 ? Species.Plane : Species.Olive;
      const v = ((seed >>> 8) & 255) / 255;
      const size = sp === Species.Orange ? 1.7 + v * 0.7 : sp === Species.Cypress ? 1.3 + v * 0.5 : sp === Species.Olive ? 2.4 + v * 1.2 : 3.2 + v * 1.8;
      let near = false;
      for (const l of clear) if (Math.hypot(x - l.x, y - l.y) < landmarkMeta(l.id).clear * 0.8) { near = true; break; }
      if (!near) this.trees.push({ x, y, z0, sp, size, seed, live: false });
    }
    this.markLiveTrees();
  }

  /** Trees with no building close by can be drawn live (and sway) without depth errors. */
  private markLiveTrees(): void {
    const G = 24, grid = new Set<number>();
    for (const b of this.buildings) {
      const r = Math.max(b.obb.hl, 6) + b.h * 0.8;
      for (let i = Math.floor((b.cx - r) / G); i <= Math.floor((b.cx + r) / G); i++) for (let j = Math.floor((b.cy - r) / G); j <= Math.floor((b.cy + r) / G); j++) grid.add((i + 2048) * 4096 + j + 2048);
    }
    for (const l of this.landmarks) {
      const r = l.r * 1.1;
      for (let i = Math.floor((l.x - r) / G); i <= Math.floor((l.x + r) / G); i++) for (let j = Math.floor((l.y - r) / G); j <= Math.floor((l.y + r) / G); j++) grid.add((i + 2048) * 4096 + j + 2048);
    }
    for (const t of this.trees) t.live = t.z0 === 0 && !grid.has((Math.floor(t.x / G) + 2048) * 4096 + Math.floor(t.y / G) + 2048);
  }

  /** True if a point is hidden behind a building or a hill from the current rotation. */
  occludedAt(x: number, y: number, z: number, r: number): boolean {
    const ix = this.index(r);
    const u = isoU(x, y, r), v = isoV(x, y, z, r), d = depth(x, y, r);
    const items = ix.query(u - 0.1, v - 0.1, u + 0.1, v + 0.1, this.tmp);
    for (const i of items) {
      if (ix.type[i] !== T_BUILDING || ix.depth[i] <= d + 1) continue;
      const b = this.buildings[ix.ref[i]];
      for (const zz of [b.z0 + b.h, b.z0 + b.h * 0.5, b.z0]) { const w = isoInverse(u, v, zz, r); if (pointInRing(w[0], w[1], b.ring)) return true; }
    }
    const t = this.terrain;
    if (t.maxH > 0) {
      const vx = rotX(1, 1, (4 - r) % 4) / Math.SQRT2, vy = rotY(1, 1, (4 - r) % 4) / Math.SQRT2;
      for (let dd = 8; dd < 200; dd += 8) if (t.height(x + vx * dd, y + vy * dd) - z > 0.57 * dd + 3) return true;
    }
    return false;
  }
  private tmp: number[] = [];

  /** Per-rotation spatial index in iso space (lazy). */
  index(r: number): RotIndex {
    let ix = this.idx[r];
    if (ix) return ix;
    const nb = this.buildings.length, nt = this.trees.length, nl = this.landmarks.length;
    ix = new RotIndex(nb + nt + nl);
    const t = this.terrain;
    // direction towards the viewer on the ground, in world coords
    const vx = rotX(1, 1, (4 - r) % 4) / Math.SQRT2, vy = rotY(1, 1, (4 - r) % 4) / Math.SQRT2;
    const reach = t.maxH / 0.57 + 20;
    const nearHill = (x: number, y: number) => t.regions.some(g => x > g.bb[0] - reach && x < g.bb[2] + reach && y > g.bb[1] - reach && y < g.bb[3] + reach);
    const occluded = (x: number, y: number, z0: number): boolean => {
      if (t.maxH <= 0 || !nearHill(x, y)) return false;
      for (let d = 8; d < reach; d += 8) {
        if (t.height(x + vx * d, y + vy * d) - z0 > 0.57 * d + 3) return true;
      }
      return false;
    };
    let n = 0;
    for (let i = 0; i < nb; i++, n++) {
      const b = this.buildings[i];
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of b.ring) {
        const u = isoU(p[0], p[1], r), v = isoV(p[0], p[1], b.z0, r);
        if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      }
      const extra = b.style === Style.Church ? b.h * 1.2 + 8 : b.style === Style.House ? 4 : 3;
      ix.type[n] = T_BUILDING; ix.ref[n] = i;
      ix.u0[n] = u0 - 1; ix.u1[n] = u1 + 1; ix.v0[n] = v0 - (b.h + extra) * K; ix.v1[n] = v1 + (b.z0 > 0 ? STEP * K : 0) + 1;
      ix.depth[n] = depth(b.cx, b.cy, r);
      ix.flag[n] = occluded(b.cx, b.cy, b.z0) ? (b.z0 > 0 ? 2 : 1) : 0;
    }
    for (let i = 0; i < nt; i++, n++) {
      const tr = this.trees[i];
      const u = isoU(tr.x, tr.y, r), v = isoV(tr.x, tr.y, tr.z0, r);
      const hh = tr.sp === Species.Cypress ? 13 : 10;
      ix.type[n] = T_TREE; ix.ref[n] = i;
      ix.u0[n] = u - tr.size * 1.2; ix.u1[n] = u + tr.size * 1.2; ix.v0[n] = v - hh * K; ix.v1[n] = v + 2;
      ix.depth[n] = depth(tr.x, tr.y, r);
      ix.flag[n] = occluded(tr.x, tr.y, tr.z0) ? (tr.z0 > 0 ? 2 : 1) : 0;
    }
    for (let i = 0; i < nl; i++, n++) {
      const l = this.landmarks[i];
      const u = isoU(l.x, l.y, r), v = isoV(l.x, l.y, l.z0, r);
      const s = l.tier === 1 ? 3.4 : 2.4; // maximum icon scale at city zoom
      ix.type[n] = T_LANDMARK; ix.ref[n] = i;
      ix.u0[n] = u - l.r * s; ix.u1[n] = u + l.r * s; ix.v0[n] = v - (l.h * K + l.r * 0.5) * s; ix.v1[n] = v + l.r * 0.6 * s;
      ix.depth[n] = depth(l.x, l.y, r) + 2;
      ix.flag[n] = 0;
    }
    ix.finish();
    return this.idx[r] = ix;
  }
}

export { LANDMARK_META };
