// Ancient Athens, drawn in code. Dimensions are in metres and follow the real monuments
// closely enough to be recognised; the Parthenon is the scaffold-free ideal.
import type { Kit } from '../draw/kit';
import { M } from '../palette';
import { REGISTRY } from './registry';
import { DARK, MARBLE, SHADE, WARM, archWall, cavea, circleRing, figure, rectRing, slab, temple } from './helpers';

const POROS = M.poros;

REGISTRY.parthenon = k => {
  temple(k, { hl: 34.7, hw: 15.4, nL: 17, nW: 8, colH: 10.4, colR: 0.95, entH: 3.3, rise: 4.3 });
};

REGISTRY.hephaestus = k => {
  slab(k, rectRing(-22, -13, 22, 13), 0xd8c9a0);
  temple(k, { hl: 15.9, hw: 6.9, nL: 13, nW: 6, colH: 5.7, colR: 0.5, entH: 1.9, rise: 2.2, col: WARM, roofCol: 0xcdb89a });
};

REGISTRY.athena_nike = k => {
  k.box(-5.6, -4.2, 5.6, 4.2, 0, 1.2, POROS, WARM, 0);
  k.box(-2.6, -2.7, 2.6, 2.7, 1.2, 5.2, WARM, WARM, 1);
  for (const a of [-4.6, 4.6]) k.colonnade(a, -2.6, a, 2.6, 4, 1.2, 4, 0.27, MARBLE, 1);
  k.box(-5, -3, 5, 3, 5.2, 6.1, MARBLE, SHADE, 2);
  k.gable(-5.2, -3.2, 5.2, 3.2, 6.1, 1.2, 0xe6dfd0, WARM, 3);
};

// Erechtheion: caryatid porch on +b (south), great north porch on -b, east porch at +a.
REGISTRY.erechtheion = k => {
  slab(k, rectRing(-14, -15, 15, 11), 0xe2d6b8);
  k.box(-11, -5.5, 11, 5.5, 0, 7, WARM, WARM, 1);
  k.colonnade(12.6, -4.9, 12.6, 4.9, 6, 0, 6.6, 0.36, MARBLE, 1);
  k.box(11, -5.6, 13.3, 5.6, 6.6, 7.6, MARBLE, SHADE, 2);
  k.gable(-11.4, -5.9, 13.6, 5.9, 7.6, 2.2, 0xe6dfd0, WARM, 3);
  // north porch
  k.colonnade(-10.6, -12.6, -3.8, -12.6, 4, 0, 7.6, 0.42, MARBLE, 1);
  k.column(-10.6, -9.2, 0, 7.6, 0.42, MARBLE, 1); k.column(-3.8, -9.2, 0, 7.6, 0.42, MARBLE, 1);
  k.box(-11.3, -13.3, -3.1, -5.5, 7.6, 8.5, MARBLE, SHADE, 2);
  k.gableB(-11.6, -13.6, -2.8, -5.5, 8.5, 1.7, 0xe6dfd0, WARM, 3, -1);
  // porch of the maidens
  k.box(-10.6, 5.5, -4.4, 9.1, 0, 1.8, MARBLE, MARBLE, 1);
  const maid = (a: number, b: number) => (k.lod >= 2 ? figure(k, a, b, 1.8, 2.4, MARBLE, WARM, 1) : k.column(a, b, 1.8, 2.4, 0.28, MARBLE, 1));
  for (const a of [-10, -8.3, -6.7, -5]) maid(a, 8.6);
  maid(-10, 7); maid(-5, 7);
  k.box(-10.9, 5.5, -4.1, 9.4, 4.2, 4.95, MARBLE, SHADE, 1, 4);
};

