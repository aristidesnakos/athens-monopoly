// Shared building blocks for the landmark drawings.
import type { Kit } from '../draw/kit';
import { M } from '../palette';

export const MARBLE = M.marble, WARM = M.marbleWarm, SHADE = M.marbleShade;
export const DARK = 0x3a332c;

export interface TempleOpts {
  hl: number; hw: number;      // stylobate half length / width
  nL: number; nW: number;      // columns on the long and short sides
  colH: number; colR: number;
  entH: number; rise: number;
  col?: number; roofCol?: number; cella?: boolean; roof?: boolean; steps?: number; z?: number;
}

/** A peripteral temple on a stepped base: colonnade, cella, entablature with frieze, gabled roof. */
export function temple(k: Kit, o: TempleOpts): void {
  const col = o.col ?? MARBLE, z = o.z ?? 0, ns = o.steps ?? 3, sr = 0.5;
  k.shadowBox(-o.hl, -o.hw, o.hl, o.hw, o.colH + o.entH + ns * sr + o.rise * 0.5, z);
  k.steps(-o.hl, -o.hw, o.hl, o.hw, z, ns, sr, 0.7, col, 0);
  const zs = z + ns * sr, inset = o.colR + 0.5;
  const a0 = -o.hl + inset, a1 = o.hl - inset, b0 = -o.hw + inset, b1 = o.hw - inset;
  const simple = k.lod <= 1 && k.s <= 1.2;
  const nL = simple ? Math.ceil(o.nL / 2) : o.nL, nW = simple ? Math.max(2, Math.ceil(o.nW / 2)) : o.nW;
  k.colonnade(a0, b0, a1, b0, nL, zs, o.colH, o.colR, col, 1);
  k.colonnade(a0, b1, a1, b1, nL, zs, o.colH, o.colR, col, 1);
  for (let i = 1; i < nW - 1; i++) {
    const b = b0 + ((b1 - b0) * i) / (nW - 1);
    k.column(a0, b, zs, o.colH, o.colR, col, 1); k.column(a1, b, zs, o.colH, o.colR, col, 1);
  }
  if (o.cella !== false) {
    const ca = o.hl * 0.7, cb = o.hw * 0.56;
    k.box(-ca, -cb, ca, cb, zs, zs + o.colH, WARM, WARM, 1);
    if (!simple) { k.colonnade(-ca - 2.6, -cb + 1, -ca - 2.6, cb - 1, Math.max(2, o.nW - 2), zs, o.colH, o.colR * 0.85, col, 1); k.colonnade(ca + 2.6, -cb + 1, ca + 2.6, cb - 1, Math.max(2, o.nW - 2), zs, o.colH, o.colR * 0.85, col, 1); }
  }
  const ze = zs + o.colH;
  const ea = o.hl - 0.3, eb = o.hw - 0.3;
  k.add(2, 0, 0, () => {
    k.boxNow(-ea, -eb, ea, eb, ze, ze + o.entH, col, SHADE);
    if (k.lod >= 2) for (const f of k.boxFaces(-ea, -eb, ea, eb)) {
      f.rect(0, 1, ze + o.entH * 0.45, ze + o.entH * 0.9, WARM, -0.08);
      f.bays(Math.max(3, Math.round(f.len / 2.1)), 0.55, ze + o.entH * 0.45, ze + o.entH * 0.9, 0x8ea0b4, -0.05);
    }
  });
  if (o.roof !== false) {
    k.add(3, 0, 0, () => {
      k.gableNow(-ea - 0.4, -eb - 0.4, ea + 0.4, eb + 0.4, ze + o.entH, o.rise, o.roofCol ?? 0xe6dfd0, WARM);
      // pediment sculpture and akroteria
      if (k.lod >= 2) for (const sg of [-1, 1]) {
        if (!k.facing(sg, 0)) continue;
        const a = sg * (ea + 0.42);
        k.poly([a, -eb * 0.62, ze + o.entH + 0.25, a, eb * 0.62, ze + o.entH + 0.25, a, 0, ze + o.entH + o.rise * 0.72], 0xc9b79a);
        k.poly([a, -0.5, ze + o.entH + o.rise, a, 0.5, ze + o.entH + o.rise, a, 0, ze + o.entH + o.rise + 1.3], 0xe9c46a);
      }
    });
  }
}

