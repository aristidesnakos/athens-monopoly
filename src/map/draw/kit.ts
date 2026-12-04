// A small isometric solid-drawing kit for the bespoke landmarks.
// Geometry is authored in a local frame: a = along the landmark's long axis, b = 90 degrees
// clockwise from it, c = up. Primitives are queued and painted back to front.
import { K, rotX, rotY } from '../projection';
import type { Shader } from '../palette';
import { convexHull } from '../geom';

/** Brightness (0..1) for a unit normal given in view-rotated space. Light from the upper left. */
export function bright(nx: number, ny: number, nz: number): number {
  const d = (-0.25 * nx + 0.6 * ny + nz) / 1.193;
  const t = d > 0 ? 0.18 + 0.98 * d : 0.18 + 0.3 * d;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

type Draw = () => void;
interface Queued { layer: number; depth: number; fn: Draw }

export class Face {
  constructor(private k: Kit, private a0: number, private b0: number, private a1: number, private b1: number, public b: number, public len: number) {}
  private path(t0: number, t1: number, z0: number, z1: number): void {
    const { k } = this, ctx = k.ctx;
    const ax = this.a0 + (this.a1 - this.a0) * t0, bx = this.b0 + (this.b1 - this.b0) * t0;
    const cx = this.a0 + (this.a1 - this.a0) * t1, dx = this.b0 + (this.b1 - this.b0) * t1;
    ctx.moveTo(k.U(ax, bx), k.V(ax, bx, z0)); ctx.lineTo(k.U(cx, dx), k.V(cx, dx, z0));
    ctx.lineTo(k.U(cx, dx), k.V(cx, dx, z1)); ctx.lineTo(k.U(ax, bx), k.V(ax, bx, z1)); ctx.closePath();
  }
  /** Rectangle on the face: t along (0..1), z in local metres. `db` shifts brightness. */
  rect(t0: number, t1: number, z0: number, z1: number, col: number, db = 0): this {
    const ctx = this.k.ctx;
    ctx.beginPath(); this.path(t0, t1, z0, z1);
    ctx.fillStyle = this.k.sh.lit(col, this.b + db); ctx.fill();
    return this;
  }
  /** Rectangle in metres from the face start. */
  rectM(m0: number, m1: number, z0: number, z1: number, col: number, db = 0): this {
    return this.rect(m0 / this.len, m1 / this.len, z0, z1, col, db);
  }
  /** Emissive (unlit) rectangle, e.g. a lit window. */
  glow(t0: number, t1: number, z0: number, z1: number, css: string): this {
    const ctx = this.k.ctx;
    ctx.beginPath(); this.path(t0, t1, z0, z1); ctx.fillStyle = css; ctx.fill();
    return this;
  }
  /** Repeated bays of rectangles. */
  bays(n: number, w: number, z0: number, z1: number, col: number, db = 0, t0 = 0, t1 = 1): this {
    const ctx = this.k.ctx;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const c = t0 + ((i + 0.5) / n) * (t1 - t0), hw = (w / this.len) / 2;
      this.path(c - hw, c + hw, z0, z1);
    }
    ctx.fillStyle = this.k.sh.lit(col, this.b + db); ctx.fill();
    return this;
  }
  /** Arched opening (round head) as a polygon. */
  arch(tc: number, w: number, z0: number, z1: number, col: number, db = 0): this {
    const { k } = this, ctx = k.ctx, hw = w / this.len / 2, r = w / 2;
    const P = (t: number, z: number): [number, number] => {
      const a = this.a0 + (this.a1 - this.a0) * t, b = this.b0 + (this.b1 - this.b0) * t;
      return [k.U(a, b), k.V(a, b, z)];
    };
    ctx.beginPath();
    let p = P(tc - hw, z0); ctx.moveTo(p[0], p[1]);
    p = P(tc - hw, z1 - r); ctx.lineTo(p[0], p[1]);
    for (let i = 1; i < 6; i++) { const an = Math.PI * (1 - i / 6); p = P(tc + (Math.cos(an) * hw), z1 - r + Math.sin(an) * r); ctx.lineTo(p[0], p[1]); }
    p = P(tc + hw, z1 - r); ctx.lineTo(p[0], p[1]);
    p = P(tc + hw, z0); ctx.lineTo(p[0], p[1]); ctx.closePath();
    ctx.fillStyle = k.sh.lit(col, this.b + db); ctx.fill();
    return this;
  }
  /** Horizontal line across the face at height z. */
  hline(z: number, col: number, w: number, db = 0, t0 = 0, t1 = 1): this {
    return this.rect(t0, t1, z - w / 2, z + w / 2, col, db);
  }
}

