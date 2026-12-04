// Neoclassical and modern Athens.
import type { Kit } from '../draw/kit';
import { M } from '../palette';
import { REGISTRY } from './registry';
import { DARK, MARBLE, SHADE, WARM, block, circleRing, figure, flag, portico, rectRing, slab, tierPiece } from './helpers';

const TILE = M.tile[0];

function tree(k: Kit, a: number, b: number, size: number, col: number, layer = 2): void {
  k.add(layer, a, b, () => {
    const ctx = k.ctx, u = k.U(a, b), v = k.V(a, b, 0), s = size * k.s;
    ctx.strokeStyle = k.sh.lit(M.trunk, 0.5); ctx.lineWidth = Math.max(k.px, s * 0.14);
    ctx.beginPath(); ctx.moveTo(u, v); ctx.lineTo(u, v - s * 1.1); ctx.stroke();
    ctx.beginPath(); ctx.arc(u, v - s * 1.5, s * 0.8, 0, 6.2832); ctx.fillStyle = k.sh.lit(col, 0.3); ctx.fill();
    ctx.beginPath(); ctx.arc(u - s * 0.15, v - s * 1.62, s * 0.6, 0, 6.2832); ctx.fillStyle = k.sh.lit(col, 0.82); ctx.fill();
  });
}

function palm(k: Kit, a: number, b: number, h: number, layer = 2): void {
  k.add(layer, a, b, () => {
    const ctx = k.ctx, u = k.U(a, b), v0 = k.V(a, b, 0), v1 = k.V(a, b, h), s = k.s;
    ctx.strokeStyle = k.sh.lit(0x8a7256, 0.6); ctx.lineWidth = Math.max(k.px, 0.5 * s);
    ctx.beginPath(); ctx.moveTo(u, v0); ctx.lineTo(u, v1); ctx.stroke();
    ctx.lineWidth = Math.max(k.px, 0.45 * s); ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const an = (i / 9) * Math.PI * 2 + 0.3, r = 3.1 * s;
      ctx.strokeStyle = k.sh.lit(0x4f8a4a, i % 2 ? 0.85 : 0.4);
      ctx.beginPath(); ctx.moveTo(u, v1); ctx.quadraticCurveTo(u + Math.cos(an) * r * 0.6, v1 - r * 0.5 + Math.sin(an) * r * 0.2, u + Math.cos(an) * r, v1 + Math.sin(an) * r * 0.45 + r * 0.12); ctx.stroke();
    }
    ctx.lineCap = 'butt';
  });
}

function fountain(k: Kit, a: number, b: number, r: number): void {
  k.add(0, a, b, () => {
    k.columnNow(a, b, 0, 0.5, r + 0.5, MARBLE, true);
    k.discNow(a, b, 0.52, r, M.water, 1, k.night ? '#3d6f9a' : undefined);
    k.discNow(a, b, 0.54, r * 0.45, M.waterDeep, 1, k.night ? '#5a9ad0' : undefined);
    const ctx = k.ctx, u = k.U(a, b), v = k.V(a, b, 0.5);
    ctx.strokeStyle = k.night ? 'rgba(200,230,255,0.9)' : 'rgba(255,255,255,0.95)'; ctx.lineWidth = Math.max(k.px, 0.22 * k.s); ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(u, v); ctx.quadraticCurveTo(u + i * r * 0.14 * k.s, v - r * 0.75 * k.s, u + i * r * 0.3 * k.s, v - 0.1 * k.s); ctx.stroke(); }
    ctx.lineCap = 'butt';
  });
}

