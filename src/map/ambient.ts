// Ambient life, restrained: cars on the avenues, people on the pedestrian streets, pigeons at
// Syntagma, the Lycabettus funicular, swaying trees, and the floodlight glow at night.
// Everything is seeded; with reduced motion the actors hold still.
import { M, type Palette, Shader } from './palette';
import { Species, type Scene, type TItem } from './scene';
import type { AthensMap } from './renderer';
import { alongPolyline, polylineLength } from './geom';
import { mulberry32, hashf } from './prng';
import { depth, isoU, isoV } from './projection';
import { drawTree } from './draw/buildings';
import { landmarkScale } from './landmarks';
import type { Pt } from './types';

interface Path { line: Pt[]; len: number; cls: number }
interface Car { p: number; s: number; v: number; dir: 1 | -1; col: number; lane: number; taxi: boolean }
interface Walker { p: number; s: number; v: number; dir: 1 | -1; off: number; col: number; phase: number }
interface Pigeon { x: number; y: number; hx: number; hy: number; ph: number }

const ROAD_HALF = [12, 9, 6];
const CLOTHES = [0xd94a3a, 0x3f6fa0, 0xf4f1e6, 0x2f3540, 0xe3c050, 0x4e8a5f, 0xcf6a3a, 0x8a5a9a, 0xf0a8a0];

export class Ambient {
  private roads: Path[] = [];
  private walks: Path[] = [];
  private cars: Car[] = [];
  private walkers: Walker[] = [];
  private pigeons: Pigeon[] = [];
  private flock = { t: 0, state: 0 as 0 | 1, cx: 0, cy: 0, has: false };
  private funi: { a: Pt; b: Pt } | null = null;
  private treeGrid = new Map<number, TItem[]>();
  private shaders = new Map<string, Shader>();
  private order: { d: number; fn: () => void }[] = [];

  constructor(private scene: Scene) {
    const rnd = mulberry32(4242);
    const pedestrian = /ermou|ερμού|areopagitou|αρεοπαγίτου|apostolou pavlou|αποστόλου παύλου|adrianou|αδριανού/i;
    for (const r of scene.city.roads ?? []) {
      const len = polylineLength(r[1]);
      if (r[0] <= 2 && len > 140) this.roads.push({ line: r[1], len, cls: r[0] });
      else if (r[0] === 4 && r[2] && len > 60 && pedestrian.test(r[2])) this.walks.push({ line: r[1], len, cls: 4 });
    }
    this.roads.forEach((rd, i) => {
      const n = Math.min(14, Math.floor((rd.len / (rd.cls === 2 ? 260 : 120)) * (0.6 + rnd() * 0.8)));
      for (let k = 0; k < n && this.cars.length < 420; k++) {
        const taxi = rnd() < 0.16;
        this.cars.push({ p: i, s: rnd() * rd.len, v: 7 + rnd() * 5, dir: rnd() < 0.5 ? 1 : -1, col: taxi ? M.taxi : M.car[Math.floor(rnd() * M.car.length)], lane: 0.3 + rnd() * 0.4, taxi });
      }
    });
    this.walks.forEach((w, i) => {
      const n = Math.min(60, Math.floor(w.len / 9));
      for (let k = 0; k < n && this.walkers.length < 420; k++) {
        this.walkers.push({ p: i, s: rnd() * w.len, v: 0.9 + rnd() * 0.7, dir: rnd() < 0.5 ? 1 : -1, off: (rnd() - 0.5) * 5.5, col: CLOTHES[Math.floor(rnd() * CLOTHES.length)], phase: rnd() * 6.28 });
      }
    });
    const syn = scene.landmarks.find(l => l.id === 'syntagma_sq');
    if (syn) {
      this.flock.cx = syn.x; this.flock.cy = syn.y; this.flock.has = true;
      for (let i = 0; i < 16; i++) this.pigeons.push({ x: syn.x + (rnd() - 0.5) * 30, y: syn.y + (rnd() - 0.5) * 30, hx: (rnd() - 0.5) * 34, hy: (rnd() - 0.5) * 34, ph: rnd() * 6.28 });
    }
    const f0 = scene.landmarks.find(l => l.id === 'lycabettus_funicular'), f1 = scene.landmarks.find(l => l.id === 'lycabettus_chapel');
    if (f0 && f1) this.funi = { a: [f0.x, f0.y], b: [f1.x + (f0.x - f1.x) * 0.08, f1.y + (f0.y - f1.y) * 0.08] };
    for (const t of scene.trees) {
      if (!t.live) continue;
      const key = (Math.floor(t.x / 96) + 512) * 1024 + Math.floor(t.y / 96) + 512;
      let l = this.treeGrid.get(key); if (!l) this.treeGrid.set(key, l = []); l.push(t);
    }
  }