export class Kit {
  ctx!: CanvasRenderingContext2D;
  sh!: Shader;
  r = 0;          // view rotation 0..3
  px = 1;         // one device pixel in iso units
  lod = 3;
  night = false;
  private q: Queued[] = [];
  // frame
  private orx = 0; private ory = 0; oz = 0; s = 1;
  private arx = 1; private ary = 0; private brx = 0; private bry = 1;

  begin(ctx: CanvasRenderingContext2D, sh: Shader, r: number, px: number, lod: number): void {
    this.ctx = ctx; this.sh = sh; this.r = r; this.px = px; this.lod = lod; this.night = sh.pal.night; this.q.length = 0;
  }

  /** Local frame at world (x, y, z), long axis `rotDeg` clockwise from north, uniform scale. */
  frame(x: number, y: number, z: number, rotDeg: number, scale = 1): void {
    const th = (rotDeg * Math.PI) / 180;
    const ax = Math.sin(th), ay = -Math.cos(th), bx = Math.cos(th), by = Math.sin(th);
    const r = this.r;
    this.orx = rotX(x, y, r); this.ory = rotY(x, y, r); this.oz = z; this.s = scale;
    this.arx = rotX(ax, ay, r); this.ary = rotY(ax, ay, r);
    this.brx = rotX(bx, by, r); this.bry = rotY(bx, by, r);
  }

  RX(a: number, b: number): number { return this.orx + this.s * (a * this.arx + b * this.brx); }
  RY(a: number, b: number): number { return this.ory + this.s * (a * this.ary + b * this.bry); }
  U(a: number, b: number): number { return (this.RX(a, b) - this.RY(a, b)) * 0.5; }
  V(a: number, b: number, c: number): number { return (this.RX(a, b) + this.RY(a, b)) * 0.25 - (this.oz + this.s * c) * K; }
  D(a: number, b: number): number { return this.RX(a, b) + this.RY(a, b); }
  /** Brightness for a local-frame normal. */
  B(na: number, nb: number, nc: number): number {
    const nx = na * this.arx + nb * this.brx, ny = na * this.ary + nb * this.bry;
    const l = Math.hypot(nx, ny, nc) || 1;
    return bright(nx / l, ny / l, nc / l);
  }
  /** True if a local horizontal direction faces the viewer. */
  facing(na: number, nb: number): boolean {
    return na * (this.arx + this.ary) + nb * (this.brx + this.bry) > 1e-6;
  }

  add(layer: number, a: number, b: number, fn: Draw, bias = 0): void {
    this.q.push({ layer, depth: this.D(a, b) + bias, fn });
  }
  flush(): void {
    this.q.sort((m, n) => m.layer - n.layer || m.depth - n.depth);
    for (const it of this.q) it.fn();
    this.q.length = 0;
  }

  // ---- immediate primitives -------------------------------------------------------------