// Panathenaic Stadium: the marble hairpin, open end at -a.
REGISTRY.panathenaic_stadium = k => {
  const W = 16.5, A0 = -98, A1 = 62, D = 27, RISE = 17;
  const track: number[][] = [[A0, -W], [A1, -W], ...circleRing(A1, 0, W, 12, -Math.PI / 2, Math.PI / 2), [A1, W], [A0, W]];
  slab(k, [[A0 - 18, -W - D - 3], [A1 + W + D + 3, -W - D - 3], [A1 + W + D + 3, W + D + 3], [A0 - 18, W + D + 3]], 0xd9cfb4, 0.02);
  slab(k, track, 0x55606c, 0.06);
  const inner: number[][] = [[A0 + 6, -W + 5.5], [A1, -W + 5.5], ...circleRing(A1, 0, W - 5.5, 10, -Math.PI / 2, Math.PI / 2), [A1, W - 5.5], [A0 + 6, W - 5.5]];
  slab(k, inner, 0xe6dcc0, 0.09);
  if (k.lod >= 2) k.add(0, 0, 0, () => {
    const ctx = k.ctx;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(k.px, 0.14 * k.s);
    for (const off of [1.4, 2.8, 4.2]) {
      const rr = W - off;
      ctx.beginPath(); ctx.moveTo(k.U(A0, -rr), k.V(A0, -rr, 0.1)); ctx.lineTo(k.U(A1, -rr), k.V(A1, -rr, 0.1));
      for (const p of circleRing(A1, 0, rr, 12, -Math.PI / 2, Math.PI / 2)) ctx.lineTo(k.U(p[0], p[1]), k.V(p[0], p[1], 0.1));
      ctx.lineTo(k.U(A0, rr), k.V(A0, rr, 0.1)); ctx.stroke();
    }
  });
  const o = { tiers: 15, depth: D, rise: RISE, seat: MARBLE, riser: SHADE, wall: 0xe9e2d2, layer: 1 };
  const NS = 8, seg = (A1 - A0) / NS;
  for (let i = 0; i < NS; i++) {
    const a0 = A0 + i * seg, a1 = a0 + seg;
    tierPiece(k, [a0, W], [0, 1], [a1, W], [0, 1], o);
    tierPiece(k, [a0, -W], [0, -1], [a1, -W], [0, -1], o);
  }
  const NW = 10;
  for (let i = 0; i < NW; i++) {
    const t0 = -Math.PI / 2 + (Math.PI * i) / NW, t1 = -Math.PI / 2 + (Math.PI * (i + 1)) / NW;
    const d0: [number, number] = [Math.cos(t0), Math.sin(t0)], d1: [number, number] = [Math.cos(t1), Math.sin(t1)];
    tierPiece(k, [A1 + d0[0] * W, d0[1] * W], d0, [A1 + d1[0] * W, d1[1] * W], d1, o);
  }
  // open end: gate piers, flagpoles
  for (const b of [-W - D, -W - 9, W + 9, W + D]) k.box(A0 - 3, b - 1.2, A0 - 0.5, b + 1.2, 0, 5, MARBLE, WARM, 1);
  for (const b of [-9, 0, 9]) flag(k, A0 - 10, b, 0, 15, 3);
};

// Hellenic Parliament (the Old Royal Palace) with the Tomb of the Unknown Soldier below it.
REGISTRY.parliament = k => {
  const wall = 0xeddfb4;
  slab(k, rectRing(-52, -40, 52, 72), 0xe6dcc6, 0.03);
  slab(k, rectRing(-36, 45, 36, 70), 0xf0e9d8, 0.08);
  block(k, -46, -34, 46, 34, 0, 19.5, { floors: 3, wall, trim: MARBLE, bay: 4.4, winW: 1.5, roof: 0xd6ccb6, layer: 1, lit: 5 });
  k.add(2, 0, 0, () => { // the two courtyards and the attic
    k.poly([-36, -18, 19.5, -8, -18, 19.5, -8, 16, 19.5, -36, 16, 19.5], 0x8f8672, 0.5);
    k.poly([8, -18, 19.5, 36, -18, 19.5, 36, 16, 19.5, 8, 16, 19.5], 0x8f8672, 0.5);
    k.boxNow(-8, -30, 8, 30, 19.5, 21.5, wall, 0xcbbfa6);
  });
  if (k.facing(0, 1)) {
    block(k, -15, 34, 15, 38.5, 0, 19.5, { floors: 3, wall, trim: MARBLE, bay: 4.4, winW: 1.5, roof: 0xd6ccb6, layer: 1 });
    portico(k, { a0: -11.5, a1: 11.5, b0: 38.5, b1: 44, z: 1.2, n: 8, colH: 10.2, colR: 0.7, entH: 1.7, rise: 3.1, layer: 2 });
  } else {
    portico(k, { a0: -9, a1: 9, b0: -39, b1: -34, z: 1.2, n: 6, colH: 9, colR: 0.6, entH: 1.5, rise: 2.6, layer: 0 });
  }
  // Tomb of the Unknown Soldier: retaining wall with the relief, evzones on guard
  k.add(3, 0, 53, () => {
    k.boxNow(-34, 50.5, 34, 53, 0, 3.4, 0xe9dfca, 0xf2ead8);
    const f = k.face(-34, 53, 34, 53, 0, 1);
    if (f && k.lod >= 2) { f.rect(0.42, 0.58, 0.5, 2.9, 0xc9bda2, -0.1); f.rect(0.455, 0.545, 0.9, 1.9, 0x9a8f78, -0.1); f.hline(3.2, MARBLE, 0.3, 0.1); }
  });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box(s * 34, 45 + i * 1.1, s * 44, 46.1 + i * 1.1, 0, 3.4 - i * 0.68, 0xe9dfca, 0xf2ead8, 3, i * 0.01);
  if (k.lod >= 3) for (const a of [-5.5, 5.5]) {
    k.box(a + (a < 0 ? -2.6 : 1.4), 54, a + (a < 0 ? -1.4 : 2.6), 55.2, 0, 2.4, 0x3f6fa0, 0xf4f4f0, 4);
    figure(k, a, 56, 0, 1.9, 0xf4f1e6, 0x9f2b2b, 4);
  }
  flag(k, 0, 30, 21.5, 9);
};