  draw(ctx: CanvasRenderingContext2D, map: AthensMap, now: number, dtMs: number, pal: Palette): void {
    const cam = map.camera, z = cam.zoom, r = cam.rot, scene = this.scene, W = cam.w, H = cam.h;
    const dt = map.reducedMotion ? 0 : dtMs / 1000;
    const t = map.reducedMotion ? 0 : now / 1000;
    let sh = this.shaders.get(pal.name);
    if (!sh) this.shaders.set(pal.name, sh = new Shader(pal));
    const order = this.order; order.length = 0;
    const onScreen = (sx: number, sy: number, m = 30) => sx > -m && sx < W + m && sy > -m && sy < H + m;

    if (pal.flood) this.floodGlow(ctx, map);

    // advance
    for (const c of this.cars) { const rd = this.roads[c.p]; c.s += c.v * c.dir * dt; if (c.s > rd.len) c.s -= rd.len; else if (c.s < 0) c.s += rd.len; }
    for (const w of this.walkers) { const p = this.walks[w.p]; w.s += w.v * w.dir * dt; if (w.s > p.len) { w.s = p.len; w.dir = -1; } else if (w.s < 0) { w.s = 0; w.dir = 1; } }

    // live trees at street zoom
    if (z >= 3.1) {
      const c0 = cam.screenToPlane(0, 0), c1 = cam.screenToPlane(W, 0), c2 = cam.screenToPlane(0, H), c3 = cam.screenToPlane(W, H);
      const x0 = Math.min(c0[0], c1[0], c2[0], c3[0]) - 10, x1 = Math.max(c0[0], c1[0], c2[0], c3[0]) + 10, y0 = Math.min(c0[1], c1[1], c2[1], c3[1]) - 10, y1 = Math.max(c0[1], c1[1], c2[1], c3[1]) + 10;
      const ou = isoU(cam.cx, cam.cy, r), ov = isoV(cam.cx, cam.cy, 0, r);
      for (let i = Math.floor(x0 / 96); i <= Math.floor(x1 / 96); i++) for (let j = Math.floor(y0 / 96); j <= Math.floor(y1 / 96); j++) {
        const l = this.treeGrid.get((i + 512) * 1024 + j + 512);
        if (!l) continue;
        for (const tr of l) {
          const [sx, sy] = cam.worldToScreen(tr.x, tr.y, 0);
          if (!onScreen(sx, sy, 60)) continue;
          const sway = map.reducedMotion ? 0 : Math.sin(t * (0.9 + (tr.seed % 7) * 0.07) + tr.x * 0.05 + tr.y * 0.03) * (tr.sp === Species.Cypress ? 0.5 : 0.8);
          order.push({ d: depth(tr.x, tr.y, r), fn: () => {
            ctx.save(); ctx.translate(W / 2 - ou * z, H / 2 - ov * z); ctx.scale(z, z);
            drawTree(ctx, tr, r, sh!, 3, 1 / (z * map.dpr), sway);
            ctx.restore();
          } });
        }
      }
    }

    // cars
    if (z >= 1.1) {
      for (const c of this.cars) {
        const rd = this.roads[c.p];
        const [x0, y0, tx, ty] = alongPolyline(rd.line, c.s);
        const side = ROAD_HALF[rd.cls] * c.lane * c.dir; // drive on the right
        const x = x0 - ty * side, y = y0 + tx * side;
        const [sx, sy] = cam.worldToScreen(x, y, 0);
        if (!onScreen(sx, sy)) continue;
        if (scene.occludedAt(x, y, 0.5, r)) continue;
        order.push({ d: depth(x, y, r), fn: () => this.car(ctx, map, sh!, c, x, y, tx * c.dir, ty * c.dir, pal) });
      }
    }
    // pedestrians
    if (z >= 2.2) {
      for (const w of this.walkers) {
        const p = this.walks[w.p];
        const [x0, y0, tx, ty] = alongPolyline(p.line, w.s);
        const x = x0 - ty * w.off, y = y0 + tx * w.off;
        const [sx, sy] = cam.worldToScreen(x, y, scene.terrain.ground(x, y));
        if (!onScreen(sx, sy)) continue;
        if (scene.occludedAt(x, y, 1, r)) continue;
        order.push({ d: depth(x, y, r), fn: () => this.person(ctx, sh!, sx, sy, z, w.col, w.phase + t * 7, pal) });
      }
    }
    order.sort((a, b) => a.d - b.d);
    for (const o of order) o.fn();

    if (this.funi && z >= 0.5) this.funicular(ctx, map, sh, t);
    if (this.flock.has && z >= 1.8) this.birds(ctx, map, t, dt, pal);
  }