// Propylaea: front is +b (west). Central hall with hexastyle Doric fronts, two wings.
REGISTRY.propylaea = k => {
  slab(k, rectRing(-5, 9, 5, 24), 0xe6dcc4);
  k.steps(-10.8, -12.4, 10.8, 9.6, 0, 3, 0.45, 0.6, MARBLE, 0);
  const z = 1.35;
  k.colonnade(-9, 8.2, 9, 8.2, 6, z, 8.8, 0.78, MARBLE, 1);
  k.colonnade(-9, -11, 9, -11, 6, z, 8.6, 0.74, MARBLE, 1);
  k.box(-10.4, -9.5, -9.2, 6.2, z, z + 8.8, WARM, WARM, 1);
  k.box(9.2, -9.5, 10.4, 6.2, z, z + 8.8, WARM, WARM, 1);
  k.box(-9.2, -3.6, 9.2, -2.6, z, z + 8.8, WARM, WARM, 1);
  k.add(2, 0, 0, () => {
    k.boxNow(-10.6, -12, 10.6, 9.2, z + 8.8, z + 10.6, MARBLE, SHADE);
    k.gableBNow(-10.9, -12.3, 10.9, 9.5, z + 10.6, 3, 0xe6dfd0, WARM);
  });
  // Pinakotheke (north wing) and the smaller south wing
  k.box(-25, -3, -11.6, 11.5, 0.6, 7.6, WARM, WARM, 1);
  k.hip(-25.4, -3.4, -11.2, 11.9, 7.6, 1.8, 0xe6dfd0, 2);
  k.colonnade(-11, 3, -11, 10.5, 3, 0.9, 5.8, 0.45, MARBLE, 1);
  k.box(11.6, 3, 19.5, 11.5, 0.6, 7.2, WARM, WARM, 1);
  k.colonnade(11, 3.6, 11, 10.5, 3, 0.9, 5.8, 0.45, MARBLE, 1);
  k.box(11.2, 2.6, 19.9, 11.9, 7.2, 8, MARBLE, SHADE, 2);
};

// Odeon of Herodes Atticus: steep marble cavea against the rock, three-storey arcaded stage wall.
REGISTRY.herodes_atticus = k => {
  slab(k, rectRing(-40, -30, 40, 16), 0xdccba4);
  slab(k, circleRing(0, 5, 9.5, 16), 0xefe9dc, 0.1);
  k.add(0, 0, 5, () => { k.discNow(0, 5, 0.14, 6.2, 0xcfc6b4); k.discNow(0, 5, 0.16, 3.2, 0xf4eee0); });
  cavea(k, 0, 5, 9.5, 184, 12, { tiers: 15, depth: 28, rise: 20, seat: MARBLE, riser: SHADE, wall: POROS, layer: 1 });
  k.box(-17.5, 5.5, 17.5, 9, 0, 1.3, WARM, MARBLE, 1);
  const top = (a: number) => { const x = Math.abs(a); return x < 15 ? 25 : x < 18 ? 25 - (x - 15) * 2.4 : x < 27 ? 17.6 : x < 30 ? 17.6 - (x - 27) * 2 : 11.4; };
  const ops = [];
  for (const c of [-31, -22, -13, -4.5, 4.5, 13, 22, 31]) ops.push({ c, w: 4.4, z0: 1.3, z1: 8.4, round: true });
  for (const c of [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5]) ops.push({ c, w: 3.4, z0: 10.6, z1: 15.6, round: true });
  for (const c of [-9, 0, 9]) ops.push({ c, w: 3, z0: 18, z1: 22.6, round: true });
  archWall(k, -37, 37, 9, 3.2, 0, 25, POROS, ops, 1, top);
  // side returns of the stage building
  k.box(-37, 3, -33.5, 9, 0, 11.4, POROS, WARM, 1);
  k.box(33.5, 3, 37, 9, 0, 11.4, POROS, WARM, 1);
};