REGISTRY.syntagma_sq = k => {
  slab(k, [[-48, -40], [48, -40], [52, 40], [-52, 40]], 0xefe7d4, 0.04);
  slab(k, rectRing(-40, -32, 40, 32), 0xf6f0e2, 0.07);
  k.add(-1, 0, 0, () => { // paving bands
    for (let i = -3; i <= 3; i++) k.poly([i * 11 - 0.5, -32, 0.09, i * 11 + 0.5, -32, 0.09, i * 11 + 0.5, 32, 0.09, i * 11 - 0.5, 32, 0.09], 0xd9cfb8, 0.95);
    k.discNow(0, 0, 0.1, 15, 0xe6dcc6);
  }, -1e5);
  for (const [a, b] of [[-28, -20], [28, -20], [-28, 20], [28, 20]]) slab(k, rectRing(a - 9, b - 8, a + 9, b + 8), M.park, 0.1);
  fountain(k, 0, 0, 7);
  for (const [a, b] of [[-34, -27], [-22, -27], [22, -27], [34, -27], [-34, -13], [34, -13], [-34, 13], [34, 13], [-34, 27], [-22, 27], [22, 27], [34, 27], [-22, -13], [22, -13], [-22, 13], [22, 13]]) tree(k, a, b, 2.2, M.orange);
  for (let i = 0; i < 4; i++) k.box(-30, -40 + i * 1.2, 30, -38.8 + i * 1.2, 0, 1.6 - i * 0.4, MARBLE, MARBLE, 1, i * 0.01);
  if (k.lod >= 2) for (const [a, b] of [[-13, -30], [13, -30], [-13, 30], [13, 30], [-38, 0], [38, 0]]) k.column(a, b, 0, 4.2, 0.12, 0x4a4f56, 2);
};

// The neoclassical trilogy on Panepistimiou. Fronts face +b.
REGISTRY.academy = k => {
  slab(k, rectRing(-36, -18, 36, 34), 0xece4d0, 0.04);
  slab(k, rectRing(-30, 14, -12, 30), M.park, 0.08); slab(k, rectRing(12, 14, 30, 30), M.park, 0.08);
  block(k, -8.5, -16, 8.5, 12, 0, 13, { floors: 2, wall: MARBLE, trim: MARBLE, bay: 4, layer: 1, win: 0x8f9cab });
  k.gableB(-8.9, -16.4, 8.9, 12.2, 13, 3, 0xe6dfd0, 0xb9c8da, 2);
  for (const s of [-1, 1]) {
    block(k, Math.min(s * 12, s * 30), -9, Math.max(s * 12, s * 30), 7, 0, 9.5, { floors: 2, wall: MARBLE, trim: WARM, bay: 3.6, layer: 1, win: 0x8f9cab });
    k.gableB(Math.min(s * 11.6, s * 30.4), -9.4, Math.max(s * 11.6, s * 30.4), 7.4, 9.5, 2.3, 0xe6dfd0, WARM, 2);
    block(k, Math.min(s * 8.5, s * 12), -6, Math.max(s * 8.5, s * 12), 4, 0, 7.2, { floors: 2, wall: WARM, layer: 1, win: 0x8f9cab });
  }
  if (k.facing(0, 1)) {
    k.steps(-7, 12, 7, 19, 0, 4, 0.55, 0.9, MARBLE, 1);
    portico(k, { a0: -8, a1: 8, b0: 12, b1: 17.6, z: 2.2, n: 6, colH: 9.2, colR: 0.52, entH: 1.6, rise: 3, tymp: 0xb9c8da, layer: 2 });
    for (const s of [-1, 1]) {
      // Athena and Apollo on their tall Ionic columns; Plato and Socrates seated below
      k.box(s * 14 - 1.3, 22.7, s * 14 + 1.3, 25.3, 0, 2.2, MARBLE, MARBLE, 3);
      k.column(s * 14, 24, 2.2, 13.5, 0.72, MARBLE, 3);
      k.box(s * 14 - 1.1, 22.9, s * 14 + 1.1, 25.1, 15.7, 16.6, WARM, MARBLE, 4);
      figure(k, s * 14, 24, 16.6, 3.4, 0xf4ecd6, 0xe9c46a, 5);
      k.box(s * 5.4 - 1, 21, s * 5.4 + 1, 23, 0, 1.6, MARBLE, MARBLE, 3);
      figure(k, s * 5.4, 22, 1.6, 2, MARBLE, MARBLE, 4);
    }
  }
};

