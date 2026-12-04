// Flat ground (land, districts, greens, roads, rail) and the terraced hills.
// Flat features are drawn in world coordinates through a canvas transform equal to the iso
// projection, so strokes foreshorten correctly and Path2D objects are reused for every rotation.
import type { Pt, Ring } from '../types';
import { K, isoU, isoV, rotX, rotY } from '../projection';
import { DISTRICT_HUES, M, hex, mixc, type Shader } from '../palette';
import { Style, type Scene } from '../scene';
import { STEP, type Terrace } from '../terrain';
import { bbox, signedArea } from '../geom';
import { hashf, noise2 } from '../prng';
import { bright } from './kit';

const CELL = 384;
const TILES = new Set<number>(M.tile);
const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];
/** Ground cover by hill: bare ochre rock and scrub on the ancient hills, pine on the wooded ones. */
const ROCKY = new Set(['acropolis', 'areopagus', 'philopappos', 'pnyx', 'nymphs']), PINED = new Set(['lycabettus', 'strefi', 'ardittos']);
const ROAD_W = [24, 18, 12, 6.5, 8, 2.8]; // class 0..4, 5 = unnamed footpath

function ringPath(p: Path2D, r: Ring): void {
  p.moveTo(r[0][0], r[0][1]);
  for (let i = 1; i < r.length; i++) p.lineTo(r[i][0], r[i][1]);
  p.closePath();
}
interface Culled { path: Path2D; bb: number[] }
/** One Path2D per polygon with its bbox, so a tile only fills what it can see. */
function culled(polys: Ring[][]): Culled[] {
  const out: Culled[] = [];
  for (const poly of polys ?? []) { if (!poly[0] || poly[0].length < 3) continue; out.push({ path: polysPath([poly]), bb: bbox(poly[0]) }); }
  return out;
}
function fillCulled(ctx: CanvasRenderingContext2D, list: Culled[], wb: number[], stroke = false): void {
  for (const c of list) {
    if (c.bb[0] > wb[2] || c.bb[2] < wb[0] || c.bb[1] > wb[3] || c.bb[3] < wb[1]) continue;
    if (stroke) ctx.stroke(c.path); else ctx.fill(c.path, 'evenodd');
  }
}
function polysPath(polys: Ring[][]): Path2D {
  const p = new Path2D();
  for (const poly of polys ?? []) for (const ring of poly) if (ring.length > 2) ringPath(p, ring);
  return p;
}
function linePath(p: Path2D, l: Pt[]): void {
  p.moveTo(l[0][0], l[0][1]);
  for (let i = 1; i < l.length; i++) p.lineTo(l[i][0], l[i][1]);
}

interface TerraceDraw { t: Terrace; path: Path2D; sg: number[]; masonry: boolean; frac: number; flood: boolean[] }
interface RegionDraw { bb: number[]; top: number; terraces: TerraceDraw[]; roads: (Path2D | null)[]; park: Path2D; arch: Path2D; hasPark: boolean; hasArch: boolean; route: Path2D | null; cover: 'rock' | 'pine' | 'mixed' }

export class Ground {
  private land: Path2D; private park: Culled[]; private cem: Culled[]; private arch: Culled[]; private water: Culled[];
  private districtBB: number[][] = [];
  private roadCells = new Map<number, (Path2D | null)[]>();
  private bldCells = new Map<number, [Path2D, Path2D]>(); // [flat roofs, tile roofs]
  private districtPaths: Path2D[] = [];
  private rail: { kind: string; path: Path2D }[] = [];
  private regions: RegionDraw[] = [];
  private landRings: Ring[] = [];
  private fleckZones: { ring: Ring; bb: number[]; kind: number }[] = [];

