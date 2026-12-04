// Static city tiles: the whole scene is baked into offscreen canvases per (rotation, palette,
// zoom band) and blitted each frame, so a frame costs a handful of drawImage calls.
import { K, isoInverse, rotX, rotY } from './projection';
import { Shader, type Palette } from './palette';
import { Scene, T_BUILDING, T_LANDMARK, T_TREE, type RotIndex } from './scene';
import { Ground } from './draw/ground';
import { drawBuilding, drawBuildingFar, drawTree } from './draw/buildings';
import { M } from './palette';
import { Species } from './scene';
import { isoU, isoV } from './projection';
import { Kit } from './draw/kit';
import { drawLandmark, landmarkScale } from './landmarks';
import { convexHull } from './geom';
import type { Pt } from './types';

export const TILE = 512;

export function lodFor(zoomCss: number): number {
  return zoomCss < 0.55 ? 0 : zoomCss < 1.45 ? 1 : zoomCss < 3.1 ? 2 : 3;
}

export class TileRenderer {
  ground: Ground;
  private kit = new Kit();
  private shaders = new Map<string, [Shader, Shader]>();
  private scratch: number[] = [];
  private scratch2: number[] = [];

  constructor(public scene: Scene) { this.ground = new Ground(scene); }

  shader(pal: Palette): [Shader, Shader] {
    let s = this.shaders.get(pal.name);
    if (!s) this.shaders.set(pal.name, s = [new Shader(pal), new Shader(pal, pal.flood)]);
    return s;
  }

  /** Paint one tile. `bz` = device pixels per iso unit for this band. */
  render(ctx: CanvasRenderingContext2D, r: number, pal: Palette, bz: number, dpr: number, tx: number, ty: number): void {
    const [sh, shFlood] = this.shader(pal);
    const scene = this.scene;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, TILE, TILE);
    ctx.setTransform(bz, 0, 0, bz, -tx * TILE, -ty * TILE);
    const px = 1 / bz, zoomCss = bz / dpr, lod = lodFor(zoomCss);
    const u0 = (tx * TILE) / bz, v0 = (ty * TILE) / bz, u1 = u0 + TILE / bz, v1 = v0 + TILE / bz;
    const ib = [u0, v0, u1, v1];
    // world bbox of the tile on the ground plane
    const cs = [isoInverse(u0, v0, 0, r), isoInverse(u1, v0, 0, r), isoInverse(u0, v1, 0, r), isoInverse(u1, v1, 0, r)];
    const wb = [Math.min(cs[0][0], cs[1][0], cs[2][0], cs[3][0]) - 30, Math.min(cs[0][1], cs[1][1], cs[2][1], cs[3][1]) - 30,
      Math.max(cs[0][0], cs[1][0], cs[2][0], cs[3][0]) + 30, Math.max(cs[0][1], cs[1][1], cs[2][1], cs[3][1]) + 30];

    this.ground.drawFlat(ctx, r, sh, lod, zoomCss, px, wb);

    const ix = scene.index(r);
    const items = ix.query(u0, v0, u1, v1, this.scratch);
    items.sort((a, b) => ix.depth[a] - ix.depth[b]);

    const far = lod === 1 && zoomCss < 1.2;
    if (lod >= 1 && !far) this.shadows(ctx, r, sh, ix, u0, v0, u1, v1, lod);
    const treePaths: (Path2D | undefined)[] = [];