REGISTRY.university = k => {
  slab(k, rectRing(-44, -14, 44, 38), 0xece4d0, 0.04);
  slab(k, rectRing(-38, 16, -10, 34), M.park, 0.08); slab(k, rectRing(10, 16, 38, 34), M.park, 0.08);
  const wall = 0xf2e9d6;
  block(k, -38, -10, 38, 5, 0, 9.6, { floors: 2, wall, trim: MARBLE, bay: 4.2, layer: 1, win: 0x8f9cab });
  if (k.facing(0, 1)) {
    k.add(1, 0, 5.1, () => { // the painted frieze behind the colonnade
      const f = k.face(-38, 5, 38, 5, 0, 1); if (!f) return;
      f.rect(0, 1, 4.6, 7.4, 0xb4563c, 0.05);
      if (k.lod >= 2) { f.bays(26, 0.7, 5, 7, 0xf0d9a0, 0.1); f.bays(13, 0.6, 5.2, 6.8, 0x3f5f8f, 0.05); }
    }, 0.5);
    k.box(-38.5, 5, 38.5, 10.6, 0, 0.7, MARBLE, MARBLE, 1, 0.6);
    k.colonnade(-37.5, 9.9, -9, 9.9, 7, 0.7, 7, 0.42, MARBLE, 2);
    k.colonnade(9, 9.9, 37.5, 9.9, 7, 0.7, 7, 0.42, MARBLE, 2);
    k.box(-38.5, 5, 38.5, 10.6, 7.7, 9.6, MARBLE, 0xd9d0bc, 3);
    portico(k, { a0: -7.5, a1: 7.5, b0: 5, b1: 15, z: 1.3, n: 4, colH: 8, colR: 0.5, entH: 1.5, rise: 2.8, tymp: 0xcbd3dc, layer: 4 });
    for (const a of [-16, 0, 16]) { k.box(a - 0.9, 21, a + 0.9, 22.8, 0, 2.4, MARBLE, MARBLE, 5); figure(k, a, 21.9, 2.4, 2.4, 0x7d8a80, 0x7d8a80, 6); }
  }
  k.hip(-38.4, -10.4, 38.4, 5.2, 9.6, 1.8, 0xd3c4a8, 3, -5);
};

REGISTRY.national_library = k => {
  slab(k, rectRing(-38, -20, 38, 34), 0xece4d0, 0.04);
  block(k, -10.5, -17, 10.5, 9, 0, 15.5, { floors: 3, wall: MARBLE, trim: MARBLE, bay: 4.2, layer: 1, win: 0x8f9cab, base: WARM });
  k.gableB(-10.9, -17.4, 10.9, 9.2, 15.5, 2.9, 0xe6dfd0, WARM, 2);
  for (const s of [-1, 1]) {
    block(k, Math.min(s * 15, s * 33), -10, Math.max(s * 15, s * 33), 6, 0, 9.2, { floors: 2, wall: MARBLE, trim: WARM, bay: 3.8, layer: 1, win: 0x8f9cab });
    k.hip(Math.min(s * 14.6, s * 33.4), -10.4, Math.max(s * 14.6, s * 33.4), 6.4, 9.2, 1.9, 0xd9cdb6, 2);
    block(k, Math.min(s * 10.5, s * 15), -6, Math.max(s * 10.5, s * 15), 3, 0, 6.8, { floors: 1, wall: WARM, layer: 1 });
  }
  if (k.facing(0, 1)) {
    k.box(-9.5, 9, 9.5, 15.5, 0, 4, MARBLE, MARBLE, 1, 0.2);
    portico(k, { a0: -9, a1: 9, b0: 9, b1: 14.6, z: 4, n: 6, colH: 8.6, colR: 0.56, entH: 1.6, rise: 2.9, layer: 2 });
    // the curved double staircase
    for (const s of [-1, 1]) {
      const C: [number, number] = [s * 15, 15.5], N = 6;
      for (let i = 0; i < N; i++) {
        const t0 = Math.PI / 2 + (s > 0 ? 1 : -1) * ((Math.PI / 2) * i) / N, t1 = Math.PI / 2 + (s > 0 ? 1 : -1) * ((Math.PI / 2) * (i + 1)) / N;
        const p = (t: number, r: number): number[] => [C[0] + Math.cos(t) * r, C[1] + Math.sin(t) * r];
        k.prism([p(t0, 6.2), p(t0, 10.2), p(t1, 10.2), p(t1, 6.2)], 0, 0.5 + ((i + 1) / N) * 3.5, MARBLE, 0xf9f5ea, 3);
      }
    }
  }
};

// Zappeion: long ochre facade, Corinthian portico, the circular peristyle court behind.
REGISTRY.zappeion = k => {
  const wall = 0xecd9a2;
  slab(k, rectRing(-68, -52, 68, 44), 0xe9dfc6, 0.04);
  k.add(1, 0, -22, () => {
    const outer = circleRing(0, -18, 28, 22);
    k.prismNow(outer, 0, 9, wall, 0xcfa98a);
    k.discNow(0, -18, 9.02, 16.5, 0x8f8672, 0.5);
    k.discNow(0, -17, 9.02, 15.2, 0xf0e9d8);
    if (k.lod >= 2) for (const p of circleRing(0, -17, 13.6, 16)) k.columnNow(p[0], p[1], 5, 4, 0.3, MARBLE, false);
  });
  block(k, -52, 4, 52, 20, 0, 10.5, { floors: 2, wall, trim: MARBLE, bay: 4.4, layer: 2, roofKind: 'hip', roof: 0xcfa98a, rise: 2.2 });
  for (const s of [-1, 1]) block(k, Math.min(s * 50, s * 63), 0, Math.max(s * 50, s * 63), 24, 0, 12, { floors: 2, wall, trim: MARBLE, bay: 4.2, layer: 2, roofKind: 'hip', roof: 0xcfa98a, rise: 2.4 });
  if (k.facing(0, 1)) {
    k.steps(-13, 20, 13, 31, 0, 3, 0.4, 1, MARBLE, 2);
    portico(k, { a0: -13.5, a1: 13.5, b0: 20, b1: 29, z: 1.2, n: 8, colH: 9.2, colR: 0.6, entH: 1.7, rise: 3.2, layer: 4 });
  }
  fountain(k, 0, 40, 5);
};