// Theatre of Dionysus: the worn lower tiers, a grassed upper slope, the orchestra and stage ruins.
REGISTRY.theatre_dionysus = k => {
  slab(k, rectRing(-46, -40, 46, 20), 0xd9c89e);
  cavea(k, 0, 6, 28, 196, 10, { tiers: 3, depth: 20, rise: 8, seat: 0xbdb486, riser: 0xa9a074, wall: POROS, z0: 6.5, layer: 1 });
  cavea(k, 0, 6, 11, 200, 12, { tiers: 9, depth: 17, rise: 6.5, seat: WARM, riser: SHADE, wall: POROS, layer: 2 });
  slab(k, circleRing(0, 6, 11, 16), 0xe9e0c8, 0.1);
  k.add(0, 0, 6, () => { k.poly([0, 0, 0.14, 5.5, 6, 0.14, 0, 12, 0.14, -5.5, 6, 0.14], 0xcbbfa4, 0.95); });
  k.box(-15, 12.5, 15, 15.5, 0, 1.4, WARM, MARBLE, 2);
  k.box(-21, 16.5, -6, 19, 0, 0.9, POROS, WARM, 2); k.box(5, 16.5, 22, 19, 0, 1.2, POROS, WARM, 2);
  for (const a of [-12, -7, 6, 11, 16]) k.column(a, 17.6, 1, 1.2 + ((a * 7) % 3 + 3) % 3, 0.4, MARBLE, 2);
};

// Stoa of Attalos: two-storey colonnade facing +b (the Agora), tiled roof.
REGISTRY.stoa_attalos = k => {
  const hl = 57.5, tile = M.tile[1];
  k.box(-hl - 0.6, -10.6, hl + 0.6, 10.8, 0, 0.6, MARBLE, MARBLE, 0);
  if (k.facing(0, 1)) {
    k.box(-hl, -10, hl, -1, 0.6, 11.2, 0xe9dec4, WARM, 1);
    const n = k.lod <= 1 ? 12 : 23;
    k.colonnade(-hl + 1, 9.4, hl - 1, 9.4, n, 0.6, 5, 0.44, MARBLE, 1);
    if (k.lod >= 2) k.colonnade(-hl + 3, 4.2, hl - 3, 4.2, 11, 0.6, 5, 0.38, WARM, 1);
    k.box(-hl, -1, hl, 10.2, 5.6, 6.35, MARBLE, WARM, 2);
    k.box(-hl, 9.1, hl, 9.7, 6.35, 7.25, WARM, MARBLE, 3);
    k.colonnade(-hl + 1, 9.4, hl - 1, 9.4, n, 6.35, 3.9, 0.3, MARBLE, 3);
    k.box(-hl, -1, hl, 10.2, 10.25, 11.2, MARBLE, SHADE, 4);
  } else {
    k.add(1, 0, 0, () => {
      k.boxNow(-hl, -10, hl, 10.2, 0.6, 11.2, 0xe9dec4, WARM);
      if (k.lod >= 2) for (const f of k.boxFaces(-hl, -10, hl, 10.2)) { f.bays(Math.round(f.len / 5.4), 0.8, 3, 4.4, DARK, -0.2); f.bays(Math.round(f.len / 5.4), 0.8, 7.6, 9, DARK, -0.2); }
    });
  }
  k.gable(-hl - 0.7, -10.7, hl + 0.7, 10.9, 11.2, 3.3, tile, WARM, 5);
};