export interface PorticoOpts { a0: number; a1: number; b0: number; b1: number; z: number; n: number; colH: number; colR: number; entH: number; rise: number; col?: number; tymp?: number; layer?: number; roofCol?: number; rear?: boolean }

/** A temple-front facing +b: columns along b1, entablature, pediment. Ridge runs along b. */
export function portico(k: Kit, o: PorticoOpts): void {
  const col = o.col ?? MARBLE, L = o.layer ?? 2;
  const n = k.lod <= 1 && k.s <= 1.2 ? Math.max(2, Math.ceil(o.n / 2)) : o.n;
  k.box(o.a0 - 0.6, o.b0, o.a1 + 0.6, o.b1 + 0.8, o.z - 0.6, o.z, col, col, L, -0.5);
  k.colonnade(o.a0 + o.colR, o.b1 - o.colR, o.a1 - o.colR, o.b1 - o.colR, n, o.z, o.colH, o.colR, col, L);
  if (o.rear) k.colonnade(o.a0 + o.colR, o.b0 + o.colR, o.a1 - o.colR, o.b0 + o.colR, n, o.z, o.colH, o.colR, col, L);
  const ze = o.z + o.colH;
  k.add(L + 1, (o.a0 + o.a1) / 2, (o.b0 + o.b1) / 2, () => {
    k.boxNow(o.a0, o.b0, o.a1, o.b1, ze, ze + o.entH, col, SHADE);
    k.gableBNow(o.a0 - 0.3, o.b0, o.a1 + 0.3, o.b1 + 0.3, ze + o.entH, o.rise, o.roofCol ?? 0xe6dfd0, o.tymp ?? WARM);
    if (k.lod >= 2 && k.facing(0, 1)) {
      const am = (o.a0 + o.a1) / 2, w = (o.a1 - o.a0) / 2;
      k.poly([am - w * 0.6, o.b1 + 0.32, ze + o.entH + 0.2, am + w * 0.6, o.b1 + 0.32, ze + o.entH + 0.2, am, o.b1 + 0.32, ze + o.entH + o.rise * 0.7], 0xc9b79a);
    }
  });
}

export interface BlockOpts { floors?: number; bay?: number; winW?: number; wall: number; roof?: number; roofKind?: 'flat' | 'hip'; rise?: number; layer?: number; trim?: number; base?: number; win?: number; lit?: number }