  /** Planar polygon from flat [a, b, c, ...]; brightness from its normal unless given. */
  poly(p: number[], col: number, b?: number, emissive?: string): void {
    const ctx = this.ctx;
    if (b === undefined) {
      // Newell normal in local frame
      let na = 0, nb = 0, nc = 0;
      for (let i = 0; i < p.length; i += 3) {
        const j = (i + 3) % p.length;
        na += (p[i + 1] - p[j + 1]) * (p[i + 2] + p[j + 2]);
        nb += (p[i + 2] - p[j + 2]) * (p[i] + p[j]);
        nc += (p[i] - p[j]) * (p[i + 1] + p[j + 1]);
      }
      if (nc < 0) { na = -na; nb = -nb; nc = -nc; }
      else if (nc === 0 && !this.facing(na, nb)) { na = -na; nb = -nb; }
      b = this.B(na, nb, nc);
    }
    ctx.beginPath();
    ctx.moveTo(this.U(p[0], p[1]), this.V(p[0], p[1], p[2]));
    for (let i = 3; i < p.length; i += 3) ctx.lineTo(this.U(p[i], p[i + 1]), this.V(p[i], p[i + 1], p[i + 2]));
    ctx.closePath();
    ctx.fillStyle = emissive ?? this.sh.lit(col, b);
    ctx.fill();
  }

  line(a0: number, b0: number, c0: number, a1: number, b1: number, c1: number, css: string, w: number): void {
    const ctx = this.ctx;
    ctx.beginPath(); ctx.moveTo(this.U(a0, b0), this.V(a0, b0, c0)); ctx.lineTo(this.U(a1, b1), this.V(a1, b1, c1));
    ctx.strokeStyle = css; ctx.lineWidth = Math.max(w * this.s, this.px * 0.8); ctx.stroke();
  }

  /** A visible vertical face from (a0,b0) to (a1,b1) with outward normal (na, nb), or null. */
  face(a0: number, b0: number, a1: number, b1: number, na: number, nb: number): Face | null {
    if (!this.facing(na, nb)) return null;
    return new Face(this, a0, b0, a1, b1, this.B(na, nb, 0), Math.hypot(a1 - a0, b1 - b0));
  }

  /** The (up to two) visible faces of an axis-aligned local box, far one first. */
  boxFaces(a0: number, b0: number, a1: number, b1: number): Face[] {
    const out: Face[] = [];
    const cands: [number, number, number, number, number, number][] = [
      [a0, b0, a1, b0, 0, -1], [a1, b0, a1, b1, 1, 0], [a1, b1, a0, b1, 0, 1], [a0, b1, a0, b0, -1, 0],
    ];
    for (const c of cands) { const f = this.face(c[0], c[1], c[2], c[3], c[4], c[5]); if (f) out.push(f); }
    return out;
  }