// St George on the summit of Lycabettus: whitewashed chapel, bell tower, terrace and flag.
REGISTRY.lycabettus_chapel = k => {
  k.prism(circleRing(1, 1, 14, 12), -3, 0.5, 0xd9cfb8, 0xe9e0cc, 0);
  const W = M.white;
  k.box(-5.5, -3, 3.4, 3, 0.5, 5.2, W, 0xeeeae0, 1);
  k.gable(-5.8, -3.3, 3.7, 3.3, 5.2, 1.5, 0xe9e6de, W, 2);
  k.add(1, 4.2, 0, () => { k.columnNow(3.6, 0, 0.5, 3.6, 1.7, W, false); k.coneNow(3.6, 0, 4.1, 1.8, 1, 0xe9e6de); });
  k.add(3, -1, 0, () => {
    k.columnNow(-1, 0, 5.6, 1.5, 1.9, W, false);
    k.domeNow(-1, 0, 7.1, 2.05, 0xf1efe8, 0.95);
    const u = k.U(-1, 0), v = k.V(-1, 0, 9.6), ctx = k.ctx, s = k.s;
    ctx.strokeStyle = k.sh.lit(0xfafafa, 1); ctx.lineWidth = Math.max(k.px, 0.16 * s);
    ctx.beginPath(); ctx.moveTo(u, v); ctx.lineTo(u, v - 1.2 * s); ctx.moveTo(u - 0.4 * s, v - 0.8 * s); ctx.lineTo(u + 0.4 * s, v - 0.8 * s); ctx.stroke();
  });
  k.add(1, -8, 0, () => {
    k.boxNow(-9, -1.1, -6.8, 1.1, 0.5, 8.6, W, W);
    for (const f of k.boxFaces(-9, -1.1, -6.8, 1.1)) { f.arch(0.5, 0.9, 5.6, 7.6, DARK, -0.3); f.hline(5.2, 0xdcd8cc, 0.2); }
    k.coneNow(-7.9, 0, 8.6, 1.6, 1.4, 0xe9e6de);
  }, 0);
  if (k.lod >= 2) for (const p of circleRing(1, 1, 13.4, 18)) k.column(p[0], p[1], 0.5, 1, 0.1, 0xf4f4f0, 1);
  flag(k, 7.5, 6, 0.5, 10, 4);
};

REGISTRY.lycabettus_funicular = k => {
  k.box(-5, -3.5, 5, 3.5, 0, 4.4, 0xefe6d2, 0xd9d2c4, 1);
  k.add(1, 0, 0, () => { for (const f of k.boxFaces(-5, -3.5, 5, 3.5)) { f.arch(0.5, 2.6, 0, 3.4, DARK, -0.4); f.hline(4, MARBLE, 0.3, 0.1); } }, 0.1);
  k.hip(-5.4, -3.9, 5.4, 3.9, 4.4, 1.3, TILE, 2);
};

// Acropolis Museum: concrete base on pilotis, glass middle, the Parthenon Gallery turned to face the rock.
REGISTRY.acropolis_museum = (k, L) => {
  const conc = 0xd6d2ca, glass = 0x5b7786;
  slab(k, rectRing(-52, -30, 56, 30), 0xe2dccf, 0.04);
  k.add(1, 0, 0, () => {
    k.boxNow(-44, -21, 44, 21, 0, 9, conc, 0xc9c5bd);
    for (const f of k.boxFaces(-44, -21, 44, 21)) { f.rect(0.02, 0.98, 0.6, 4, k.night ? 0xffe2a8 : 0x6f8794, k.night ? 0.9 : -0.2); f.bays(Math.round(f.len / 7), 0.9, 0, 4.2, conc, 0.05); f.hline(6.4, 0xbdb9b1, 0.3); }
    k.boxNow(-38, -17, 38, 17, 9, 15.5, glass, 0xb9bfc2);
    for (const f of k.boxFaces(-38, -17, 38, 17)) { f.bays(Math.round(f.len / 2.6), 0.25, 9, 15.5, 0x9fb4be, 0.1); if (k.night) f.rect(0, 1, 9.4, 12, 0xffe2a8, 0.9); }
  });
  k.box(44, -8, 56, 8, 5, 6, conc, 0xc9c5bd, 2);
  for (const b of [-6.5, 6.5]) k.column(54.5, b, 0, 5, 0.5, conc, 1);
  k.add(3, 0, 0, () => {
    const s = k.s;
    k.frame(L.x, L.y, L.z0, L.rot + 23, s);
    k.boxNow(-34, -15, 34, 15, 15.5, 22.5, 0x48626f, 0xaab2b6);
    for (const f of k.boxFaces(-34, -15, 34, 15)) { f.bays(Math.round(f.len / 2.2), 0.3, 15.9, 22.1, 0x9fb4be, 0.15); if (k.night) f.rect(0, 1, 16, 19, 0xffe2a8, 0.9); }
    k.frame(L.x, L.y, L.z0, L.rot, s);
  });
};

