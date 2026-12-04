// Street routing for the board loop. city.json's road layer is simplified and has holes (many
// old-town lanes have no centreline, footpaths on the hills come in fragments), so the router
// works on a walkability raster instead of a vector graph: building footprints block, mapped
// roads and footpaths are cheap, the open ground between buildings (the streets the data did
// not keep) is dearer, hillsides away from any path are very dear and cliffs are a last resort.
// Each leg is an A* path over that raster, pulled straight where a straight line costs no more.
// Run by scripts/build-route.ts at build time; a presentation aid, not game logic.
import type { City, Pt, Ring } from './types';
import { Terrain } from './terrain';

export interface RouteSpaceIn {
  id: string;
  kind: string;
  en: string;
  el: string;
  /** Hand-placed position from content/board.json, in world metres. */
  p: Pt;
  landmark?: string | null;
}

export interface RouteSpace {
  id: string;
  /** Snapped position, world metres. */
  p: Pt;
  /** Metres between the snapped position and where board.json puts the space. */
  moved: number;
  /** How the anchor was chosen. */
  via: 'street' | 'nearest' | 'landmark' | 'station';
  /** The named road it was snapped to, if any ("English|Ελληνικά"). */
  street?: string;
}

export interface RouteLeg {
  from: string;
  to: string;
  pts: Pt[];
  /** Length in metres. */
  len: number;
  /** Metres along a mapped road or footpath. */
  mapped: number;
  /** Metres through open ground between buildings where city.json has no centreline. */
  open: number;
  /** Metres across a hillside away from any mapped path (gaps between path fragments). */
  hill: number;
  /** Last-resort pieces over a cliff or through a footprint: [x0, y0, x1, y1, metres]. */
  straight: number[][];
}

export interface RouteData {
  version: 2;
  spaces: RouteSpace[];
  legs: RouteLeg[];
  stats: { cell: number; cells: number; length: number; mapped: number; open: number; hill: number; forced: number };
}

export const CELL = 1.5;
/** Cost per metre by road class; 5 = unnamed footpath. */
const CLS_COST = [3, 1.3, 1.05, 1, 0.9, 1.05];
const COST_OPEN = 2.4, COST_GREEN = 3.2, COST_HILL = 9, COST_FORCED = 60;
const K_ROAD = 1, K_OPEN = 2, K_HILL = 3, K_FORCED = 4; // cell kinds

function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9α-ω]+/g, ' ').trim();
}

/** Words that describe the kind of place rather than its name. */
const STOP = new Set(['street', 'square', 'metro', 'odos', 'plateia', 'οδος', 'πλατεια', 'μετρο', 'hill', 'λοφος', 'and', 'και', 'the', 'of', 'του', 'της', 'των']);

/** Road names that name a space: every significant word of one part of the space's name. */
export function streetMatcher(space: { en: string; el: string }): (roadName: string | undefined) => boolean {
  const sides: string[][] = [];
  for (const full of [space.en, space.el]) {
    for (const part of full.split(/[&,]/)) {
      const words = norm(part).split(' ').filter(w => w.length > 1 && !STOP.has(w));
      if (words.length) sides.push(words);
    }
  }
  return name => {
    if (!name) return false;
    const n = ' ' + norm(name) + ' ';
    return sides.some(ws => ws.every(w => n.includes(' ' + w + ' ')));
  };
}