/** A neoclassical block: rusticated base, rows of tall windows, string courses, cornice. */
export function block(k: Kit, a0: number, b0: number, a1: number, b1: number, z0: number, h: number, o: BlockOpts): void {
  const L = o.layer ?? 0, floors = o.floors ?? Math.max(1, Math.round(h / 4.5)), fh = h / floors;
  if (z0 === 0) k.shadowBox(a0, b0, a1, b1, h);
  k.add(L, (a0 + a1) / 2, (b0 + b1) / 2, () => {
    k.boxNow(a0, b0, a1, b1, z0, z0 + h, o.wall, o.roof ?? 0xd9d0bc);
    if (k.lod >= 2) for (const f of k.boxFaces(a0, b0, a1, b1)) {
      const nb = Math.max(1, Math.round(f.len / (o.bay ?? 4)));
      f.rect(0, 1, z0, z0 + Math.min(1.2, fh * 0.3), o.base ?? SHADE, -0.04);
      for (let i = 0; i < floors; i++) {
        const zz = z0 + i * fh;
        if (k.night) {
          for (let j = 0; j < nb; j++) {
            const c = (j + 0.5) / nb, hw = (o.winW ?? 1.3) / f.len / 2;
            const on = ((j * 7 + i * 13 + Math.round(a0 + b0)) % 10) < (o.lit ?? 4);
            f.glow(c - hw, c + hw, zz + fh * 0.3, zz + fh * 0.78, on ? '#ffd58a' : '#2a3550');
          }
        } else f.bays(nb, o.winW ?? 1.3, zz + fh * 0.3, zz + fh * 0.78, o.win ?? M.window, -0.25);
        if (i > 0) f.hline(zz, o.trim ?? MARBLE, 0.3, 0.1);
      }
      f.rect(0, 1, z0 + h - 0.7, z0 + h, o.trim ?? MARBLE, 0.12);
    }
  });
  if (o.roofKind === 'hip') {
    if (a1 - a0 >= b1 - b0) k.hip(a0 - 0.4, b0 - 0.4, a1 + 0.4, b1 + 0.4, z0 + h, o.rise ?? 2.2, o.roof ?? M.tile[0], L + 1);
    else k.add(L + 1, (a0 + a1) / 2, (b0 + b1) / 2, () => {
      const bm = (b0 + b1) / 2, am = (a0 + a1) / 2, hw = (a1 - a0) / 2, zr = z0 + h + (o.rise ?? 2.2), z = z0 + h, col = o.roof ?? M.tile[0];
      const parts: [number, number[]][] = [
        [k.D(a0, bm), [a0, b0, z, a0, b1, z, am, b1 - hw, zr, am, b0 + hw, zr]], [k.D(a1, bm), [a1, b0, z, a1, b1, z, am, b1 - hw, zr, am, b0 + hw, zr]],
        [k.D(am, b0), [a0, b0, z, a1, b0, z, am, b0 + hw, zr]], [k.D(am, b1), [a0, b1, z, a1, b1, z, am, b1 - hw, zr]],
      ];
      parts.sort((x, y) => x[0] - y[0]);
      for (const p of parts) k.poly(p[1], col);
    });
  }
}

export interface Opening { c: number; w: number; z0: number; z1: number; round?: boolean }

/**
 * A thin wall along a (from a0 to a1 at b, thickness t towards +b) with see-through openings.
 * Painted as far plane, top and ends, near plane, each with real holes.
 */
export function archWall(k: Kit, a0: number, a1: number, b: number, t: number, z0: number, z1: number, col: number, openings: Opening[], layer = 1, topProfile?: (a: number) => number): void {
  k.add(layer, (a0 + a1) / 2, b + t / 2, () => {
    const ctx = k.ctx;
    const plane = (bb: number, bright: number) => {
      ctx.beginPath();
      if (topProfile) {
        ctx.moveTo(k.U(a0, bb), k.V(a0, bb, z0));
        const n = 12;
        for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; ctx.lineTo(k.U(a, bb), k.V(a, bb, topProfile(a))); }
        ctx.lineTo(k.U(a1, bb), k.V(a1, bb, z0)); ctx.closePath();
      } else {
        ctx.moveTo(k.U(a0, bb), k.V(a0, bb, z0)); ctx.lineTo(k.U(a0, bb), k.V(a0, bb, z1)); ctx.lineTo(k.U(a1, bb), k.V(a1, bb, z1)); ctx.lineTo(k.U(a1, bb), k.V(a1, bb, z0)); ctx.closePath();
      }
      for (const o of openings) {
        const l = o.c - o.w / 2, r = o.c + o.w / 2, rad = o.w / 2;
        ctx.moveTo(k.U(l, bb), k.V(l, bb, o.z0));
        if (o.round) {
          ctx.lineTo(k.U(l, bb), k.V(l, bb, o.z1 - rad));
          for (let i = 1; i < 8; i++) { const an = Math.PI * (1 - i / 8); const a = o.c + Math.cos(an) * rad; ctx.lineTo(k.U(a, bb), k.V(a, bb, o.z1 - rad + Math.sin(an) * rad)); }
          ctx.lineTo(k.U(r, bb), k.V(r, bb, o.z1 - rad));
        } else { ctx.lineTo(k.U(l, bb), k.V(l, bb, o.z1)); ctx.lineTo(k.U(r, bb), k.V(r, bb, o.z1)); }
        ctx.lineTo(k.U(r, bb), k.V(r, bb, o.z0)); ctx.closePath();
      }
      ctx.fillStyle = k.sh.lit(col, bright); ctx.fill('evenodd');
    };
    const frontNear = k.facing(0, 1);
    const bFar = frontNear ? b : b + t, bNear = frontNear ? b + t : b;
    plane(bFar, 0.12);
    // ends and top
    const zt = (a: number) => (topProfile ? topProfile(a) : z1);
    if (k.facing(-1, 0)) k.poly([a0, b, z0, a0, b + t, z0, a0, b + t, zt(a0), a0, b, zt(a0)], col);
    if (k.facing(1, 0)) k.poly([a1, b, z0, a1, b + t, z0, a1, b + t, zt(a1), a1, b, zt(a1)], col);
    if (!topProfile) k.poly([a0, b, z1, a1, b, z1, a1, b + t, z1, a0, b + t, z1], col, 1);
    plane(bNear, k.B(0, frontNear ? 1 : -1, 0));
  });
}