  /** Immediate extruded polygon: ring = [[a, b], ...]. */
  prismNow(ring: number[][], z0: number, z1: number, col: number, topCol = col, topB?: number): void {
    const n = ring.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const p = ring[i], q = ring[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    const sg = area >= 0 ? 1 : -1;
    const faces: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n];
      const na = (q[1] - p[1]) * sg, nb = -(q[0] - p[0]) * sg;
      if (this.facing(na, nb)) faces.push([i, this.D((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), this.B(na, nb, 0)]);
    }
    faces.sort((x, y) => x[1] - y[1]);
    const ctx = this.ctx;
    for (const f of faces) {
      const p = ring[f[0]], q = ring[(f[0] + 1) % n];
      ctx.beginPath();
      ctx.moveTo(this.U(p[0], p[1]), this.V(p[0], p[1], z0)); ctx.lineTo(this.U(q[0], q[1]), this.V(q[0], q[1], z0));
      ctx.lineTo(this.U(q[0], q[1]), this.V(q[0], q[1], z1)); ctx.lineTo(this.U(p[0], p[1]), this.V(p[0], p[1], z1));
      ctx.closePath(); ctx.fillStyle = this.sh.lit(col, f[2]); ctx.fill();
    }
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const p = ring[i]; const u = this.U(p[0], p[1]), v = this.V(p[0], p[1], z1); if (i) ctx.lineTo(u, v); else ctx.moveTo(u, v); }
    ctx.closePath(); ctx.fillStyle = this.sh.lit(topCol, topB ?? 1); ctx.fill();
  }

  boxNow(a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, col: number, topCol = col): void {
    this.prismNow([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], z0, z1, col, topCol);
  }

  /** Gable roof, ridge along a. `endCol` paints the pediment triangles. */
  gableNow(a0: number, b0: number, a1: number, b1: number, z0: number, rise: number, col: number, endCol = col): void {
    const bm = (b0 + b1) / 2, zr = z0 + rise;
    const parts: [number, number[], number][] = [
      [this.D((a0 + a1) / 2, b0), [a0, b0, z0, a1, b0, z0, a1, bm, zr, a0, bm, zr], col],
      [this.D((a0 + a1) / 2, b1), [a0, b1, z0, a1, b1, z0, a1, bm, zr, a0, bm, zr], col],
    ];
    if (this.facing(-1, 0)) parts.push([this.D(a0, bm) + 0.01, [a0, b0, z0, a0, b1, z0, a0, bm, zr], endCol]);
    if (this.facing(1, 0)) parts.push([this.D(a1, bm) + 0.01, [a1, b0, z0, a1, b1, z0, a1, bm, zr], endCol]);
    parts.sort((x, y) => x[0] - y[0]);
    for (const p of parts) this.poly(p[1], p[2]);
  }

  /** Gable roof with the ridge along b (pediments face +/- b). */
  gableBNow(a0: number, b0: number, a1: number, b1: number, z0: number, rise: number, col: number, endCol = col): void {
    const am = (a0 + a1) / 2, zr = z0 + rise;
    const parts: [number, number[], number][] = [
      [this.D(a0, (b0 + b1) / 2), [a0, b0, z0, a0, b1, z0, am, b1, zr, am, b0, zr], col],
      [this.D(a1, (b0 + b1) / 2), [a1, b0, z0, a1, b1, z0, am, b1, zr, am, b0, zr], col],
    ];
    if (this.facing(0, -1)) parts.push([this.D(am, b0) + 0.01, [a0, b0, z0, a1, b0, z0, am, b0, zr], endCol]);
    if (this.facing(0, 1)) parts.push([this.D(am, b1) + 0.01, [a0, b1, z0, a1, b1, z0, am, b1, zr], endCol]);
    parts.sort((x, y) => x[0] - y[0]);
    for (const p of parts) this.poly(p[1], p[2]);
  }
  gableB(a0: number, b0: number, a1: number, b1: number, z0: number, rise: number, col: number, endCol = col, layer = 0, bias = 0): void {
    this.add(layer, (a0 + a1) / 2, (b0 + b1) / 2, () => this.gableBNow(a0, b0, a1, b1, z0, rise, col, endCol), bias);
  }

  /** Hip roof, ridge along a. */
  hipNow(a0: number, b0: number, a1: number, b1: number, z0: number, rise: number, col: number): void {
    const bm = (b0 + b1) / 2, zr = z0 + rise, hw = Math.abs(b1 - b0) / 2;
    const inset = Math.min(hw, Math.abs(a1 - a0) / 2 - 0.01);
    const r0 = a0 + inset, r1 = a1 - inset;
    const parts: [number, number[]][] = [
      [this.D((a0 + a1) / 2, b0), [a0, b0, z0, a1, b0, z0, r1, bm, zr, r0, bm, zr]],
      [this.D((a0 + a1) / 2, b1), [a0, b1, z0, a1, b1, z0, r1, bm, zr, r0, bm, zr]],
      [this.D(a0, bm), [a0, b0, z0, a0, b1, z0, r0, bm, zr]],
      [this.D(a1, bm), [a1, b0, z0, a1, b1, z0, r1, bm, zr]],
    ];
    parts.sort((x, y) => x[0] - y[0]);
    for (const p of parts) this.poly(p[1], col);
  }

  /** Vertical cylinder (column, drum). */
  columnNow(a: number, b: number, z0: number, h: number, rad: number, col: number, cap = true): void {
    const ctx = this.ctx, u = this.U(a, b), v0 = this.V(a, b, z0), v1 = this.V(a, b, z0 + h);
    const w = rad * this.s * 0.7071, e = rad * this.s * 0.3536;
    if (w * 2 < this.px * 1.7) {
      ctx.beginPath(); ctx.moveTo(u, v0); ctx.lineTo(u, v1);
      ctx.strokeStyle = this.sh.lit(col, 0.62); ctx.lineWidth = Math.max(w * 2, this.px); ctx.stroke();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(u - w, v1); ctx.lineTo(u - w, v0); ctx.ellipse(u, v0, w, e, 0, Math.PI, 0, true); ctx.lineTo(u + w, v1); ctx.closePath();
    ctx.fillStyle = this.sh.lit(col, 0.28); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(u - w, v1); ctx.lineTo(u - w, v0); ctx.ellipse(u, v0, w, e, 0, Math.PI, Math.PI * 0.42, true); ctx.lineTo(u + w * 0.25, v1); ctx.closePath();
    ctx.fillStyle = this.sh.lit(col, 0.78); ctx.fill();
    if (cap) { ctx.beginPath(); ctx.ellipse(u, v1, w, e, 0, 0, Math.PI * 2); ctx.fillStyle = this.sh.lit(col, 1); ctx.fill(); }
  }

  /** Dome (hemisphere-ish) sitting at z0. `tall` stretches it vertically. */
  domeNow(a: number, b: number, z0: number, rad: number, col: number, tall = 1): void {
    const ctx = this.ctx, u = this.U(a, b), v = this.V(a, b, z0);
    const w = rad * this.s * 0.7071, e = rad * this.s * 0.3536, hh = rad * this.s * K * 1.12 * tall;
    ctx.beginPath();
    ctx.moveTo(u - w, v); ctx.bezierCurveTo(u - w, v - hh * 0.75, u - w * 0.55, v - hh, u, v - hh);
    ctx.bezierCurveTo(u + w * 0.55, v - hh, u + w, v - hh * 0.75, u + w, v);
    ctx.ellipse(u, v, w, e, 0, 0, Math.PI); ctx.closePath();
    ctx.fillStyle = this.sh.lit(col, 0.82); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(u + w * 0.2, v - hh * 0.99); ctx.bezierCurveTo(u + w * 0.62, v - hh * 0.95, u + w, v - hh * 0.72, u + w, v);
    ctx.ellipse(u, v, w, e, 0, 0, Math.PI * 0.42); ctx.bezierCurveTo(u + w * 0.55, v - hh * 0.2, u + w * 0.45, v - hh * 0.7, u + w * 0.2, v - hh * 0.99);
    ctx.closePath(); ctx.fillStyle = this.sh.lit(col, 0.3); ctx.fill();
  }

  /** Cone on a circular base. */
  coneNow(a: number, b: number, z0: number, rad: number, h: number, col: number): void {
    const ctx = this.ctx, u = this.U(a, b), v = this.V(a, b, z0), vt = this.V(a, b, z0 + h);
    const w = rad * this.s * 0.7071, e = rad * this.s * 0.3536;
    ctx.beginPath(); ctx.moveTo(u - w, v); ctx.lineTo(u, vt); ctx.lineTo(u + w, v); ctx.ellipse(u, v, w, e, 0, 0, Math.PI); ctx.closePath();
    ctx.fillStyle = this.sh.lit(col, 0.8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(u + w * 0.15, v + e); ctx.lineTo(u, vt); ctx.lineTo(u + w, v); ctx.ellipse(u, v, w, e, 0, 0, Math.PI * 0.45); ctx.closePath();
    ctx.fillStyle = this.sh.lit(col, 0.3); ctx.fill();
  }

  /** Flat ellipse on a horizontal plane (plazas, pools, orchestra floors). */
  discNow(a: number, b: number, z: number, rad: number, col: number, bb = 1, css?: string): void {
    const ctx = this.ctx;
    ctx.beginPath(); ctx.ellipse(this.U(a, b), this.V(a, b, z), rad * this.s * 0.7071, rad * this.s * 0.3536, 0, 0, Math.PI * 2);
    ctx.fillStyle = css ?? this.sh.lit(col, bb); ctx.fill();
  }

  /** Ground shadow of a local box of height h, drawn before everything else in the landmark. */
  shadowBox(a0: number, b0: number, a1: number, b1: number, h: number, z = 0.03): void {
    if (this.night) return;
    this.q.push({ layer: -2, depth: 0, fn: () => {
      // shadow direction is fixed in view space; bring it into the local frame
      const len = this.sh.pal.shadowLen * h, vx = 0.385 * len, vy = -0.923 * len;
      const da = vx * this.arx + vy * this.ary, db = vx * this.brx + vy * this.bry;
      const pts: [number, number][] = [];
      for (const [a, b] of [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]) pts.push([a, b], [a + da, b + db]);
      const hull = convexHull(pts);
      const ctx = this.ctx;
      ctx.beginPath(); hull.forEach((p, i) => { const u = this.U(p[0], p[1]), v = this.V(p[0], p[1], z); if (i) ctx.lineTo(u, v); else ctx.moveTo(u, v); });
      ctx.closePath(); ctx.fillStyle = this.sh.pal.shadowCss; ctx.fill();
    } });
  }

  // ---- queued versions ------------------------------------------------------------------

  prism(ring: number[][], z0: number, z1: number, col: number, topCol = col, layer = 0, bias = 0): void {
    let ca = 0, cb = 0; for (const p of ring) { ca += p[0]; cb += p[1]; }
    this.add(layer, ca / ring.length, cb / ring.length, () => this.prismNow(ring, z0, z1, col, topCol), bias);
  }
  box(a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, col: number, topCol = col, layer = 0, bias = 0): void {
    this.add(layer, (a0 + a1) / 2, (b0 + b1) / 2, () => this.boxNow(a0, b0, a1, b1, z0, z1, col, topCol), bias);
  }
  gable(a0: number, b0: number, a1: number, b1: number, z0: number, rise: number, col: number, endCol = col, layer = 0, bias = 0): void {
    this.add(layer, (a0 + a1) / 2, (b0 + b1) / 2, () => this.gableNow(a0, b0, a1, b1, z0, rise, col, endCol), bias);
  }
  hip(a0: number, b0: number, a1: number, b1: number, z0: number, rise: number, col: number, layer = 0, bias = 0): void {
    this.add(layer, (a0 + a1) / 2, (b0 + b1) / 2, () => this.hipNow(a0, b0, a1, b1, z0, rise, col), bias);
  }
  column(a: number, b: number, z0: number, h: number, rad: number, col: number, layer = 0, cap = true): void {
    this.add(layer, a, b, () => this.columnNow(a, b, z0, h, rad, col, cap));
  }
  dome(a: number, b: number, z0: number, rad: number, col: number, layer = 0, tall = 1): void {
    this.add(layer, a, b, () => this.domeNow(a, b, z0, rad, col, tall));
  }
  cone(a: number, b: number, z0: number, rad: number, h: number, col: number, layer = 0): void {
    this.add(layer, a, b, () => this.coneNow(a, b, z0, rad, h, col));
  }
  /** Row of columns from (a0,b0) to (a1,b1), n columns inclusive of both ends. */
  colonnade(a0: number, b0: number, a1: number, b1: number, n: number, z0: number, h: number, rad: number, col: number, layer = 0): void {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      this.column(a0 + (a1 - a0) * t, b0 + (b1 - b0) * t, z0, h, rad, col, layer);
    }
  }
  /** Stepped platform (crepidoma): n steps shrinking by `tread` each. */
  steps(a0: number, b0: number, a1: number, b1: number, z0: number, n: number, rise: number, tread: number, col: number, layer = 0): void {
    for (let i = 0; i < n; i++) {
      const o = (n - 1 - i) * tread;
      this.box(a0 - o, b0 - o, a1 + o, b1 + o, z0 + i * rise, z0 + (i + 1) * rise, col, col, layer, i * 0.01 - 1000 + i);
    }
  }
}