  constructor(private scene: Scene) {
    const c = scene.city;
    this.land = polysPath(c.land);
    for (const poly of c.land ?? []) if (poly[0]) this.landRings.push(poly[0]);
    const g = c.green ?? { park: [], cem: [], arch: [] };
    this.park = culled(g.park); this.cem = culled(g.cem); this.arch = culled(g.arch);
    this.water = culled(c.water);
    for (const d of scene.districts) { this.districtPaths.push(polysPath(d.rings)); this.districtBB.push(d.bb); }
    for (const [kind, line] of c.rail ?? []) { if (line.length < 2) continue; const p = new Path2D(); linePath(p, line); this.rail.push({ kind, path: p }); }

    // roads into cells, split so no piece is larger than a cell
    const put = (cls: number, piece: Pt[]) => {
      let a = Infinity, b = Infinity, cc = -Infinity, d = -Infinity;
      for (const p of piece) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); cc = Math.max(cc, p[0]); d = Math.max(d, p[1]); }
      const key = (Math.floor((a + cc) / 2 / CELL) + 512) * 1024 + Math.floor((b + d) / 2 / CELL) + 512;
      let cell = this.roadCells.get(key);
      if (!cell) this.roadCells.set(key, cell = [null, null, null, null, null, null]);
      linePath(cell[cls] ??= new Path2D(), piece);
    };
    for (const road of c.roads ?? []) {
      const line = road[1];
      if (!line || line.length < 2) continue;
      const cls = road[0] === 4 && !road[2] ? 5 : Math.min(4, Math.max(0, road[0]));
      let piece: Pt[] = [line[0]], x0 = line[0][0], y0 = line[0][1], x1 = x0, y1 = y0;
      for (let i = 1; i < line.length; i++) {
        const p = line[i];
        piece.push(p);
        x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
        if (x1 - x0 > CELL * 0.8 || y1 - y0 > CELL * 0.8) { put(cls, piece); piece = [p]; x0 = x1 = p[0]; y0 = y1 = p[1]; }
      }
      if (piece.length > 1) put(cls, piece);
    }
    for (const b of scene.buildings) {
      const key = (Math.floor(b.cx / CELL) + 512) * 1024 + Math.floor(b.cy / CELL) + 512;
      let p = this.bldCells.get(key);
      if (!p) this.bldCells.set(key, p = [new Path2D(), new Path2D()]);
      if (b.style !== Style.Ruin) ringPath(p[TILES.has(b.roof) ? 1 : 0], b.ring);
    }
    (g.park ?? []).forEach(p => this.fleckZones.push({ ring: p[0], bb: bbox(p[0]), kind: 0 }));
    (g.arch ?? []).forEach(p => this.fleckZones.push({ ring: p[0], bb: bbox(p[0]), kind: 2 }));

    // hills: terraces, plus the roads and greens that drape over each region
    const terr = scene.terrain;
    const acro = (c.hills ?? []).find(h => h.id === 'acropolis')?.peak;
    for (const reg of terr.regions) {
      const pad = 30, bb = [reg.bb[0] - pad, reg.bb[1] - pad, reg.bb[2] + pad, reg.bb[3] + pad];
      const hit = (q: number[]) => q[0] <= bb[2] && q[2] >= bb[0] && q[1] <= bb[3] && q[3] >= bb[1];
      const roads: (Path2D | null)[] = [null, null, null, null, null, null];
      for (const road of c.roads ?? []) {
        const line = road[1];
        if (!line || line.length < 2 || !hit(bbox(line))) continue;
        // only keep roads that actually climb
        let climbs = false;
        for (const p of line) if (terr.height(p[0], p[1]) >= STEP) { climbs = true; break; }
        if (!climbs) continue;
        const cls = road[0] === 4 && !road[2] ? 5 : Math.min(4, Math.max(0, road[0]));
        linePath(roads[cls] ??= new Path2D(), line);
      }
      const parkR = (g.park ?? []).filter(p => hit(bbox(p[0]))), archR = (g.arch ?? []).filter(p => hit(bbox(p[0])));
      const top = reg.terraces.length ? reg.terraces[reg.terraces.length - 1].z : 0;
      const terraces: TerraceDraw[] = reg.terraces.map(t => {
        const path = new Path2D();
        let wallN = 0, tot = 0;
        for (const ring of t.rings) {
          ringPath(path, ring);
          const sgn = signedArea(ring) >= 0 ? 1 : -1;
          for (let i = 0; i < ring.length; i += 3) {
            // sample a little inside the ring
            const p0 = ring[(i + ring.length - 1) % ring.length], p1 = ring[(i + 1) % ring.length];
            const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
            tot++; if (terr.isWall(ring[i][0] - ((p1[1] - p0[1]) / l) * sgn * 6, ring[i][1] + ((p1[0] - p0[0]) / l) * sgn * 6)) wallN++;
          }
        }
        const flood = t.rings.map(r => !!acro && Math.hypot(r[0][0] - acro[0], r[0][1] - acro[1]) < 330 && t.z > STEP * 2);
        return { t, path, sg: t.rings.map(r => (signedArea(r) >= 0 ? 1 : -1)), masonry: wallN > tot * 0.6, frac: t.z / Math.max(1, top), flood };
      });
      this.regions.push({ bb: reg.bb, top, terraces, roads, park: polysPath(parkR), arch: polysPath(archR), hasPark: parkR.length > 0, hasArch: archR.length > 0, route: null, cover: reg.hills.some(h => ROCKY.has(h)) ? 'rock' : reg.hills.some(h => PINED.has(h)) ? 'pine' : 'mixed' });
    }
  }

  private route: { path: Path2D; bb: number[] }[] = [];
  /** The board loop as world polylines: baked into the ground so buildings and hills hide it correctly. */
  setRoute(lines: Pt[][]): void {
    const terr = this.scene.terrain;
    this.route = [];
    for (const reg of this.regions) reg.route = null;
    for (const line of lines) {
      if (line.length < 2) continue;
      const p = new Path2D(); linePath(p, line);
      const bb = bbox(line);
      this.route.push({ path: p, bb });
      if (!line.some(q => terr.height(q[0], q[1]) >= STEP * 0.5)) continue;
      for (const reg of this.regions) {
        if (bb[0] > reg.bb[2] + 30 || bb[2] < reg.bb[0] - 30 || bb[1] > reg.bb[3] + 30 || bb[3] < reg.bb[1] - 30) continue;
        linePath(reg.route ??= new Path2D(), line);
      }
    }
  }
  private strokeRoute(ctx: CanvasRenderingContext2D, sh: Shader, pw: number, lod: number, paths: Path2D[]): void {
    if (!paths.length) return;
    const night = sh.pal.night;
    const w = Math.max(lod >= 2 ? 4.4 : 5.2, pw * 4.4);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const pass = (style: string, width: number, dash?: number[]) => { ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash ?? []); for (const p of paths) ctx.stroke(p); };
    pass(night ? 'rgba(8,10,24,0.7)' : 'rgba(96,38,20,0.78)', w + Math.max(2.2, pw * 2.2));
    pass(night ? '#ffe7ad' : '#fffaf0', w);
    ctx.lineCap = 'butt';
    pass('#c8553a', w * 0.5, [w * 1.25, w * 1.05]);
    ctx.setLineDash([]); ctx.lineCap = 'round';
  }
  private routeIn(wb: number[]): Path2D[] {
    const out: Path2D[] = [];
    for (const r of this.route) if (!(r.bb[0] > wb[2] + 20 || r.bb[2] < wb[0] - 20 || r.bb[1] > wb[3] + 20 || r.bb[3] < wb[1] - 20)) out.push(r.path);
    return out;
  }

  /** Apply the world -> iso transform (optionally lifted to height z) on top of the current one. */
  private applyGround(ctx: CanvasRenderingContext2D, base: DOMMatrix, r: number, z: number): void {
    const c = COS[r], s = SIN[r];
    ctx.setTransform(base);
    ctx.translate(0, -z * K);
    ctx.transform(0.5 * (c - s), 0.25 * (c + s), -0.5 * (s + c), 0.25 * (c - s), 0, 0);
  }

  private cellsIn(wb: number[], pad: number, fn: (key: number) => void): void {
    const i0 = Math.floor((wb[0] - pad) / CELL), i1 = Math.floor((wb[2] + pad) / CELL), j0 = Math.floor((wb[1] - pad) / CELL), j1 = Math.floor((wb[3] + pad) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn((i + 512) * 1024 + j + 512);
  }

  /** Slab sides: the map sits on a block of Attic earth. */
  drawSlab(ctx: CanvasRenderingContext2D, r: number, sh: Shader): void {
    const depth = 70;
    for (const ring of this.landRings) {
      const sg = signedArea(ring) >= 0 ? 1 : -1, n = ring.length;
      for (let i = 0; i < n; i++) {
        const p = ring[i], q = ring[(i + 1) % n];
        const ax = rotX(p[0], p[1], r), ay = rotY(p[0], p[1], r), bx = rotX(q[0], q[1], r), by = rotY(q[0], q[1], r);
        const nx = (by - ay) * sg, ny = -(bx - ax) * sg;
        if (nx + ny <= 0) continue;
        const l = Math.hypot(nx, ny), b = bright(nx / l, ny / l, 0);
        const ua = (ax - ay) * 0.5, va = (ax + ay) * 0.25, ub = (bx - by) * 0.5, vb = (bx + by) * 0.25;
        const bands: [number, number, number][] = [[0, 5, 0xa98f6a], [5, 26, M.earth], [26, 48, 0xa5845e], [48, depth, 0x8f7050]];
        for (const [z0, z1, col] of bands) {
          ctx.beginPath(); ctx.moveTo(ua, va + z0 * K); ctx.lineTo(ub, vb + z0 * K); ctx.lineTo(ub, vb + z1 * K); ctx.lineTo(ua, va + z1 * K); ctx.closePath();
          ctx.fillStyle = sh.lit(col, b); ctx.fill();
        }
      }
    }
  }

  drawFlat(ctx: CanvasRenderingContext2D, r: number, sh: Shader, lod: number, zoomCss: number, px: number, wb: number[]): void {
    const base = ctx.getTransform();
    const night = sh.pal.night;
    this.drawSlab(ctx, r, sh);
    this.applyGround(ctx, base, r, 0);
    const pw = px * 1.7; // about one device pixel in world metres
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    ctx.fillStyle = sh.flat(M.land); ctx.fill(this.land, 'evenodd');
    if (lod >= 2) this.paving(ctx, sh, wb);

    // districts: strong tints and glowing outlines at city zoom, fading as buildings take over
    const dA = lod === 0 ? 0.62 : lod === 1 ? Math.max(0.12, 0.5 - zoomCss * 0.3) : 0.06;
    const seen = (i: number) => { const q = this.districtBB[i]; return !(q[0] > wb[2] || q[2] < wb[0] || q[1] > wb[3] || q[3] < wb[1]); };
    this.scene.districts.forEach((d, i) => {
      if (!seen(i)) return;
      ctx.globalAlpha = dA; ctx.fillStyle = sh.flat(DISTRICT_HUES[d.hue % DISTRICT_HUES.length]); ctx.fill(this.districtPaths[i], 'evenodd');
    });
    ctx.globalAlpha = 1;

    ctx.fillStyle = sh.flat(M.arch); fillCulled(ctx, this.arch, wb);
    ctx.fillStyle = sh.flat(M.cem); fillCulled(ctx, this.cem, wb);
    ctx.fillStyle = sh.flat(M.park); fillCulled(ctx, this.park, wb);
    if (lod >= 1) { ctx.strokeStyle = sh.flat(M.parkDark); ctx.lineWidth = Math.max(1.2, pw); fillCulled(ctx, this.park, wb, true); }
    ctx.fillStyle = sh.flat(M.water); fillCulled(ctx, this.water, wb);
    if (lod >= 2) this.flecks(ctx, sh, wb, 0, pw);

    this.strokeRoads(ctx, sh, lod, pw, key => this.roadCells.get(key), wb);

    // rail
    for (const rl of this.rail) {
      if (rl.kind === 'tram') {
        if (lod < 2) continue;
        ctx.strokeStyle = sh.flat(0x8c8a88); ctx.lineWidth = 2.2; ctx.stroke(rl.path);
        ctx.strokeStyle = sh.flat(M.road1); ctx.lineWidth = 1.5; ctx.stroke(rl.path);
      } else {
        ctx.strokeStyle = sh.flat(0x8a7f78); ctx.lineWidth = Math.max(5, pw * 2); ctx.stroke(rl.path);
        ctx.setLineDash([1, 2.2]); ctx.lineCap = 'butt'; ctx.strokeStyle = sh.flat(0xd8d0c4); ctx.lineWidth = Math.max(3.4, pw * 1.2); ctx.stroke(rl.path);
        ctx.setLineDash([]); ctx.lineCap = 'round';
      }
    }

    if (lod >= 1) this.strokeRoute(ctx, sh, pw, lod, this.routeIn(wb));

    // city zoom: the urban fabric as a cheap swept extrusion of whole cells of footprints
    if (lod === 0) {
      const cells: [Path2D, Path2D][] = [];
      this.cellsIn(wb, CELL, key => { const p = this.bldCells.get(key); if (p) cells.push(p); });
      const sweep = (which: 0 | 1, h: number, wallCol: number, roofCol: number) => {
        for (const z of [0, h * 0.5]) { this.applyGround(ctx, base, r, z); ctx.fillStyle = sh.lit(wallCol, 0.3); for (const c of cells) ctx.fill(c[which]); }
        this.applyGround(ctx, base, r, h); ctx.fillStyle = sh.lit(roofCol, 1); for (const c of cells) ctx.fill(c[which]);
      };
      sweep(0, 15, M.poly[2], M.flatRoof[0]);
      sweep(1, 8, M.neo[1], M.tile[0]);
      if (night) { this.applyGround(ctx, base, r, 15); ctx.fillStyle = 'rgba(255,205,130,0.13)'; for (const c of cells) ctx.fill(c[0]); }
      this.applyGround(ctx, base, r, 0);
      // re-tint the fabric so each district keeps its colour identity at city zoom
      ctx.globalAlpha = zoomCss < 0.36 ? 0.34 : 0.2;
      this.scene.districts.forEach((d, i) => { if (!seen(i)) return; ctx.fillStyle = sh.flat(DISTRICT_HUES[d.hue % DISTRICT_HUES.length]); ctx.fill(this.districtPaths[i], 'evenodd'); });
      ctx.globalAlpha = 1;
    }

    if (lod === 0) this.strokeRoute(ctx, sh, pw, lod, this.routeIn(wb));

    // district outlines
    if (lod <= 1) {
      const a = lod === 0 ? 1 : Math.max(0, 0.9 - zoomCss * 0.55);
      if (a > 0.02) {
        this.scene.districts.forEach((d, i) => {
          if (!seen(i)) return;
          const hue = DISTRICT_HUES[d.hue % DISTRICT_HUES.length];
          ctx.globalAlpha = a * 0.3; ctx.strokeStyle = sh.pal.glow; ctx.lineWidth = pw * 9; ctx.stroke(this.districtPaths[i]);
          ctx.globalAlpha = a * 0.75; ctx.lineWidth = pw * 3.4; ctx.stroke(this.districtPaths[i]);
          ctx.globalAlpha = a; ctx.strokeStyle = night ? hex(mixc(hue, 0xffffff, 0.2)) : hex(mixc(hue, 0x5a3a2a, 0.45)); ctx.lineWidth = pw * 1.3; ctx.stroke(this.districtPaths[i]);
        });
        ctx.globalAlpha = 1;
      }
    }
    ctx.setTransform(base);
  }

  private strokeRoads(ctx: CanvasRenderingContext2D, sh: Shader, lod: number, pw: number, get: (key: number) => (Path2D | null)[] | undefined, wb: number[] | null, single?: (Path2D | null)[]): void {
    const night = sh.pal.night;
    const cells: (Path2D | null)[][] = [];
    if (single) cells.push(single);
    else this.cellsIn(wb!, CELL, key => { const c = get(key); if (c) cells.push(c); });
    const pass = (cls: number, style: string, width: number, dash?: number[], cap: CanvasLineCap = 'round') => {
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineCap = cap;
      if (dash) ctx.setLineDash(dash);
      for (const c of cells) { const p = c[cls]; if (p) ctx.stroke(p); }
      if (dash) ctx.setLineDash([]);
    };
    const W = (cls: number, min: number) => Math.max(ROAD_W[cls], pw * min);
    const casing = sh.flat(M.casing);
    if (lod >= 1) {
      pass(5, sh.flat(0xe6d6b4), W(5, 0.8));
      // local streets: pale pavement either side of a strip of asphalt
      if (lod >= 2) pass(3, sh.flat(M.kerb), W(3, 1) + 3.2);
      pass(3, sh.flat(M.road3), lod >= 2 ? W(3, 1) - 0.6 : W(3, 1));
      pass(4, casing, W(4, 1.6) + Math.max(1.2, pw));
      pass(4, sh.flat(M.road4), W(4, 1.6));
      if (lod >= 2) { // marble pavers
        pass(4, sh.flat(M.paver), W(4, 1.6) - 0.6, [0.28, 2.4], 'butt');
        pass(4, sh.flat(M.paver), 0.3);
      }
    } else {
      pass(4, sh.flat(M.road4), W(4, 1.2));
    }
    for (const cls of [2, 1, 0]) pass(cls, casing, W(cls, cls === 2 ? 1.8 : 2.8) + Math.max(1.6, pw * 1.2));
    const cols = [M.road0, M.road1, M.road2];
    for (const cls of [2, 1, 0]) {
      const w = W(cls, cls === 2 ? 1.8 : 2.8), asphalt = sh.flat(cols[cls]);
      pass(cls, asphalt, w);
      if (lod >= 2) {
        const mark = night ? 'rgba(230,230,240,0.55)' : sh.flat(M.mark);
        if (cls < 2) { // lane separators: dashed white ring left by a stroke sandwich
          pass(cls, mark, w * 0.5 + 0.35, [3.5, 5], 'butt');
          pass(cls, asphalt, w * 0.5 - 0.35);
          pass(cls, mark, 0.9); pass(cls, asphalt, 0.35);
        } else {
          pass(cls, mark, 0.32, [3, 4], 'butt');
        }
      }
      if (night && lod >= 1) { // sodium street lights
        pass(cls, 'rgba(255,196,120,0.10)', w * 1.5);
        pass(cls, 'rgba(255,214,150,0.85)', Math.max(1.6, pw * 1.3), [0.01, cls === 2 ? 34 : 26]);
      }
    }
    ctx.lineCap = 'round';
  }

  /** Courtyards and pavements: soft patches of paving and planted yards between the buildings. */
  private paving(ctx: CanvasRenderingContext2D, sh: Shader, wb: number[]): void {
    const G = 22, a = new Path2D(), b = new Path2D(), g = new Path2D();
    for (let gx = Math.floor(wb[0] / G); gx <= wb[2] / G; gx++) for (let gy = Math.floor(wb[1] / G); gy <= wb[3] / G; gy++) {
      const h = hashf(gx, gy, 61);
      const x = (gx + hashf(gx, gy, 62)) * G, y = (gy + hashf(gx, gy, 63)) * G, w = 5 + hashf(gx, gy, 64) * 9, d = 4 + hashf(gx, gy, 65) * 7;
      const p = h < 0.4 ? a : h < 0.75 ? b : h < 0.86 ? g : null;
      if (p) p.rect(x - w / 2, y - d / 2, w, d);
    }
    ctx.fillStyle = sh.flat(0xf1e8d4); ctx.fill(a);
    ctx.fillStyle = sh.flat(0xdfd3b8); ctx.fill(b);
    ctx.fillStyle = sh.flat(0xbccb92); ctx.fill(g);
  }

  /** Deterministic ground texture: scrub and stones in parks and archaeological sites. */
  private flecks(ctx: CanvasRenderingContext2D, sh: Shader, wb: number[], z: number, pw: number): void {
    const terr = this.scene.terrain, G = 9;
    for (const zone of this.fleckZones) {
      const x0 = Math.max(wb[0], zone.bb[0]), y0 = Math.max(wb[1], zone.bb[1]), x1 = Math.min(wb[2], zone.bb[2]), y1 = Math.min(wb[3], zone.bb[3]);
      if (x0 >= x1 || y0 >= y1) continue;
      const dark = new Path2D(), light = new Path2D();
      for (let gx = Math.floor(x0 / G); gx <= x1 / G; gx++) for (let gy = Math.floor(y0 / G); gy <= y1 / G; gy++) {
        const h = hashf(gx, gy, 31);
        if (h > 0.5) continue;
        const x = (gx + hashf(gx, gy, 32)) * G, y = (gy + hashf(gx, gy, 33)) * G;
        if (terr.ground(x, y) !== z) continue;
        if (!inRing(x, y, zone.ring)) continue;
        const rr = 0.8 + hashf(gx, gy, 34) * 2.2;
        const p = h < 0.3 ? dark : light;
        p.moveTo(x + rr, y); p.ellipse(x, y, rr, rr * 0.8, 0, 0, 6.2832);
      }
      ctx.fillStyle = sh.flat(zone.kind === 0 ? M.parkDark : M.archDark); ctx.fill(dark);
      ctx.fillStyle = sh.flat(zone.kind === 0 ? 0xb9cc8c : 0xe8d8ac); ctx.fill(light);
    }
  }

  /** Terraced hills, low to high. Each terrace: risers, top, then the paths and greens on it. */
  drawTerraces(ctx: CanvasRenderingContext2D, r: number, sh: Shader, shFlood: Shader, lod: number, px: number, ib: number[], wb: number[]): void {
    if (!this.regions.length) return;
    const base = ctx.getTransform();
    const pw = px * 1.7;
    const night = sh.pal.night;
    for (const reg of this.regions) {
      // quick reject in iso space (regions can be tall)
      const ru0 = Math.min(isoU(reg.bb[0], reg.bb[1], r), isoU(reg.bb[2], reg.bb[1], r), isoU(reg.bb[0], reg.bb[3], r), isoU(reg.bb[2], reg.bb[3], r));
      const ru1 = Math.max(isoU(reg.bb[0], reg.bb[1], r), isoU(reg.bb[2], reg.bb[1], r), isoU(reg.bb[0], reg.bb[3], r), isoU(reg.bb[2], reg.bb[3], r));
      const rv0 = Math.min(isoV(reg.bb[0], reg.bb[1], 0, r), isoV(reg.bb[2], reg.bb[1], 0, r), isoV(reg.bb[0], reg.bb[3], 0, r), isoV(reg.bb[2], reg.bb[3], 0, r)) - reg.top * K;
      const rv1 = Math.max(isoV(reg.bb[0], reg.bb[1], 0, r), isoV(reg.bb[2], reg.bb[1], 0, r), isoV(reg.bb[0], reg.bb[3], 0, r), isoV(reg.bb[2], reg.bb[3], 0, r));
      if (ru1 < ib[0] || ru0 > ib[2] || rv1 < ib[1] || rv0 > ib[3]) continue;
      for (const td of reg.terraces) {
        const t = td.t, z = t.z;
        // risers, bucketed by brightness
        const buckets: Path2D[] = [];
        const dz = t.dz * K;
        for (let k = 0; k < t.rings.length; k++) {
          const ring = t.rings[k], sg = td.sg[k], n = ring.length;
          let pax = rotX(ring[0][0], ring[0][1], r), pay = rotY(ring[0][0], ring[0][1], r);
          for (let i = 0; i < n; i++) {
            const q = ring[(i + 1) % n];
            const bx = rotX(q[0], q[1], r), by = rotY(q[0], q[1], r);
            const nx = (by - pay) * sg, ny = -(bx - pax) * sg;
            if (nx + ny > 0) {
              const l = Math.hypot(nx, ny) || 1;
              let b = bright(nx / l, ny / l, 0);
              if (!td.masonry) b += (hashf(i, k, z) - 0.5) * 0.16;
              const bi = (b <= 0 ? 0 : b >= 1 ? 7 : (b * 7 + 0.5) | 0) + (night && td.flood[k] ? 8 : 0);
              const p = buckets[bi] ??= new Path2D();
              const ua = (pax - pay) * 0.5, va = (pax + pay) * 0.25 - z * K, ub = (bx - by) * 0.5, vb = (bx + by) * 0.25 - z * K;
              p.moveTo(ua, va); p.lineTo(ub, vb); p.lineTo(ub, vb + dz + 0.2); p.lineTo(ua, va + dz + 0.2); p.closePath();
            }
            pax = bx; pay = by;
          }
        }
        // tops and risers share one rock tone per band (risers a shade darker), with a little
        // band-to-band variation: strata, not stripes
        const vary = (hashf(z | 0, reg.terraces.length, 7) - 0.5) * 0.16;
        const rockTop = mixc(mixc(M.earth, M.rock, 0.5 + vary), M.rockPale, Math.min(1, td.frac * 0.9 + 0.1));
        const pineTop = mixc(mixc(M.park, M.pine, 0.72 + td.frac * 0.2 + vary), M.rock, Math.max(0, td.frac - 0.72) * 2.2);
        const coverTop = reg.cover === 'pine' ? pineTop : reg.cover === 'rock' ? rockTop : mixc(rockTop, M.park, reg.hasPark ? Math.max(0, 0.75 - td.frac) : 0);
        const wallCol = td.masonry ? M.masonry : mixc(coverTop, reg.cover === 'pine' ? mixc(M.cypress, M.rockDark, Math.max(0, td.frac - 0.6) * 2) : M.cliff, reg.cover === 'pine' ? 0.38 : 0.42);
        for (let bi = 0; bi < 16; bi++) if (buckets[bi]) { ctx.fillStyle = (bi >= 8 ? shFlood : sh).lit(wallCol, bi >= 8 && !td.masonry ? ((bi & 7) / 7) * 0.55 * td.frac : (bi & 7) / 7); ctx.fill(buckets[bi]); }
        // top
        this.applyGround(ctx, base, r, z);
        const topCol = td.masonry ? M.plateau : coverTop;
        ctx.fillStyle = (night && td.masonry ? shFlood : sh).lit(topCol, night && td.masonry ? 0.34 : 1); ctx.fill(td.path, 'evenodd');
        if (reg.hasPark || reg.hasArch || reg.route || reg.roads.some(Boolean)) {
          ctx.save(); ctx.clip(td.path, 'evenodd');
          if (reg.cover === 'mixed') {
            if (reg.hasArch && !td.masonry) { ctx.globalAlpha = Math.max(0, 0.85 - td.frac * 0.9); ctx.fillStyle = sh.flat(M.scrub); ctx.fill(reg.arch, 'evenodd'); }
            if (reg.hasPark) { ctx.globalAlpha = Math.max(0, Math.min(1, 1.25 - td.frac * 1.25)); ctx.fillStyle = sh.flat(mixc(M.park, M.pine, 0.25 * td.frac)); ctx.fill(reg.park, 'evenodd'); }
          } else if (reg.cover === 'rock' && reg.hasPark && !td.masonry) { // the wooded foot of the rock only
            ctx.globalAlpha = Math.max(0, 0.5 - td.frac * 1.6); ctx.fillStyle = sh.flat(M.scrub); ctx.fill(reg.park, 'evenodd');
          }
          ctx.globalAlpha = 1;
          ctx.lineJoin = 'round';
          this.strokeRoads(ctx, sh, lod, pw, () => undefined, null, reg.roads);
          if (reg.route) this.strokeRoute(ctx, sh, pw, lod, [reg.route]);
          ctx.restore();
        }
        if (lod >= 2 && !td.masonry) this.rockFlecks(ctx, sh, t, wb, r);
        ctx.setTransform(base);
      }
    }
  }

  private rockFlecks(ctx: CanvasRenderingContext2D, sh: Shader, t: Terrace, wb: number[], r: number): void {
    const terr = this.scene.terrain, G = 7, z = t.z;
    // the tile's world bbox was computed at z = 0; lift it to this terrace
    const lift = z * K * 4;
    const x0 = Math.max(wb[0] - lift, t.bb[0]), y0 = Math.max(wb[1] - lift, t.bb[1]), x1 = Math.min(wb[2] + lift, t.bb[2]), y1 = Math.min(wb[3] + lift, t.bb[3]);
    if (x0 >= x1 || y0 >= y1) return;
    const dark = new Path2D(), light = new Path2D(), scrub = new Path2D();
    for (let gx = Math.floor(x0 / G); gx <= x1 / G; gx++) for (let gy = Math.floor(y0 / G); gy <= y1 / G; gy++) {
      const h = hashf(gx, gy, 41);
      if (h > 0.42) continue;
      const x = (gx + hashf(gx, gy, 42)) * G, y = (gy + hashf(gx, gy, 43)) * G;
      if (terr.ground(x, y) !== z) continue;
      const rr = 0.5 + hashf(gx, gy, 44) * 1.6;
      const p = h < 0.14 ? dark : h < 0.26 ? light : scrub;
      p.moveTo(x + rr, y); p.ellipse(x, y, rr, rr * 0.7, hashf(gx, gy, 45) * 3, 0, 6.2832);
    }
    ctx.fillStyle = sh.flat(M.rockDark); ctx.fill(dark);
    ctx.fillStyle = sh.flat(0xe9dcbc); ctx.fill(light);
    ctx.fillStyle = sh.flat(noise2(t.bb[0] / 50, z, 3) > 0.5 ? M.scrub : 0x8a9a62); ctx.fill(scrub);
  }
}

function inRing(x: number, y: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