  private car(ctx: CanvasRenderingContext2D, map: AthensMap, sh: Shader, c: Car, x: number, y: number, tx: number, ty: number, pal: Palette): void {
    const cam = map.camera, L = 2.2, Wd = 0.95;
    const P = (a: number, b: number, zz: number) => cam.worldToScreen(x + tx * a - ty * b, y + ty * a + tx * b, zz);
    const quad = (a0: number, a1: number, hw: number, zz: number) => {
      const p = [P(a0, -hw, zz), P(a1, -hw, zz), P(a1, hw, zz), P(a0, hw, zz)];
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath();
    };
    quad(-L - 0.2, L + 0.2, Wd + 0.2, 0); ctx.fillStyle = 'rgba(30,25,45,0.28)'; ctx.fill();
    // body: sweep the footprint upwards for a cheap extrusion
    ctx.fillStyle = sh.lit(c.col, 0.35);
    for (const zz of [0.25, 0.55, 0.85]) { quad(-L, L, Wd, zz); ctx.fill(); }
    quad(-L, L, Wd, 1.0); ctx.fillStyle = sh.lit(c.col, 0.95); ctx.fill();
    quad(-L * 0.55, L * 0.35, Wd * 0.9, 1.25); ctx.fillStyle = sh.lit(0x2f3b48, 0.5); ctx.fill();
    quad(-L * 0.5, L * 0.28, Wd * 0.86, 1.55); ctx.fillStyle = sh.lit(c.col, 1); ctx.fill();
    if (c.taxi) { quad(-0.35, 0.15, 0.3, 1.75); ctx.fillStyle = pal.night ? '#fff3b0' : '#ffffff'; ctx.fill(); }
    if (pal.night) {
      const h = P(L, 0, 0.6), g = P(L + 5, 0, 0);
      const gr = ctx.createRadialGradient(g[0], g[1], 0, g[0], g[1], 7 * cam.zoom * 0.6);
      gr.addColorStop(0, 'rgba(255,240,190,0.5)'); gr.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(g[0], g[1], 7 * cam.zoom * 0.6, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(h[0], h[1], Math.max(1, cam.zoom * 0.35), 0, 6.2832); ctx.fill();
      const tl = P(-L, 0, 0.6); ctx.fillStyle = '#ff4a3a'; ctx.beginPath(); ctx.arc(tl[0], tl[1], Math.max(0.8, cam.zoom * 0.3), 0, 6.2832); ctx.fill();
    }
  }

  private person(ctx: CanvasRenderingContext2D, sh: Shader, sx: number, sy: number, z: number, col: number, phase: number, pal: Palette): void {
    const h = 1.75 * 0.62 * z, w = Math.max(1, 0.26 * z), bob = Math.sin(phase) * 0.04 * z;
    ctx.fillStyle = 'rgba(30,25,45,0.25)'; ctx.beginPath(); ctx.ellipse(sx + w, sy, w * 1.4, w * 0.6, 0, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = sh.lit(0x3a3f4a, 0.6); ctx.lineWidth = Math.max(0.8, w * 0.5);
    const leg = Math.sin(phase) * w * 0.7;
    ctx.beginPath(); ctx.moveTo(sx, sy - h * 0.45); ctx.lineTo(sx - leg, sy); ctx.moveTo(sx, sy - h * 0.45); ctx.lineTo(sx + leg, sy); ctx.stroke();
    ctx.fillStyle = sh.lit(col, 0.85); ctx.fillRect(sx - w * 0.6, sy - h * 0.86 + bob, w * 1.2, h * 0.45);
    ctx.fillStyle = sh.lit(pal.night ? 0xd9b08a : 0xe8c4a0, 0.9); ctx.beginPath(); ctx.arc(sx, sy - h * 0.94 + bob, w * 0.55, 0, 6.2832); ctx.fill();
  }

  private funicular(ctx: CanvasRenderingContext2D, map: AthensMap, sh: Shader, t: number): void {
    const f = this.funi!, cam = map.camera, terr = this.scene.terrain;
    const at = (u: number): [number, number] => { const x = f.a[0] + (f.b[0] - f.a[0]) * u, y = f.a[1] + (f.b[1] - f.a[1]) * u; return cam.worldToScreen(x, y, terr.height(x, y) + 1.2); };
    ctx.strokeStyle = map.palette === 'night' ? 'rgba(255,220,160,0.55)' : 'rgba(90,80,70,0.55)'; ctx.lineWidth = Math.max(1, cam.zoom * 0.5);
    ctx.setLineDash([Math.max(2, cam.zoom * 1.2), Math.max(2, cam.zoom * 1.2)]);
    ctx.beginPath(); for (let i = 0; i <= 16; i++) { const p = at(i / 16); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.stroke(); ctx.setLineDash([]);
    // three minutes up, a pause, three minutes down (sped up 6x)
    const cyc = (t / 60) % 1, u = cyc < 0.42 ? cyc / 0.42 : cyc < 0.5 ? 1 : cyc < 0.92 ? 1 - (cyc - 0.5) / 0.42 : 0;
    const e = u * u * (3 - 2 * u);
    for (const d of [0, 0.03]) {
      const p = at(Math.min(1, Math.max(0, e - d))), s = Math.max(2.5, cam.zoom * 2.4);
      ctx.fillStyle = sh.lit(0xc23b2e, 0.9); ctx.fillRect(p[0] - s, p[1] - s * 0.9, s * 2, s * 1.1);
      ctx.fillStyle = sh.pal.night ? '#ffe6a8' : sh.lit(0xdfe8ea, 0.9); ctx.fillRect(p[0] - s * 0.8, p[1] - s * 0.72, s * 1.6, s * 0.42);
    }
  }

  private birds(ctx: CanvasRenderingContext2D, map: AthensMap, t: number, dt: number, pal: Palette): void {
    const fl = this.flock, cam = map.camera;
    fl.t += dt;
    // on the ground for a while, then a lap in the air
    if (fl.state === 0 && fl.t > 9) { fl.state = 1; fl.t = 0; } else if (fl.state === 1 && fl.t > 7) { fl.state = 0; fl.t = 0; }
    const air = fl.state === 1 ? Math.sin(Math.min(1, fl.t / 7) * Math.PI) : 0;
    ctx.strokeStyle = pal.night ? 'rgba(200,205,220,0.8)' : 'rgba(86,92,108,0.9)'; ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(1, cam.zoom * 0.14); ctx.lineCap = 'round';
    for (let i = 0; i < this.pigeons.length; i++) {
      const p = this.pigeons[i];
      const ang = fl.t * 0.9 + p.ph, rad = 26 * air;
      const x = fl.cx + p.hx * (1 - air * 0.6) + Math.cos(ang) * rad, y = fl.cy + p.hy * (1 - air * 0.6) + Math.sin(ang) * rad * 0.7;
      const zz = air * (10 + (i % 5) * 1.5);
      const hop = air === 0 ? Math.max(0, Math.sin(t * 5 + p.ph)) * 0.12 : 0;
      const [sx, sy] = cam.worldToScreen(x + (air === 0 ? Math.sin(t * 0.4 + p.ph) * 1.5 : 0), y, zz + hop);
      const s = cam.zoom * 0.42;
      if (air < 0.05) { ctx.beginPath(); ctx.ellipse(sx, sy - s * 0.4, s * 0.7, s * 0.45, 0, 0, 6.2832); ctx.fill(); }
      else { const flap = Math.sin(t * 16 + p.ph) * s * 0.9; ctx.beginPath(); ctx.moveTo(sx - s * 1.5, sy - flap); ctx.lineTo(sx, sy); ctx.lineTo(sx + s * 1.5, sy - flap); ctx.stroke(); }
    }
    ctx.lineCap = 'butt';
  }

  /** Warm halos around the floodlit monuments. */
  private floodGlow(ctx: CanvasRenderingContext2D, map: AthensMap): void {
    const cam = map.camera, z = cam.zoom;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const glow = (x: number, y: number, zz: number, rad: number, a: number) => {
      const [sx, sy] = cam.worldToScreen(x, y, zz);
      const R = rad * z;
      if (sx < -R || sx > cam.w + R || sy < -R || sy > cam.h + R) return;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
      g.addColorStop(0, `rgba(255,196,110,${a})`); g.addColorStop(0.5, `rgba(255,170,80,${a * 0.35})`); g.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(sx, sy, R, R * 0.62, 0, 0, 6.2832); ctx.fill();
    };
    const acro = this.scene.city.hills?.find(h => h.id === 'acropolis');
    if (acro) glow(acro.peak[0], acro.peak[1], this.scene.terrain.ground(acro.peak[0], acro.peak[1]) * 0.6, 300, 0.2);
    for (const L of this.scene.landmarks) {
      if (!L.flood) continue;
      const s = landmarkScale(L.tier, z);
      glow(L.x, L.y, L.z0 + L.h * 0.4 * s, L.r * 1.7 * s, 0.26);
    }
    ctx.restore();
    void hashf;
  }
}