export interface TierOpts { tiers: number; depth: number; rise: number; seat: number; riser?: number; wall?: number; z0?: number; layer?: number; aisles?: boolean }

/**
 * A bank of seating between two inner points, stepping outwards along per-end directions.
 * Used for theatre caveas (radial directions) and the stadium (parallel directions).
 */
export function tierPiece(k: Kit, p0: [number, number], d0: [number, number], p1: [number, number], d1: [number, number], o: TierOpts): void {
  const mx = (p0[0] + p1[0]) / 2 + ((d0[0] + d1[0]) / 2) * o.depth * 0.5, my = (p0[1] + p1[1]) / 2 + ((d0[1] + d1[1]) / 2) * o.depth * 0.5;
  const z0 = o.z0 ?? 0;
  k.add(o.layer ?? 1, mx, my, () => {
    const n = k.lod <= 1 && k.s <= 1.2 ? Math.max(3, Math.ceil(o.tiers / 3)) : o.tiers;
    const dd = o.depth / n, dz = o.rise / n;
    const outFacing = k.facing((d0[0] + d1[0]) / 2, (d0[1] + d1[1]) / 2);
    const riserB = k.B(-(d0[0] + d1[0]) / 2, -(d0[1] + d1[1]) / 2, 0);
    const draw = (j: number) => {
      const da = j * dd, db = (j + 1) * dd, z = z0 + (j + 1) * dz;
      const q = [p0[0] + d0[0] * da, p0[1] + d0[1] * da, p1[0] + d1[0] * da, p1[1] + d1[1] * da, p1[0] + d1[0] * db, p1[1] + d1[1] * db, p0[0] + d0[0] * db, p0[1] + d0[1] * db];
      if (!outFacing) k.poly([q[0], q[1], z - dz, q[2], q[3], z - dz, q[2], q[3], z, q[0], q[1], z], o.riser ?? o.seat, riserB);
      k.poly([q[0], q[1], z, q[2], q[3], z, q[4], q[5], z, q[6], q[7], z], o.seat, j % 2 ? 0.94 : 1);
    };
    if (outFacing) for (let j = 0; j < n; j++) draw(j); else for (let j = n - 1; j >= 0; j--) draw(j);
    if (outFacing) { // the back wall is towards the viewer
      const e0: [number, number] = [p0[0] + d0[0] * o.depth, p0[1] + d0[1] * o.depth], e1: [number, number] = [p1[0] + d1[0] * o.depth, p1[1] + d1[1] * o.depth];
      k.poly([e0[0], e0[1], z0, e1[0], e1[1], z0, e1[0], e1[1], z0 + o.rise, e0[0], e0[1], z0 + o.rise], o.wall ?? o.seat, k.B((d0[0] + d1[0]) / 2, (d0[1] + d1[1]) / 2, 0));
    }
  });
}