function inRing(x: number, y: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export class WalkGrid {
  x0: number; y0: number; nx: number; ny: number;
  /** Cost per metre ×16 (0 = unset). */
  cost: Uint16Array;
  kind: Uint8Array;
  /** 1 + index into `names` of the named road covering the cell, else 0. */
  name: Uint16Array;
  /** Road class of the cell (255 = not a road). */
  cls: Uint8Array;
  names: string[] = [];
  /** 1 where the cell centre lies inside a building footprint (a mapped road may still cross it). */
  built: Uint8Array;

  constructor(city: City, bb: [number, number, number, number], terrain = new Terrain(city)) {
    this.x0 = bb[0]; this.y0 = bb[1];
    this.nx = Math.ceil((bb[2] - bb[0]) / CELL); this.ny = Math.ceil((bb[3] - bb[1]) / CELL);
    const n = this.nx * this.ny;
    this.cost = new Uint16Array(n); this.kind = new Uint8Array(n); this.name = new Uint16Array(n); this.cls = new Uint8Array(n).fill(255);
    const blocked = (this.built = new Uint8Array(n)), green = new Uint8Array(n);

    const fillRing = (ring: Ring, arr: Uint8Array, v: number) => {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (const p of ring) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
      const i0 = Math.max(0, Math.floor((a - this.x0) / CELL)), i1 = Math.min(this.nx - 1, Math.ceil((c - this.x0) / CELL));
      const j0 = Math.max(0, Math.floor((b - this.y0) / CELL)), j1 = Math.min(this.ny - 1, Math.ceil((d - this.y0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (inRing(this.x0 + (i + 0.5) * CELL, this.y0 + (j + 0.5) * CELL, ring)) arr[j * this.nx + i] = v;
      }
    };
    for (const b of city.buildings) fillRing(b.p, blocked, 1);
    for (const poly of [...(city.green?.park ?? []), ...(city.green?.arch ?? []), ...(city.green?.cem ?? [])]) if (poly[0]) fillRing(poly[0], green, 1);

    // ground
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const k = j * this.nx + i, x = this.x0 + (i + 0.5) * CELL, y = this.y0 + (j + 0.5) * CELL;
      if (blocked[k]) { this.cost[k] = COST_FORCED * 16; this.kind[k] = K_FORCED; continue; }
      const h = terrain.height(x, y);
      if (h < 2) { this.cost[k] = (green[k] ? COST_GREEN : COST_OPEN) * 16; this.kind[k] = K_OPEN; continue; }
      const gx = terrain.height(x + 3, y) - terrain.height(x - 3, y), gy = terrain.height(x, y + 3) - terrain.height(x, y - 3);
      const slope = Math.hypot(gx, gy) / 6;
      if (slope > 0.55 || terrain.isWall(x, y) !== terrain.isWall(x + 4, y) || terrain.isWall(x, y) !== terrain.isWall(x, y + 4)) { this.cost[k] = COST_FORCED * 16; this.kind[k] = K_FORCED; }
      else { this.cost[k] = COST_HILL * (1 + slope * 2) * 16; this.kind[k] = K_HILL; }
    }

    // mapped roads and paths win over everything beneath them; cheaper classes win over dearer
    const nameIdx = new Map<string, number>();
    const roads = (city.roads ?? []).filter(r => r[1] && r[1].length >= 2);
    for (const r of roads) {
      const cls = r[0] === 4 && !r[2] ? 5 : Math.min(4, Math.max(0, r[0]));
      const c16 = Math.round(CLS_COST[cls] * 16);
      let ni = 0;
      if (r[2]) { ni = nameIdx.get(r[2]) ?? 0; if (!ni) { this.names.push(r[2]); ni = this.names.length; nameIdx.set(r[2], ni); } }
      const line = r[1];
      for (let s = 1; s < line.length; s++) {
        const ax = line[s - 1][0], ay = line[s - 1][1], bx = line[s][0], by = line[s][1];
        const len = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(len / (CELL * 0.5)));
        for (let q = 0; q <= steps; q++) {
          const x = ax + ((bx - ax) * q) / steps, y = ay + ((by - ay) * q) / steps;
          const ci = Math.floor((x - this.x0) / CELL), cj = Math.floor((y - this.y0) / CELL);
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const i = ci + di, j = cj + dj;
            if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) continue;
            if (Math.hypot(this.x0 + (i + 0.5) * CELL - x, this.y0 + (j + 0.5) * CELL - y) > CELL * 1.1) continue;
            const k = j * this.nx + i;
            if (this.kind[k] === K_ROAD && this.cost[k] <= c16) { if (ni && !this.name[k] && this.cost[k] === c16) this.name[k] = ni; continue; }
            this.kind[k] = K_ROAD; this.cost[k] = c16; this.name[k] = ni; this.cls[k] = cls;
          }
        }
      }
    }
  }

  cellOf(x: number, y: number): number {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / CELL))), j = Math.min(this.ny - 1, Math.max(0, Math.floor((y - this.y0) / CELL)));
    return j * this.nx + i;
  }
  xy(k: number): Pt { const i = k % this.nx, j = (k - i) / this.nx; return [this.x0 + (i + 0.5) * CELL, this.y0 + (j + 0.5) * CELL]; }

  /** Nearest cell to p by distance plus a per-cell penalty (null = not acceptable). */
  nearest(p: Pt, maxR: number, penalty: (k: number) => number | null): { k: number; d: number } | null {
    const ci = Math.floor((p[0] - this.x0) / CELL), cj = Math.floor((p[1] - this.y0) / CELL), R = Math.ceil(maxR / CELL);
    let best = -1, bs = Infinity, bd = 0;
    for (let j = Math.max(0, cj - R); j <= Math.min(this.ny - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(this.nx - 1, ci + R); i++) {
      const k = j * this.nx + i;
      const d = Math.hypot(this.x0 + (i + 0.5) * CELL - p[0], this.y0 + (j + 0.5) * CELL - p[1]);
      if (d > maxR || d >= bs) continue;
      const pen = penalty(k);
      if (pen === null) continue;
      if (d + pen < bs) { bs = d + pen; best = k; bd = d; }
    }
    return best < 0 ? null : { k: best, d: bd };
  }

  private g: Float32Array | null = null;
  private prev: Int32Array | null = null;

  /** A* over the raster (8-connected, no corner cutting). `mult` scales the cost of a cell. */
  path(s: number, t: number, mult: (k: number) => number): number[] | null {
    const n = this.nx * this.ny, nx = this.nx;
    const g = (this.g ??= new Float32Array(n)), prev = (this.prev ??= new Int32Array(n));
    g.fill(Infinity); prev.fill(-1);
    const tx = t % nx, ty = (t - tx) / nx;
    const hmin = 0.7 * CELL;
    const h = (k: number) => { const i = k % nx, j = (k - i) / nx; return Math.hypot(i - tx, j - ty) * hmin; };
    const heap: number[] = [], hf: number[] = [];
    const push = (f: number, v: number) => { let i = heap.length; heap.push(v); hf.push(f); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = v; hf[i] = f; };
    const pop = (): number => {
      const top = heap[0], lv = heap.pop()!, lf = hf.pop()!;
      if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; } heap[i] = lv; hf[i] = lf; }
      return top;
    };
    const done = new Uint8Array(n);
    const cost = this.cost;
    g[s] = 0; push(h(s), s);
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (heap.length) {
      const u = pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === t) break;
      const ui = u % nx, uj = (u - ui) / nx, cu = cost[u] * mult(u);
      for (let d = 0; d < 8; d++) {
        const vi = ui + DI[d], vj = uj + DJ[d];
        if (vi < 0 || vj < 0 || vi >= nx || vj >= this.ny) continue;
        const v = vj * nx + vi;
        if (done[v]) continue;
        if (d >= 4 && (this.kind[uj * nx + vi] === K_FORCED || this.kind[vj * nx + ui] === K_FORCED) && this.kind[v] !== K_ROAD) continue;
        const nd = g[u] + ((cu + cost[v] * mult(v)) / 32) * CELL * (d >= 4 ? 1.41421356 : 1);
        if (nd < g[v]) { g[v] = nd; prev[v] = u; push(nd + h(v), v); }
      }
    }
    if (!done[t]) return null;
    const out = [t];
    for (let v = t; v !== s;) { v = prev[v]; out.push(v); }
    return out.reverse();
  }

  /** Cost of the straight line a→b sampled through the raster. */
  lineCost(a: Pt, b: Pt, mult: (k: number) => number): number {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(len / (CELL * 0.5)));
    let c = 0;
    for (let q = 0; q < steps; q++) {
      const t = (q + 0.5) / steps, k = this.cellOf(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      c += (this.cost[k] * mult(k)) / 16;
    }
    return (c / steps) * len;
  }
}

