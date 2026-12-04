// Scene: everything derived once from city.json. No canvas state lives here.
import type { BuildingKind, City, Pt, Ring } from './types';
import { Terrain, STEP } from './terrain';
import { bbox, centroid, orientedBox, pointInRing, signedArea, type OBB } from './geom';
import { hash3, hashf, mulberry32 } from './prng';
import { K, depth, isoInverse, isoU, isoV, rotX, rotY } from './projection';
import { M } from './palette';
import { LANDMARK_META, landmarkMeta } from './landmarks/meta';

export const enum Style { Poly, House, Glass, Office, Civic, Church, Ruin, Cyclades, Shed }
export const enum Species { Orange, Pine, Cypress, Olive, Plane }

export interface BItem {
  idx: number; src: number; ring: Ring; sg: number; cx: number; cy: number; z0: number; h: number; kind: BuildingKind;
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

  constructor(public city: City & { perFootprint?: boolean }) {
    const perFootprint = !!city.perFootprint;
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
      if (m.front !== undefined) { // snap to whichever of the four axis orientations faces the known front
        let best = 999;
        for (let q = 0; q < 4; q++) { const cand = (d.rot ?? 0) + q * 90; const dd = Math.abs((((cand + 90 - m.front) % 360) + 540) % 360 - 180); if (dd < best) { best = dd; rot = cand; } }
      }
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

    // buildings. The pipeline merges adjoining footprints into block polygons and most carry a
    // default height, so blocks are sliced back into lots and given plausible storeys here.
    const archZones = zones.filter(z => z.kind === 2);
    const parkZones = zones.filter(z => z.kind === 0);
    const inPark = (x: number, y: number) => parkZones.some(z => x >= z.bb[0] && x <= z.bb[2] && y >= z.bb[1] && y <= z.bb[3] && pointInRing(x, y, z.ring));
    const acro = (city.hills ?? []).find(hl => hl.id === 'acropolis')?.peak;
    const peaks = (city.hills ?? []).map(hl => hl.peak);
    const acroTop = acro ? t.height(acro[0], acro[1]) : 0;
    const inArch = (x: number, y: number) => archZones.some(z => x >= z.bb[0] && x <= z.bb[2] && y >= z.bb[1] && y <= z.bb[3] && pointInRing(x, y, z.ring));
    const fpBoxes = clear.map(l => ({ l, m: landmarkMeta(l.id), bb: l.fp && l.fp.length > 2 ? bbox(l.fp) : null }));
    const cleared = (ring: Ring, c: Pt): boolean => {
      for (const { l, m, bb } of fpBoxes) {
        const d = Math.hypot(c[0] - l.x, c[1] - l.y);
        if (d > m.clear + 150) continue;
        if (d < (bb && !m.ancient ? m.clear * 0.45 : m.clear)) return true;
        if (bb && l.fp) {
          if (pointInRing(c[0], c[1], l.fp)) return true;
          let inside = 0;
          for (const p of ring) if (p[0] >= bb[0] && p[0] <= bb[2] && p[1] >= bb[1] && p[1] <= bb[3] && pointInRing(p[0], p[1], l.fp)) inside++;
          if (inside >= Math.max(2, ring.length * 0.4)) return true;
        }
      }
      return false;
    };
    const add = (ring: Ring, h0: number, k: BuildingKind, srcIdx: number, lot: number) => {
      const c = centroid(ring);
      const area = Math.abs(signedArea(ring));
      if (area < 8) return;
      const seed = hash3(Math.round(c[0] * 2), Math.round(c[1] * 2), 7 + lot);
      const z0 = t.ground(c[0], c[1]);
      const obb = orientedBox(ring);
      const dist = districtAt(c[0], c[1]);
      const old = OLD_TOWN.has(dist);
      const u = (seed & 1023) / 1023, v = ((seed >>> 10) & 1023) / 1023;
      let h = Math.max(1, h0 || 9);
      const generic = k === 'res' || k === 'other' || k === 'com';
      const defaulted = !perFootprint && generic && Math.abs(h - 16) < 0.01;
      const onRock = t.isWall(c[0], c[1]) || (acro !== undefined && Math.hypot(c[0] - acro[0], c[1] - acro[1]) < 210 && t.height(c[0], c[1]) > acroTop * 0.6) || (inArch(c[0], c[1]) && generic) || (generic && z0 >= STEP && !old && acro !== undefined && Math.hypot(c[0] - acro[0], c[1] - acro[1]) < 400);
      let style: Style;
      if (onRock) { style = Style.Ruin; h = area < 40 ? 2.2 : area > 160 ? 0.5 : 0.7 + v * 0.9; }
      else if (k === 'church') style = Style.Church;
      else if (k === 'ancient') { style = Style.Ruin; h = area > 160 ? 0.6 : Math.min(h, 2.2); }
      else if (k === 'civic' || k === 'museum') style = Style.Civic;
      else {
        if (defaulted) {
          if (inPark(c[0], c[1]) || (z0 > 0 && peaks.some(pk => Math.hypot(c[0] - pk[0], c[1] - pk[1]) < 130))) h = 3.2 + v * 1.6;
          else if (dist === 'anafiotika') h = 3.2 + Math.floor(v * 2) * 2.6;
          else if (old) h = 6.4 + Math.floor(v * v * 3.4) * 3.2;
          else if (z0 > STEP * 3) h = 6.4 + Math.floor(v * 3) * 3.2;
          else h = 12.8 + Math.floor(v * 4.4) * 3.2;
        } else if (lot > 0) h = Math.max(3.2, h + (Math.floor(v * 3) - 1) * 3.2);
        if (k === 'com') style = h > 27 ? Style.Glass : Style.Office;
        else if (dist === 'anafiotika' && h < 9) style = Style.Cyclades;
        else if (h <= 13 && area < 520 && u < (old ? 0.9 : h <= 10 ? 0.4 : 0.12)) style = Style.House;
        else if (k === 'other' && h < 7) style = Style.Shed;
        else style = Style.Poly;
      }
      let wall: number, roof: number;
      const pick = (arr: number[], sh: number) => arr[(seed >>> sh) % arr.length];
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
        idx: this.buildings.length, src: srcIdx, ring, sg: signedArea(ring) >= 0 ? 1 : -1, cx: c[0], cy: c[1], z0, h, kind: k, style, wall, roof,
        trim: (seed >>> 14) & 255, seed, obb, area, floors: Math.max(1, Math.round(h / 3.2)), shop: k === 'com' || ((seed >>> 22) & 3) === 0,
      });
    };
    const src = city.buildings ?? [];
    for (let i = 0; i < src.length; i++) {
      const b = src[i];
      if (!b.p || b.p.length < 3) continue;
      const c = centroid(b.p);
      if (cleared(b.p, c)) continue;
      const generic = b.k === 'res' || b.k === 'other' || b.k === 'com';
      const o = orientedBox(b.p);
      // v1 fallback only: v2 files carry one entry per real footprint
      if (perFootprint || !generic || (o.hl * 2 < 27 && o.hw * 2 < 27)) { add(b.p, b.h, b.k, i, 0); continue; }
      // slice in the block's own frame
      const loc = b.p.map(p => [(p[0] - o.cx) * o.ax + (p[1] - o.cy) * o.ay, -(p[0] - o.cx) * o.ay + (p[1] - o.cy) * o.ax] as Pt);
      const rows = o.hw * 2 > 30 ? Math.max(2, Math.round((o.hw * 2) / 17)) : 1;
      let lot = 0;
      for (let rw = 0; rw < rows; rw++) {
        const b0 = -o.hw + (2 * o.hw * rw) / rows, b1 = -o.hw + (2 * o.hw * (rw + 1)) / rows;
        let a0 = -o.hl;
        while (a0 < o.hl - 0.5) {
          let w = 9 + hashf(i, lot, 3) * 11;
          if (o.hl - (a0 + w) < 7) w = o.hl - a0;
          const a1 = a0 + w;
          let piece = clipHalf(loc, 0, a0, 1); piece = clipHalf(piece, 0, a1, -1); piece = clipHalf(piece, 1, b0, 1); piece = clipHalf(piece, 1, b1, -1);
          lot++;
          if (piece.length >= 3) add(piece.map(q => [Math.round((o.cx + q[0] * o.ax - q[1] * o.ay) * 10) / 10, Math.round((o.cy + q[0] * o.ay + q[1] * o.ax) * 10) / 10] as Pt), b.h, b.k, i, lot);
          a0 = a1;
        }
      }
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
    this.growTrees(zones, clear);
    this.markLiveTrees();
  }

  /** OSM maps few trees. Plant the parks, the hillsides and the pavements, seeded. */
  private growTrees(zones: { ring: Ring; bb: number[]; kind: number }[], clear: LItem[]): void {
    const t = this.terrain, rnd = mulberry32(20261204);
    const acro = (this.city.hills ?? []).find(hl => hl.id === 'acropolis')?.peak;
    const acroTop = acro ? t.height(acro[0], acro[1]) : 0;
    const G = 6, occ = new Set<number>();
    const key = (x: number, y: number) => (Math.floor(x / G) + 4096) * 8192 + Math.floor(y / G) + 4096;
    for (const b of this.buildings) {
      const q = bbox(b.ring);
      for (let x = q[0] - 2; x <= q[2] + 2; x += G) for (let y = q[1] - 2; y <= q[3] + 2; y += G) occ.add(key(x, y));
    }
    const roadOcc = new Set<number>();
    for (const r of this.city.roads ?? []) {
      if (r[0] > 3) continue;
      const hw = [12, 9, 6, 3.5][r[0]];
      for (let i = 1; i < r[1].length; i++) {
        const a = r[1][i - 1], b = r[1][i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let d = 0; d <= len; d += 4) { const x = a[0] + ((b[0] - a[0]) * d) / (len || 1), y = a[1] + ((b[1] - a[1]) * d) / (len || 1); for (let ox = -hw; ox <= hw; ox += 4) for (let oy = -hw; oy <= hw; oy += 4) roadOcc.add(key(x + ox, y + oy)); }
      }
    }
    for (const tr of this.trees) occ.add(key(tr.x, tr.y));
    const nearLm = (x: number, y: number) => clear.some(l => Math.hypot(x - l.x, y - l.y) < landmarkMeta(l.id).clear * 0.85);
    const plant = (x: number, y: number, zone: number) => {
      const kk = key(x, y);
      if (occ.has(kk) || roadOcc.has(kk) || nearLm(x, y)) return;
      occ.add(kk);
      const z0 = t.ground(x, y), seed = hash3(Math.round(x), Math.round(y), 11), u = (seed & 255) / 255, v = ((seed >>> 8) & 255) / 255;
      let sp: Species;
      if (zone === 1) sp = u < 0.7 ? Species.Cypress : Species.Pine;
      else if (zone === 2) sp = u < 0.5 ? Species.Olive : u < 0.75 ? Species.Cypress : Species.Pine;
      else if (z0 > 0) sp = u < 0.6 ? Species.Pine : u < 0.82 ? Species.Cypress : Species.Olive;
      else if (zone === 0) sp = u < 0.3 ? Species.Pine : u < 0.55 ? Species.Plane : u < 0.7 ? Species.Cypress : u < 0.85 ? Species.Olive : Species.Orange;
      else sp = u < 0.78 ? Species.Orange : u < 0.92 ? Species.Plane : Species.Olive;
      const size = sp === Species.Orange ? 1.7 + v * 0.7 : sp === Species.Cypress ? 1.3 + v * 0.5 : sp === Species.Olive ? 2.4 + v * 1.2 : 3.2 + v * 1.8;
      this.trees.push({ x, y, z0, sp, size, seed, live: false });
    };
    for (const zn of zones) {
      const w = zn.bb[2] - zn.bb[0], h = zn.bb[3] - zn.bb[1];
      const onHill = t.height((zn.bb[0] + zn.bb[2]) / 2, (zn.bb[1] + zn.bb[3]) / 2) > 0;
      const n = Math.min(2600, Math.round((w * h) / (zn.kind === 2 ? 700 : onHill ? 240 : 300)));
      for (let i = 0; i < n; i++) {
        const x = zn.bb[0] + rnd() * w, y = zn.bb[1] + rnd() * h;
        if (!pointInRing(x, y, zn.ring)) continue;
        // clumps, and bare rock near the summits
        if (hashf(Math.floor(x / 40), Math.floor(y / 40), 5) < 0.22) continue;
        const hh = t.height(x, y);
        if (hh > t.maxH * 0.28 && rnd() < Math.min(0.92, hh / (t.maxH * 0.55))) continue;
        if (t.isWall(x, y) || (acro && Math.hypot(x - acro[0], y - acro[1]) < 330 && hh > acroTop * 0.45)) continue;
        plant(x, y, zn.kind);
      }
    }
    for (const r of this.city.roads ?? []) {
      if (r[0] < 1 || r[0] > 3) continue;
      const off = [0, 11.5, 8, 4.6][r[0]];
      for (let i = 1; i < r[1].length; i++) {
        const a = r[1][i - 1], b = r[1][i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 12) continue;
        const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
        for (let d = 7; d < len - 5; d += 15) for (const sd of [-1, 1]) {
          if (rnd() < (r[0] === 3 ? 0.72 : 0.4)) continue;
          const x = a[0] + ((b[0] - a[0]) * d) / len + nx * off * sd, y = a[1] + ((b[1] - a[1]) * d) / len + ny * off * sd;
          if (t.height(x, y) > 0) continue;
          plant(x, y, -1);
        }
      }
    }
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

/** Clip a polygon to the half-plane axis >= v (sign 1) or <= v (sign -1). */
function clipHalf(poly: Pt[], axis: 0 | 1, v: number, sign: 1 | -1): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const dp = (p[axis] - v) * sign, dq = (q[axis] - v) * sign;
    if (dp >= 0) out.push(p);
    if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) { const tt = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * tt, p[1] + (q[1] - p[1]) * tt]); }
  }
  return out;
}