    const paint = (stage: number) => {
      for (const i of items) {
        if (ix.flag[i] === 2) continue;
        if ((ix.flag[i] === 1) !== (stage === 1)) continue;
        const ty_ = ix.type[i], ref = ix.ref[i];
        if (ty_ === T_BUILDING) { if (far) drawBuildingFar(ctx, scene.buildings[ref], r, sh); else if (lod >= 1) drawBuilding(ctx, scene.buildings[ref], r, sh, lod, px); }
        else if (ty_ === T_TREE && far) {
          const t = scene.trees[ref];
          if (!(t.seed & 1) && zoomCss < 0.6) continue;
          const p = treePaths[t.sp] ??= new Path2D();
          const u = isoU(t.x, t.y, r), v = isoV(t.x, t.y, t.z0 + t.size + 1.5, r), rr = t.sp === Species.Cypress ? t.size * 0.8 : t.size * 0.85;
          p.moveTo(u + rr, v); p.arc(u, v, rr, 0, 6.2832);
        }
        else if (ty_ === T_TREE) { const t = scene.trees[ref]; if (lod >= 1 && (lod >= 2 || (t.seed & 1)) && !(lod >= 3 && t.live)) drawTree(ctx, t, r, sh, lod, px); }
        else if (ty_ === T_LANDMARK) {
          const L = scene.landmarks[ref];
          this.kit.begin(ctx, L.flood ? shFlood : sh, r, px, lod);
          drawLandmark(this.kit, L, scene, landmarkScale(L.tier, zoomCss));
        }
      }
    };
    paint(1);
    this.ground.drawTerraces(ctx, r, sh, shFlood, lod, px, ib, wb);
    paint(0);
    if (far) {
      const cols = [M.orange, M.pine, M.cypress, M.olive, M.plane];
      for (let i = 0; i < 5; i++) if (treePaths[i]) { ctx.fillStyle = sh.lit(cols[i], 0.66); ctx.fill(treePaths[i]!); }
    }
  }

  private shadows(ctx: CanvasRenderingContext2D, r: number, sh: Shader, ix: RotIndex, u0: number, v0: number, u1: number, v1: number, lod: number): void {
    const scene = this.scene, len = sh.pal.shadowLen;
    const m = 70 * len + 10;
    const items = ix.query(u0 - m, v0 - m, u1 + m, v1 + m, this.scratch2);
    // shadow direction: rotated-space (0.385, -0.923) brought back to world
    const inv = (4 - r) % 4;
    const sx = rotX(0.385, -0.923, inv) * len, sy = rotY(0.385, -0.923, inv) * len;
    const path = new Path2D();
    const pts: Pt[] = [];
    for (const i of items) {
      const ty_ = ix.type[i];
      if (ty_ === T_BUILDING) {
        const b = scene.buildings[ix.ref[i]];
        if (b.z0 > 0) continue;
        const h = Math.min(b.h, 60);
        pts.length = 0;
        for (const p of b.ring) { pts.push(p, [p[0] + sx * h, p[1] + sy * h]); }
        const hull = b.ring.length <= 12 ? convexHull(pts) : pts.filter((_, k) => k & 1);
        if (hull.length < 3) continue;
        path.moveTo(hull[0][0], hull[0][1]);
        for (let k = 1; k < hull.length; k++) path.lineTo(hull[k][0], hull[k][1]);
        path.closePath();
      } else if (ty_ === T_TREE && lod >= 2) {
        const t = scene.trees[ix.ref[i]];
        if (t.z0 > 0) continue;
        const hh = t.size + 2.5;
        const x = t.x + sx * hh, y = t.y + sy * hh;
        path.moveTo(x + t.size, y); path.ellipse(x, y, t.size * 0.9, t.size * 0.9, 0, 0, 6.2832);
      }
    }
    const base = ctx.getTransform();
    const c = [1, 0, -1, 0][r], s = [0, 1, 0, -1][r];
    ctx.transform(0.5 * (c - s), 0.25 * (c + s), -0.5 * (s + c), 0.25 * (c - s), 0, 0);
    ctx.fillStyle = sh.pal.shadowCss; ctx.fill(path, 'nonzero');
    ctx.setTransform(base);
  }
}

export interface Tile { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; key: string; band: number; tx: number; ty: number; used: number; born: number }

export class TileCache {
  private tiles = new Map<string, Tile>();
  private pool: Tile[] = [];
  max = 200;
  frame = 0;
  pending = 0;
  lastRenderMs = 0;

  constructor(private renderer: TileRenderer) {}

  static bandFor(dz: number): number { return Math.ceil(Math.log2(dz) * 2 - 1e-6); }
  static bandZoom(band: number): number { return Math.pow(2, band / 2); }

  get(r: number, pal: string, band: number, tx: number, ty: number): Tile | undefined {
    const t = this.tiles.get(`${r}|${pal}|${band}|${tx}|${ty}`);
    if (t) t.used = this.frame;
    return t;
  }

  make(r: number, pal: Palette, band: number, tx: number, ty: number, dpr: number, now: number): Tile {
    const key = `${r}|${pal.name}|${band}|${tx}|${ty}`;
    let t = this.pool.pop();
    if (!t) {
      const canvas = document.createElement('canvas');
      canvas.width = TILE; canvas.height = TILE;
      t = { canvas, ctx: canvas.getContext('2d')!, key, band, tx, ty, used: 0, born: 0 };
    }
    t.key = key; t.band = band; t.tx = tx; t.ty = ty; t.used = this.frame; t.born = now;
    const t0 = performance.now();
    this.renderer.render(t.ctx, r, pal, TileCache.bandZoom(band), dpr, tx, ty);
    this.lastRenderMs = performance.now() - t0;
    this.tiles.set(key, t);
    if (this.tiles.size > this.max) this.evict();
    return t;
  }

  private evict(): void {
    const all = [...this.tiles.values()].sort((a, b) => a.used - b.used);
    const drop = all.slice(0, Math.max(1, this.tiles.size - this.max + 12));
    for (const t of drop) { if (t.used >= this.frame - 1) continue; this.tiles.delete(t.key); this.pool.push(t); }
  }

  clear(): void { for (const t of this.tiles.values()) this.pool.push(t); this.tiles.clear(); }
  get size(): number { return this.tiles.size; }
}