// Monastiraki: the Tzistarakis mosque, the little Pantanassa church, a patterned square.
REGISTRY.monastiraki_sq = k => {
  slab(k, [[-28, -22], [26, -24], [30, 20], [-26, 24]], 0xe9dfc8, 0.04);
  k.add(-1, 0, 0, () => { for (let i = -2; i <= 2; i++) k.poly([i * 9 - 2, -20, 0.07, i * 9 + 2, -20, 0.07, i * 9 + 5, 20, 0.07, i * 9 + 1, 20, 0.07], i % 2 ? 0xc9d3d6 : 0xd9c9a6, 0.97); }, -1e5);
  // mosque
  const st = 0xe6d8b8;
  k.box(-22, -16, -8, -2, 0, 3.2, 0xd9cbb0, 0xe9dfc8, 1);
  k.add(2, -15, -9, () => {
    k.boxNow(-21, -15, -9, -3, 3.2, 11, st, 0xd3c6aa);
    for (const f of k.boxFaces(-21, -15, -9, -3)) { for (const t of [0.2, 0.5, 0.8]) f.arch(t, 2, 4, 7.6, DARK, -0.35); f.hline(10.6, MARBLE, 0.4, 0.1); }
    k.prismNow(circleRing(-15, -9, 5.2, 8), 11, 12.6, st, 0xb9b8b0);
    k.domeNow(-15, -9, 12.6, 5.1, 0xaeb0aa, 0.8);
  });
  // Pantanassa
  k.box(8, 2, 22, 10, 0, 5.2, M.brick, M.brick, 1);
  k.gable(7.6, 1.6, 22.4, 10.4, 5.2, 2, TILE, M.brick, 2);
  k.add(3, 12, 6, () => { k.columnNow(12, 6, 6.2, 1.6, 1.5, M.brick, false); k.domeNow(12, 6, 7.8, 1.6, TILE, 0.9); });
  // old station building
  block(k, -4, -24, 22, -15, 0, 7, { floors: 2, wall: 0xecd9a2, trim: MARBLE, bay: 3.4, layer: 1, roofKind: 'hip', roof: TILE, rise: 1.6 });
};

REGISTRY.omonia_sq = k => {
  slab(k, circleRing(0, 0, 44, 24), 0xcfc9bf, 0.03);
  slab(k, circleRing(0, 0, 33, 24), 0xe9e2d2, 0.06);
  slab(k, circleRing(0, 0, 24, 24), M.park, 0.08);
  fountain(k, 0, 0, 15);
  for (const p of circleRing(0, 0, 28.5, 12)) tree(k, p[0], p[1], 2.4, M.plane);
};

// Technopolis: the old Gazi gasworks, brick halls, chimneys and gasholder frames.
REGISTRY.technopolis = k => {
  const brick = 0xb8745a, roof = 0x8f9aa0;
  slab(k, rectRing(-68, -44, 68, 44), 0xd6cdbd, 0.04);
  const hall = (a0: number, b0: number, a1: number, b1: number, h: number) => {
    k.add(1, (a0 + a1) / 2, (b0 + b1) / 2, () => {
      k.boxNow(a0, b0, a1, b1, 0, h, brick);
      for (const f of k.boxFaces(a0, b0, a1, b1)) { const n = Math.max(1, Math.round(f.len / 5)); for (let i = 0; i < n; i++) f.arch((i + 0.5) / n, 2, 1, h - 1.2, k.night ? 0xffcf7a : 0x4a3a34, k.night ? 0.8 : -0.3); }
      k.gableNow(a0 - 0.4, b0 - 0.4, a1 + 0.4, b1 + 0.4, h, (b1 - b0) * 0.28, roof, brick);
    });
  };
  hall(-60, -38, -10, -24, 7); hall(-60, -18, -18, -4, 8); hall(-4, -38, 40, -26, 6.5); hall(-56, 6, -26, 20, 7);
  for (const [a, b, h] of [[-12, -12, 34], [-2, -8, 28], [-34, 26, 30]]) k.add(2, a, b, () => { k.columnNow(a, b, 0, h, 1.5, brick, true); k.columnNow(a, b, h - 1.2, 1.2, 1.8, 0x8f5a48, true); });
  for (const [a, b, r] of [[30, 6, 15], [46, 28, 11], [6, 26, 12]]) k.add(2, a, b, () => {
    k.columnNow(a, b, 0, 5, r, 0x7a5a4e, true);
    const ctx = k.ctx; ctx.strokeStyle = k.sh.lit(0x6a4a40, 0.6); ctx.lineWidth = Math.max(k.px, 0.35 * k.s);
    const ring = circleRing(a, b, r, 12);
    for (const z of [10, 17]) { ctx.beginPath(); ring.forEach((p, i) => { const u = k.U(p[0], p[1]), v = k.V(p[0], p[1], z); if (i) ctx.lineTo(u, v); else ctx.moveTo(u, v); }); ctx.closePath(); ctx.stroke(); }
    for (const p of ring) { ctx.beginPath(); ctx.moveTo(k.U(p[0], p[1]), k.V(p[0], p[1], 0)); ctx.lineTo(k.U(p[0], p[1]), k.V(p[0], p[1], 17)); ctx.stroke(); }
  });
};