/** Semicircular (or wider) cavea opening towards +b, centred at (ca, cb). */
export function cavea(k: Kit, ca: number, cb: number, r0: number, sweepDeg: number, wedges: number, o: TierOpts): void {
  const half = (sweepDeg * Math.PI) / 360;
  for (let i = 0; i < wedges; i++) {
    // angle measured from -b (the back of the cavea)
    const t0 = -half + (2 * half * i) / wedges, t1 = -half + (2 * half * (i + 1)) / wedges;
    const d0: [number, number] = [Math.sin(t0), -Math.cos(t0)], d1: [number, number] = [Math.sin(t1), -Math.cos(t1)];
    tierPiece(k, [ca + d0[0] * r0, cb + d0[1] * r0], d0, [ca + d1[0] * r0, cb + d1[1] * r0], d1, o);
  }
}

/** Flagpole with the Greek flag. */
export function flag(k: Kit, a: number, b: number, z: number, h: number, layer = 5): void {
  k.add(layer, a, b, () => {
    const ctx = k.ctx, u = k.U(a, b), v0 = k.V(a, b, z), v1 = k.V(a, b, z + h);
    ctx.strokeStyle = k.sh.lit(0xe8e8e8, 0.9); ctx.lineWidth = Math.max(k.px, 0.16 * k.s);
    ctx.beginPath(); ctx.moveTo(u, v0); ctx.lineTo(u, v1); ctx.stroke();
    const w = h * 0.5 * k.s, hh = h * 0.2 * k.s;
    ctx.fillStyle = k.sh.lit(0x1f5fae, 0.95); ctx.fillRect(u, v1, w, hh);
    ctx.fillStyle = k.sh.lit(0xffffff, 1);
    for (let i = 1; i < 9; i += 2) ctx.fillRect(u + (i < 5 ? w * 0.38 : 0), v1 + (hh * i) / 9, w - (i < 5 ? w * 0.38 : 0), hh / 9);
    ctx.fillRect(u + w * 0.15, v1, w * 0.08, hh * 0.55); ctx.fillRect(u, v1 + hh * 0.22, w * 0.38, hh * 0.11);
  });
}

/** A small standing figure or statue. */
export function figure(k: Kit, a: number, b: number, z: number, h: number, body: number, head = 0xe8c9a0, layer = 4): void {
  k.add(layer, a, b, () => {
    const ctx = k.ctx, u = k.U(a, b), v = k.V(a, b, z), hh = h * k.s * 0.62, w = h * k.s * 0.14;
    ctx.fillStyle = k.sh.lit(body, 0.8);
    ctx.beginPath(); ctx.moveTo(u - w, v); ctx.lineTo(u + w, v); ctx.lineTo(u + w * 0.7, v - hh * 0.78); ctx.lineTo(u - w * 0.7, v - hh * 0.78); ctx.closePath(); ctx.fill();
    ctx.fillStyle = k.sh.lit(head, 0.9); ctx.beginPath(); ctx.arc(u, v - hh * 0.88, w * 0.75, 0, 6.2832); ctx.fill();
  });
}

/** Ground slab drawn first (plazas, precinct floors). */
export function slab(k: Kit, ring: number[][], col: number, z = 0.05, b = 1): void {
  k.add(-1, 0, 0, () => { const p: number[] = []; for (const q of ring) p.push(q[0], q[1], z); k.poly(p, col, b); }, -1e6);
}
export function rectRing(a0: number, b0: number, a1: number, b1: number): number[][] { return [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]; }
export function circleRing(ca: number, cb: number, r: number, n = 20, t0 = 0, t1 = Math.PI * 2): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < n; i++) { const t = t0 + ((t1 - t0) * i) / (t1 - t0 >= 6.28 ? n : n - 1); out.push([ca + Math.cos(t) * r, cb + Math.sin(t) * r]); }
  return out;
}