// Tower of the Winds: octagonal marble clock tower with the frieze of the eight winds.
REGISTRY.tower_of_winds = k => {
  const oct = (r: number) => circleRing(0, 0, r, 8, Math.PI / 8, Math.PI / 8 + Math.PI * 2);
  k.prism(oct(5.4), 0, 0.4, MARBLE, MARBLE, 0, -2); k.prism(oct(4.8), 0.4, 0.8, MARBLE, MARBLE, 0, -1);
  const ring = oct(4.1);
  k.add(1, 0, 0, () => {
    k.prismNow(ring, 0.8, 12.9, WARM, SHADE);
    for (let i = 0; i < 8; i++) {
      const p = ring[i], q = ring[(i + 1) % 8];
      const f = k.face(p[0], p[1], q[0], q[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      if (!f) continue;
      f.rect(0, 1, 10.4, 12.3, 0x9db0c2, -0.02);
      if (k.lod >= 2) { f.rect(0.2, 0.8, 10.9, 11.6, 0xe9e2d0, 0.05); f.hline(10.3, MARBLE, 0.2, 0.1); f.rect(0.05, 0.95, 1.2, 1.5, SHADE); }
    }
    k.coneNow(0, 0, 12.9, 4.6, 1.9, 0xe6dfd0);
  });
  k.column(0, 5.6, 0, 6.2, 1.9, WARM, 1);
  for (const [a, b] of [[-4.8, -3.2], [-3.2, -4.8], [4.8, -3.2], [3.2, -4.8]]) k.column(a, b, 0.4, 4.2, 0.26, MARBLE, 1);
};

// Hadrian's Arch: a single archway below, an open Corinthian screen with a pediment above.
REGISTRY.hadrians_arch = k => {
  slab(k, rectRing(-9, -5, 9, 5), 0xe6dcc4);
  archWall(k, -6.75, 6.75, -1.15, 2.3, 0, 10.3, MARBLE, [{ c: 0, w: 6.1, z0: 0, z1: 8.7, round: true }], 1);
  for (const a of [-6.2, -2.3, 2.3, 6.2]) k.box(a - 0.35, -0.5, a + 0.35, 0.5, 10.3, 15.4, MARBLE, MARBLE, 2);
  k.box(-6.75, -0.8, 6.75, 0.8, 15.4, 16.3, MARBLE, SHADE, 3);
  k.gable(-2.9, -0.9, 2.9, 0.9, 16.3, 1.6, MARBLE, WARM, 4);
  for (const a of [-6.2, 6.2]) k.box(a - 0.5, -1.5, a + 0.5, 1.5, 0, 0.6, SHADE, MARBLE, 1);
};

// Temple of Olympian Zeus: the fifteen standing Corinthian columns and the one that fell in 1852.
REGISTRY.olympieion = k => {
  k.box(-55, -21.5, 55, 21.5, 0, 0.5, 0xdcccaa, 0xe4d8ba, 0);
  k.box(-54, -20.5, 54, 20.5, 0.5, 1, WARM, 0xe8dec4, 0, 1);
  const H = 17.2, R = 0.95, z = 1;
  const col = (a: number, b: number) => {
    k.column(a, b, z, H, R, MARBLE, 1);
    k.box(a - 1.25, b - 1.25, a + 1.25, b + 1.25, z + H, z + H + 1.3, WARM, MARBLE, 2);
  };
  const cluster: [number, number][] = [];
  for (const a of [33, 39.5, 46, 52.5]) { cluster.push([a, 19.5], [a, 13.5]); }
  cluster.push([52.5, 7.5], [52.5, 1.5], [46, 7.5], [39.5, 7.5], [52.5, -4.5]);
  for (const [a, b] of cluster) col(a, b);
  col(-38, 19.5); col(-31.5, 13.5);
  k.box(31.8, 18.3, 53.7, 20.7, z + H + 1.3, z + H + 3, MARBLE, SHADE, 3);
  k.box(31.8, 12.3, 53.7, 14.7, z + H + 1.3, z + H + 3, MARBLE, SHADE, 3);
  k.box(51.3, -5.7, 53.7, 12.3, z + H + 1.3, z + H + 3, MARBLE, SHADE, 3);
  // the fallen column: a row of toppled drums
  for (let i = 0; i < 10; i++) k.box(-24 + i * 1.75, 24 + i * 0.25, -22.7 + i * 1.75, 26 + i * 0.25, 0.2, 2, WARM, MARBLE, 1);
};

// Philopappos Monument: the concave two-storey facade, its right third lost.
REGISTRY.philopappos_monument = k => {
  slab(k, circleRing(0, 4, 9, 12), 0xdccba4);
  const R = 9.5, N = 5, phi = 0.62, T = 1.7;
  const pt = (i: number, off: number): [number, number] => { const th = -phi + (2 * phi * i) / N; return [(R + off) * Math.sin(th), R - (R + off) * Math.cos(th)]; };
  const tops = [7.2, 10.9, 11.9, 6.3, 4.2];
  for (let i = 0; i < N; i++) {
    const p0 = pt(i, 0), p1 = pt(i + 1, 0), q0 = pt(i, T), q1 = pt(i + 1, T);
    const ma = (p0[0] + p1[0]) / 2, mb = (p0[1] + p1[1]) / 2;
    k.add(1, ma, mb, () => {
      k.prismNow([q0, q1, p1, p0], 0, tops[i], WARM, MARBLE);
      const f = k.face(p0[0], p0[1], p1[0], p1[1], -ma, R - mb);
      if (!f || k.lod < 2) return;
      f.rect(0, 1, 0, 0.9, SHADE);
      f.rect(0.04, 0.96, 1.3, 3.7, 0xd9c7a2, -0.05).hline(4.1, MARBLE, 0.35, 0.12);
      if (i === 2) { f.arch(0.5, 2.2, 5.2, 10.4, DARK, -0.3); f.rect(0.4, 0.6, 5.4, 8, MARBLE, 0.1); }
      if (i === 1) { f.rect(0.25, 0.75, 5.2, 9, DARK, -0.3); f.rect(0.4, 0.6, 5.4, 7.6, MARBLE, 0.1); }
      if (i === 1 || i === 2) f.rect(0, 0.07, 4.3, tops[i] - 0.5, MARBLE, 0.12).rect(0.93, 1, 4.3, tops[i] - 0.5, MARBLE, 0.12);
    });
  }
};

// Prison of Socrates: three barred doorways cut into the rock of Philopappos Hill.
REGISTRY.socrates_prison = k => {
  slab(k, [[-12, 0], [12, 0], [10.5, 6], [-10.5, 6]], 0xe2d2ae);
  const rock = [[-12.5, -3.5], [-10, -8], [-4, -9.6], [3, -9], [9.5, -7.6], [12, -3], [11, 0], [-11, 0]];
  k.add(1, 0, -4, () => {
    k.prismNow(rock, 0, 6.6, M.rock, M.rockPale);
    k.prismNow([[-8, -7.5], [-1, -8.6], [6, -7.6], [8, -3], [-7, -2.4]], 6.6, 8.8, M.rockDark, M.rockPale);
    k.prismNow([[-3, -7], [3, -7.2], [4, -4], [-3.5, -3.6]], 8.8, 10, M.rock, 0xe9dcbc);
    // scrub on top
    for (const [a, b, r] of [[-9, -4, 1.3], [8.5, -4.5, 1.5], [-5.5, -1.2, 1], [6.8, -1.4, 0.9]]) k.domeNow(a, b, 6.6, r, M.scrub, 0.7);
    const f = k.face(-11, 0, 11, 0, 0, 1);
    if (!f) return;
    f.rect(0.03, 0.97, 0, 5.9, 0xd2bf98, 0.04);
    f.rect(0.03, 0.97, 5.5, 5.9, M.rockDark);
    for (const c of [-6.4, 0, 6.4]) {
      const t = (c + 11) / 22, w = 0.85 / 22;
      f.rect(t - w * 1.25, t + w * 1.25, 0, 2.95, 0xbfa97f, -0.05);
      f.rect(t - w, t + w, 0, 2.7, 0x241c14, -0.6);
      if (k.lod >= 2) {
        for (let i = -2; i <= 2; i++) f.rect(t + (i * w) / 2.6 - 0.0035, t + (i * w) / 2.6 + 0.0035, 0, 2.7, 0x7d8388, 0.1);
        f.rect(t - w, t + w, 1.25, 1.36, 0x7d8388, 0.1).rect(t - w, t + w, 2.3, 2.4, 0x7d8388, 0.1);
      }
    }
    if (k.lod >= 2) for (let i = 0; i < 9; i++) f.rect(0.1 + i * 0.1, 0.1 + i * 0.1 + 0.02, 4.1, 4.55, 0x5a4a38, -0.3);
  });
  // rope posts in front
  if (k.lod >= 3) for (let a = -9; a <= 9; a += 3) k.column(a, 5.2, 0, 1, 0.09, 0x6b5a48, 2);
};

REGISTRY.roman_agora = k => {
  slab(k, rectRing(-50, -38, 50, 40), 0xddcda6);
  slab(k, rectRing(-38, -28, 38, 28), 0xe8dcbc, 0.08);
  // Gate of Athena Archegetis on the west (+b)
  for (const a of [-4.8, -1.6, 1.6, 4.8]) k.column(a, 39, 0.3, 7.9, 0.6, WARM, 1);
  k.box(-5.8, 38, 5.8, 40, 8.2, 9.6, WARM, SHADE, 2);
  k.gableB(-6, 37.6, 6, 40.2, 9.6, 1.9, WARM, 0xd9c7a2, 3);
  // surviving peristyle columns
  for (let a = -36; a <= 36; a += 6) { if ((a * 13) % 5 !== 0) k.column(a, -27, 0.2, a % 12 === 0 ? 4.6 : 2.2, 0.36, MARBLE, 1); }
  for (let b = -22; b <= 22; b += 6) k.column(-37, b, 0.2, b % 12 === 0 ? 4.6 : 1.4, 0.36, MARBLE, 1);
  k.box(-40, 27, -8, 28.4, 0, 0.9, POROS, WARM, 1); k.box(10, -30, 40, -28.6, 0, 1.2, POROS, WARM, 1);
};

REGISTRY.hadrians_library = k => {
  slab(k, rectRing(-42, -44, 42, 44), 0xdccba4);
  slab(k, rectRing(-12, -24, 12, 14), 0xb9c79a, 0.08);
  k.box(-41, 36, -5, 38, 0, 9.4, POROS, WARM, 1);
  k.box(5, 36, 41, 38, 0, 3.2, POROS, WARM, 1);
  for (const a of [-37, -32, -27, -22, -17, -12, -7]) {
    k.column(a, 39.6, 1.2, 8, 0.45, 0xd9d2c4, 1);
    k.box(a - 0.8, 38, a + 0.8, 40.4, 9.2, 10.2, WARM, MARBLE, 2);
    k.box(a - 0.7, 38.9, a + 0.7, 40.3, 0, 1.2, WARM, MARBLE, 0);
  }
  for (const a of [-3.6, 3.6]) k.column(a, 42.6, 0.6, a < 0 ? 9 : 3, 0.5, MARBLE, 1);
  k.box(-41, -44, -39.4, 36, 0, 2.6, POROS, WARM, 1); k.box(39.4, -44, 41, 36, 0, 1.6, POROS, WARM, 1);
  k.box(-41, -44, 41, -42.4, 0, 4.2, POROS, WARM, 1);
  for (const [a, b] of [[-10, -6], [10, -6], [-10, 6], [10, 6]]) k.column(a, b, 0.2, 2.2, 0.4, MARBLE, 1);
};

REGISTRY.lysicrates = k => {
  slab(k, circleRing(0, 0, 7, 12), 0xb9c79a);
  k.box(-1.5, -1.5, 1.5, 1.5, 0, 4, POROS, WARM, 1);
  k.add(2, 0, 0, () => {
    k.columnNow(0, 0, 4, 3.6, 1.35, MARBLE, false);
    if (k.lod >= 2) for (const d of [-0.9, -0.3, 0.3, 0.9]) k.line(d, d * 0.2, 4, d, d * 0.2, 7.6, k.sh.lit(SHADE, 0.4), 0.12);
    k.columnNow(0, 0, 7.6, 0.5, 1.5, WARM, true);
    k.coneNow(0, 0, 8.1, 1.5, 0.9, MARBLE);
    k.columnNow(0, 0, 9, 1, 0.25, WARM, true);
  });
};

REGISTRY.kerameikos = k => {
  slab(k, [[-40, -22], [38, -26], [42, 20], [-36, 24]], 0xd4c692);
  slab(k, [[-36, -2], [38, -5], [38, 1], [-36, 4]], 0xe6dab6, 0.08);
  k.box(-34, -16, 6, -14.6, 0, 1.6, POROS, WARM, 1); k.box(6, -16, 7.6, 2, 0, 1.2, POROS, WARM, 1);
  k.box(-20, 10, 30, 11.4, 0, 1.1, POROS, WARM, 1);
  const st: [number, number, number][] = [[-22, 6, 2.6], [-14, 7, 2], [-6, 6.4, 3], [4, 6, 2.2], [12, 6.8, 2.8], [22, 6, 1.8], [-10, -6, 2.4], [16, -7, 2]];
  for (const [a, b, h] of st) { k.box(a - 0.5, b - 0.2, a + 0.5, b + 0.2, 0, h, MARBLE, WARM, 1); k.box(a - 0.8, b - 0.5, a + 0.8, b + 0.5, 0, 0.35, WARM, WARM, 0); }
  k.column(28, -8, 0, 3, 0.5, WARM, 1); k.box(27, -8.6, 29.4, -7.4, 3, 4.1, MARBLE, MARBLE, 2);
};

REGISTRY.areopagus = k => {
  const pale = 0xd6cab2;
  k.prism([[-18, -6], [-10, -11], [4, -12], [16, -8], [19, 2], [10, 9], [-6, 10], [-17, 5]], 0, 2.6, M.cliff, pale, 0);
  k.prism([[-11, -5], [-2, -8], [10, -6], [13, 1], [5, 6], [-8, 5]], 2.6, 4.6, M.cliff, 0xe2d8c2, 1);
  k.prism([[-4, -3], [5, -4], [7, 1], [-3, 2.4]], 4.6, 5.6, M.cliff, 0xe9e0cc, 2);
  for (let i = 0; i < 6; i++) k.box(-16 + i * 0.9, 6 + i * 0.5, -13.5 + i * 0.9, 7.6 + i * 0.5, 0, 0.4 + i * 0.4, SHADE, WARM, 1);
};

// Pnyx: the bema cut from the rock, the long scarp behind it and the retaining wall below.
REGISTRY.pnyx = k => {
  slab(k, circleRing(0, -2, 44, 18, 0, Math.PI), 0xdccb9e);
  k.box(-40, -5, 40, -3.6, 0, 3.2, M.cliff, 0xe2d8c2, 1);
  k.box(-5, -3.6, 5, 2.4, 0, 1.1, 0xd6cab2, 0xe6dcc8, 1);
  k.box(-1.9, -3.6, 1.9, -0.4, 1.1, 3, 0xd6cab2, 0xe9e0cc, 2);
  for (let i = 0; i < 3; i++) k.box(-3.2 + i * 0.5, 2.4 + i * 0.8, 3.2 - i * 0.5, 3.2 + i * 0.8, 0, 0.8 - i * 0.26, 0xd6cab2, 0xe6dcc8, 1);
  const pts = circleRing(0, -2, 44, 13, 0.12, Math.PI - 0.12);
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1];
    k.prism([p, q, [q[0] * 1.035, q[1] * 1.035 + 0.07], [p[0] * 1.035, p[1] * 1.035 + 0.07]], -2.4, 0.5, POROS, WARM, 1);
  }
};