REGISTRY.polytechnic = k => {
  slab(k, rectRing(-62, -40, 62, 44), 0xe9e0cc, 0.04);
  slab(k, rectRing(-22, 8, 22, 38), M.park, 0.08);
  block(k, -18, -34, 18, 0, 0, 13, { floors: 2, wall: MARBLE, trim: WARM, bay: 4, layer: 1, win: 0x8f9cab, roofKind: 'hip', roof: 0xd3c4a8, rise: 2 });
  for (const s of [-1, 1]) block(k, Math.min(s * 30, s * 58), -6, Math.max(s * 30, s * 58), 34, 0, 9.5, { floors: 2, wall: 0xf2e9d6, trim: MARBLE, bay: 4, layer: 1, win: 0x8f9cab, roofKind: 'hip', roof: 0xd3c4a8, rise: 2 });
  if (k.facing(0, 1)) {
    k.steps(-8, 0, 8, 8, 0, 5, 0.6, 1, MARBLE, 2);
    portico(k, { a0: -7, a1: 7, b0: 0, b1: 5, z: 3, n: 4, colH: 8, colR: 0.5, entH: 1.5, rise: 2.6, layer: 3 });
  }
  for (const [a, b] of [[-14, 14], [14, 14], [-14, 30], [14, 30]]) palm(k, a, b, 9);
};

REGISTRY.national_arch_museum = k => {
  slab(k, rectRing(-70, -44, 70, 60), 0xe9e0cc, 0.04);
  slab(k, rectRing(-56, 16, -8, 54), M.park, 0.08); slab(k, rectRing(8, 16, 56, 54), M.park, 0.08);
  const wall = 0xefe4cc;
  block(k, -56, -38, 56, 6, 0, 11, { floors: 2, wall, trim: MARBLE, bay: 4.6, layer: 1, win: 0x8f9cab, roof: 0xd9d0bc });
  k.add(2, 0, -16, () => { for (const a of [-34, 0, 34]) k.hipNow(a - 14, -30, a + 14, -4, 11, 2.4, 0xb9c4c8); });
  if (k.facing(0, 1)) {
    k.box(-56.5, 6, 56.5, 10.6, 0, 1, MARBLE, MARBLE, 1, 0.5);
    k.colonnade(-55, 9.8, -11, 9.8, 10, 1, 7.6, 0.44, MARBLE, 2);
    k.colonnade(11, 9.8, 55, 9.8, 10, 1, 7.6, 0.44, MARBLE, 2);
    k.box(-56.5, 6, 56.5, 10.6, 8.6, 10.4, MARBLE, 0xd9d0bc, 3);
    portico(k, { a0: -8, a1: 8, b0: 6, b1: 15, z: 1.6, n: 4, colH: 9, colR: 0.56, entH: 1.6, rise: 2.8, layer: 4 });
  }
  for (const [a, b] of [[-46, 24], [-30, 40], [-16, 24], [16, 24], [30, 40], [46, 24], [-46, 48], [46, 48]]) palm(k, a, b, 10);
};