/** Replace the grid staircase by the longest straight pieces that cost no more than the path. */
function pull(grid: WalkGrid, cells: number[], mult: (k: number) => number): Pt[] {
  const pts = cells.map(k => grid.xy(k));
  const cum = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) {
    const a = cells[i - 1], b = cells[i];
    cum[i] = cum[i - 1] + ((grid.cost[a] * mult(a) + grid.cost[b] * mult(b)) / 32) * Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  const out: Pt[] = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let best = i + 1, miss = 0;
    for (let j = i + 2; j < pts.length && miss < 24 && j - i < 400; j++) {
      if (grid.lineCost(pts[i], pts[j], mult) <= (cum[j] - cum[i]) * 1.004 + 0.6) { best = j; miss = 0; } else miss++;
    }
    out.push(pts[best]); i = best;
  }
  return out;
}

export function buildRoute(city: City, spaces: RouteSpaceIn[]): RouteData {
  let bb: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of spaces) bb = [Math.min(bb[0], s.p[0]), Math.min(bb[1], s.p[1]), Math.max(bb[2], s.p[0]), Math.max(bb[3], s.p[1])];
  const pad = 450;
  bb = [Math.max(city.bb[0], bb[0] - pad), Math.max(city.bb[1], bb[1] - pad), Math.min(city.bb[2], bb[2] + pad), Math.min(city.bb[3], bb[3] + pad)];
  const grid = new WalkGrid(city, bb);
  const stations = new Map((city.stations ?? []).map(s => [norm(s.en), s.p] as const));

  const out: RouteSpace[] = [];
  const cells: number[] = [];
  const fav: number[] = []; // name index + 1 of a property's own street
  for (const sp of spaces) {
    let via: RouteSpace['via'] = 'nearest', target: Pt = sp.p, k = -1, street: string | undefined;
    if (sp.kind === 'property') {
      const match = streetMatcher(sp);
      const ok = grid.names.map(n => match(n));
      // the named street, unless board.json puts the space well away from the stretch the data names
      const hit = grid.nearest(sp.p, 120, c => (grid.name[c] && ok[grid.name[c] - 1] && !grid.built[c] ? 0 : null));
      if (hit) { k = hit.k; via = 'street'; street = grid.names[grid.name[k] - 1]; }
    } else if (sp.kind === 'transit') {
      const key = norm(sp.en).split(' ')[0];
      for (const [name, p] of stations) if (name === key) { target = p; via = 'station'; }
    }
    if (k < 0 && via !== 'station' && sp.kind !== 'property' && sp.landmark && city.landmarks?.[sp.landmark]) { target = city.landmarks[sp.landmark].p; via = 'landmark'; }
    if (k < 0) {
      // a standable approach point: a mapped street or path if one is close, else open ground
      const hit = grid.nearest(target, 300, c => (grid.built[c] ? null : grid.kind[c] === K_ROAD ? (grid.cls[c] === 0 ? null : grid.cls[c] === 1 ? 25 : 0) : grid.kind[c] === K_OPEN ? 18 : grid.kind[c] === K_HILL ? 45 : null));
      if (!hit) throw new Error(`no walkable ground near ${sp.id}`);
      k = hit.k;
    }
    cells.push(k); fav.push(via === 'street' ? grid.name[k] : 0);
    const p = grid.xy(k);
    out.push({ id: sp.id, p: [r1(p[0]), r1(p[1])], moved: Math.round(Math.hypot(p[0] - sp.p[0], p[1] - sp.p[1])), via, ...(street ? { street } : {}) });
  }

  const legs: RouteLeg[] = [];
  const tot = { length: 0, mapped: 0, open: 0, hill: 0, forced: 0 };
  for (let i = 0; i < spaces.length; i++) {
    const j = (i + 1) % spaces.length;
    const f1 = fav[i], f2 = fav[j];
    // a property's own street is a little cheaper, so the walk runs along it
    const mult = (k: number) => (grid.name[k] && (grid.name[k] === f1 || grid.name[k] === f2) ? 0.8 : 1);
    const path = grid.path(cells[i], cells[j], mult);
    if (!path) throw new Error(`no path ${spaces[i].id} -> ${spaces[j].id}`);
    const pts = pull(grid, path, mult);
    const leg: RouteLeg = { from: spaces[i].id, to: spaces[j].id, pts: pts.map(p => [r1(p[0]), r1(p[1])] as Pt), len: 0, mapped: 0, open: 0, hill: 0, straight: [] };
    // classify the pulled line by what lies under it
    let run: { a: Pt; b: Pt; m: number } | null = null;
    const flush = () => { if (run && run.m >= 1.5) { leg.straight.push([r1(run.a[0]), r1(run.a[1]), r1(run.b[0]), r1(run.b[1]), Math.round(run.m)]); tot.forced += run.m; } run = null; };
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s], len = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(len / 0.75));
      for (let q = 0; q < steps; q++) {
        const tm = (q + 0.5) / steps, d = len / steps;
        const m: Pt = [a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm];
        const kd = grid.kind[grid.cellOf(m[0], m[1])];
        leg.len += d;
        if (kd === K_ROAD) leg.mapped += d; else if (kd === K_OPEN) leg.open += d; else if (kd === K_HILL) leg.hill += d;
        if (kd === K_FORCED) { if (run) { run.b = m; run.m += d; } else run = { a: m, b: m, m: d }; } else flush();
      }
    }
    flush();
    tot.length += leg.len; tot.mapped += leg.mapped; tot.open += leg.open; tot.hill += leg.hill;
    leg.len = Math.round(leg.len); leg.mapped = Math.round(leg.mapped); leg.open = Math.round(leg.open); leg.hill = Math.round(leg.hill);
    legs.push(leg);
  }
  return { version: 2, spaces: out, legs, stats: { cell: CELL, cells: grid.nx * grid.ny, length: Math.round(tot.length), mapped: Math.round(tot.mapped), open: Math.round(tot.open), hill: Math.round(tot.hill), forced: Math.round(tot.forced) } };
}

function r1(v: number): number { return Math.round(v * 10) / 10; }