// Metropolitan Cathedral: twin bell towers on the west front (+b), central dome.
REGISTRY.mitropoli = k => {
  const st = 0xf0e6d2, band = 0xd9b98a, roof = 0x9fb0b8;
  slab(k, rectRing(-24, -26, 24, 40), 0xece4d0, 0.04);
  k.add(1, 0, -3, () => {
    k.boxNow(-11, -21, 11, 13, 0, 13.5, st, roof);
    for (const f of k.boxFaces(-11, -21, 11, 13)) { for (let z = 1.5; z < 13; z += 1.5) f.hline(z, band, 0.22, -0.04); const n = Math.max(2, Math.round(f.len / 5.5)); for (let i = 0; i < n; i++) f.arch((i + 0.5) / n, 1.5, 6, 11, k.night ? 0xffd58a : DARK, k.night ? 0.8 : -0.3); }
    k.gableBNow(-11.3, -21.3, 11.3, 13.3, 13.5, 2.6, roof, st);
  });
  k.add(2, 0, -24, () => { k.columnNow(0, -21.5, 0, 9, 4.4, st, false); k.coneNow(0, -21.5, 9, 4.6, 2.4, roof); }, -40);
  for (const s of [-1, 1]) k.add(2, s * 8.5, 15.5, () => {
    k.boxNow(s * 8.5 - 3, 12.5, s * 8.5 + 3, 18.5, 0, 22, st, roof);
    for (const f of k.boxFaces(s * 8.5 - 3, 12.5, s * 8.5 + 3, 18.5)) { for (let z = 1.5; z < 22; z += 1.5) f.hline(z, band, 0.22, -0.04); f.arch(0.5, 1.8, 15.5, 20, DARK, -0.35); f.arch(0.5, 1.4, 8, 12, DARK, -0.35); }
    k.domeNow(s * 8.5, 15.5, 22, 3.1, roof, 1.25);
  });
  k.add(3, 0, -3, () => { k.columnNow(0, -3, 15.4, 5.2, 5.2, st, false); k.domeNow(0, -3, 20.6, 5.5, roof, 0.95); });
  if (k.facing(0, 1)) k.add(2, 0, 19, () => { const f = k.face(-5, 18.6, 5, 18.6, 0, 1); k.boxNow(-5.5, 13, 5.5, 18.6, 0, 11, st, roof); if (f) for (const t of [0.2, 0.5, 0.8]) f.arch(t, 2.2, 0, 7.5, DARK, -0.35); }, 1);
  figure(k, 0, 32, 1.6, 3, 0x6f7f74, 0x6f7f74, 3); k.box(-1, 31, 1, 33, 0, 1.6, MARBLE, MARBLE, 2);
};

// Kapnikarea: an 11th-century cross-in-square church standing in the middle of Ermou.
REGISTRY.kapnikarea = k => {
  const br = 0xd3a67c, tile = M.tile[3];
  slab(k, circleRing(0, 0, 13, 14), 0xf0e6cc, 0.05);
  k.add(1, 0, 0, () => {
    k.boxNow(-6, -5, 5, 5, 0, 5.4, br);
    for (const f of k.boxFaces(-6, -5, 5, 5)) { for (let z = 0.9; z < 5.2; z += 1.1) f.hline(z, 0xba7f5c, 0.2, -0.04); f.arch(0.3, 1, 1.6, 4.2, DARK, -0.3); f.arch(0.7, 1, 1.6, 4.2, DARK, -0.3); }
    k.hipNow(-6.3, -5.3, 5.3, 5.3, 5.4, 1.4, tile);
  });
  k.add(2, 0, 0, () => {
    k.boxNow(-5, -2, 4.4, 2, 5.4, 7.2, br); k.gableNow(-5.2, -2.2, 4.6, 2.2, 7.2, 1.1, tile, br);
    k.boxNow(-2.2, -4.6, 1.8, 4.6, 5.4, 7.2, br); k.gableBNow(-2.4, -4.8, 2, 4.8, 7.2, 1.1, tile, br);
    k.columnNow(-0.2, 0, 7.8, 2.6, 1.9, br, false);
    if (k.lod >= 2) for (const d of [-1, 0, 1]) k.line(-0.2 + d * 0.8, d * 0.2, 8.3, -0.2 + d * 0.8, d * 0.2, 9.9, k.sh.lit(DARK, 0.3), 0.3);
    k.domeNow(-0.2, 0, 10.4, 2.1, tile, 0.9);
  });
  k.add(1, 6, 0, () => { for (const b of [-2.6, 0, 2.6]) { k.columnNow(5.2, b, 0, 3.6, 1.2, br, false); k.coneNow(5.2, b, 3.6, 1.3, 0.8, tile); } }, 2);
  k.add(2, -8, 0, () => { k.boxNow(-8.6, -4.6, -6, 4.6, 0, 4, br); k.gableBNow(-8.9, -4.9, -5.8, -0.2, 4, 1, tile, br); k.gableBNow(-8.9, 0.2, -5.8, 4.9, 4, 1, tile, br); }, -3);
};

REGISTRY.national_garden = k => {
  slab(k, rectRing(-16, -6, 16, 6), 0xe6dab8, 0.06);
  for (let i = -5; i <= 5; i++) if (i) { palm(k, i * 2.9, -4.4, 13 + (i % 2)); palm(k, i * 2.9, 4.4, 13 + ((i + 1) % 2)); }
  k.add(0, 24, 12, () => { k.discNow(24, 12, 0.1, 8, M.water, 1, k.night ? '#27496b' : undefined); k.discNow(22, 11, 0.12, 3.5, M.waterDeep, 1, k.night ? '#335f8a' : undefined); });
};
