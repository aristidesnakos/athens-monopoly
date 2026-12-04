// Generic building typologies and trees, painted in iso-unit space.
import { K, rotX, rotY } from '../projection';
import { M, type Shader } from '../palette';
import { Style, Species, type BItem, type TItem } from '../scene';
import { STEP } from '../terrain';
import { bright, Kit } from './kit';
import { hashf } from '../prng';

const RX: number[] = [], RY: number[] = [];
const fIdx: number[] = [], fDepth: number[] = [], fB: number[] = [], fLen: number[] = [];
const kit = new Kit();

const LIT = ['#ffd98a', '#ffc56a', '#ffe7b0', '#cfe4ff', '#ffb45a'];

export function drawBuilding(ctx: CanvasRenderingContext2D, b: BItem, r: number, sh: Shader, lod: number, px: number): void {
  const ring = b.ring, n = ring.length, night = sh.pal.night;
  for (let i = 0; i < n; i++) { RX[i] = rotX(ring[i][0], ring[i][1], r); RY[i] = rotY(ring[i][0], ring[i][1], r); }
  const z0 = b.z0, z1 = z0 + b.h, zb = z0 > 0 ? z0 - STEP * 0.7 : z0;

  if (b.style === Style.Church && lod >= 1) { drawChurch(ctx, b, r, sh, lod, px); return; }

  // visible faces, far to near
  let nf = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = RX[j] - RX[i], dy = RY[j] - RY[i];
    const nx = dy * b.sg, ny = -dx * b.sg;
    if (nx + ny <= 0) continue;
    const len = Math.hypot(dx, dy) || 1;
    const d = RX[i] + RY[i] + RX[j] + RY[j];
    let k = nf++;
    while (k > 0 && fDepth[k - 1] > d) { fIdx[k] = fIdx[k - 1]; fDepth[k] = fDepth[k - 1]; fB[k] = fB[k - 1]; fLen[k] = fLen[k - 1]; k--; }
    fIdx[k] = i; fDepth[k] = d; fB[k] = bright(nx / len, ny / len, 0); fLen[k] = len;
  }

  const detail = lod >= 2 && b.style !== Style.Ruin && b.style !== Style.Shed;
  for (let f = 0; f < nf; f++) {
    const i = fIdx[f], j = (i + 1) % n;
    const ua = (RX[i] - RY[i]) * 0.5, va = (RX[i] + RY[i]) * 0.25, ub = (RX[j] - RY[j]) * 0.5, vb = (RX[j] + RY[j]) * 0.25;
    ctx.beginPath();
    ctx.moveTo(ua, va - zb * K); ctx.lineTo(ub, vb - zb * K); ctx.lineTo(ub, vb - z1 * K); ctx.lineTo(ua, va - z1 * K); ctx.closePath();
    ctx.fillStyle = sh.lit(b.wall, fB[f]); ctx.fill();
    if (detail && fLen[f] > 2.2 && fLen[f] > px * 7) facade(ctx, b, sh, lod, f, ua, va, ub, vb, z0, fLen[f], fB[f], night);
    else if (night && lod === 1 && fLen[f] > 5) nightSpecks(ctx, b, f, ua, va, ub, vb, z0);
  }

  // roof
  if (b.style === Style.House || (b.style === Style.Cyclades && b.roof !== 0xf1ece0) || (b.style === Style.Civic && M.tile.includes(b.roof))) {
    tileRoof(ctx, b, r, sh, lod, px);
  } else {
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const u = (RX[i] - RY[i]) * 0.5, v = (RX[i] + RY[i]) * 0.25 - z1 * K; if (i) ctx.lineTo(u, v); else ctx.moveTo(u, v); }
    ctx.closePath();
    ctx.fillStyle = sh.lit(b.roof, 1); ctx.fill();
    if (lod >= 2 && b.style !== Style.Ruin) {
      ctx.strokeStyle = sh.lit(b.wall, 0.95); ctx.lineWidth = Math.max(0.45, px * 0.9); ctx.lineJoin = 'miter'; ctx.stroke();
      if (lod >= 3 || b.area > 300) roofClutter(ctx, b, r, sh, lod, px);
    }
  }
  if (b.style === Style.Ruin && lod >= 2) ruinColumns(ctx, b, r, sh, px);
}

const TILE_SET = new Set<number>(M.tile);

/** Far level of detail: two wall tones and a roof, three fills per building. */
export function drawBuildingFar(ctx: CanvasRenderingContext2D, b: BItem, r: number, sh: Shader): void {
  const ring = b.ring, n = ring.length;
  const c = r === 0 || r === 3 ? 1 : -1, sw = r === 1 || r === 3;
  const z0 = b.z0, z1k = (z0 + b.h + (TILE_SET.has(b.roof) ? 1 : 0)) * K, z0k = (z0 > 0 ? z0 - STEP * 0.7 : z0) * K;
  let anyL = false, anyR = false;
  // rotated coords without function calls: r0 (x,y) r1 (-y,x) r2 (-x,-y) r3 (y,-x)
  for (let i = 0; i < n; i++) {
    const x = ring[i][0], y = ring[i][1];
    if (sw) { RX[i] = -y * c * -1; RY[i] = x * c * -1; } else { RX[i] = x * c; RY[i] = y * c; }
  }
  if (sw) for (let i = 0; i < n; i++) { const x = ring[i][0], y = ring[i][1]; if (r === 1) { RX[i] = -y; RY[i] = x; } else { RX[i] = y; RY[i] = -x; } }
  const left = PATH_L, right = PATH_R;
  left.length = 0; right.length = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const dx = RX[j] - RX[i], dy = RY[j] - RY[i];
    const nx = dy * b.sg, ny = -dx * b.sg;
    if (nx + ny <= 0) continue;
    const arr = ny * 0.6 - nx * 0.25 > 0 ? left : right;
    arr.push((RX[i] - RY[i]) * 0.5, (RX[i] + RY[i]) * 0.25, (RX[j] - RY[j]) * 0.5, (RX[j] + RY[j]) * 0.25);
  }
  for (let pass = 0; pass < 2; pass++) {
    const arr = pass ? left : right;
    if (!arr.length) continue;
    ctx.beginPath();
    for (let q = 0; q < arr.length; q += 4) {
      ctx.moveTo(arr[q], arr[q + 1] - z0k); ctx.lineTo(arr[q + 2], arr[q + 3] - z0k); ctx.lineTo(arr[q + 2], arr[q + 3] - z1k); ctx.lineTo(arr[q], arr[q + 1] - z1k);
    }
    ctx.fillStyle = sh.lit(b.wall, pass ? 0.74 : 0.14); ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo((RX[0] - RY[0]) * 0.5, (RX[0] + RY[0]) * 0.25 - z1k);
  for (let i = 1; i < n; i++) ctx.lineTo((RX[i] - RY[i]) * 0.5, (RX[i] + RY[i]) * 0.25 - z1k);
  ctx.fillStyle = sh.lit(b.roof, 1); ctx.fill();
  void anyL; void anyR;
}
const PATH_L: number[] = [], PATH_R: number[] = [];

function rectPath(ctx: CanvasRenderingContext2D, ua: number, va: number, ub: number, vb: number, t0: number, t1: number, za: number, zb: number): void {
  const u0 = ua + (ub - ua) * t0, v0 = va + (vb - va) * t0, u1 = ua + (ub - ua) * t1, v1 = va + (vb - va) * t1;
  ctx.moveTo(u0, v0 - za * K); ctx.lineTo(u1, v1 - za * K); ctx.lineTo(u1, v1 - zb * K); ctx.lineTo(u0, v0 - zb * K); ctx.closePath();
}

function nightSpecks(ctx: CanvasRenderingContext2D, b: BItem, f: number, ua: number, va: number, ub: number, vb: number, z0: number): void {
  const k = Math.min(4, b.floors);
  ctx.beginPath();
  let any = false;
  for (let i = 0; i < k; i++) {
    const h = hashf(b.seed, f, i);
    if (h > 0.55) continue;
    const t = 0.15 + hashf(b.seed, i, f + 9) * 0.6, z = z0 + 1.2 + Math.floor(hashf(b.seed, f + 3, i) * b.floors) * 3.2;
    if (z + 1.6 > z0 + b.h) continue;
    rectPath(ctx, ua, va, ub, vb, t, t + 0.14, z, z + 1.5); any = true;
  }
  if (any) { ctx.fillStyle = LIT[b.seed % 3]; ctx.fill(); }
}

function facade(ctx: CanvasRenderingContext2D, b: BItem, sh: Shader, lod: number, f: number, ua: number, va: number, ub: number, vb: number, z0: number, len: number, fb: number, night: boolean): void {
  const nfl = b.floors, fh = b.h / nfl, seed = b.seed;
  const litFrac = sh.pal.litFrac;
  const lit: number[] = [];
  const win = sh.lit(night ? 0x26344f : M.window, night ? 1 : 0.35 + fb * 0.4);
  const R = (t0: number, t1: number, za: number, zb: number) => rectPath(ctx, ua, va, ub, vb, t0, t1, z0 + za, z0 + zb);
  const fill = (css: string) => { ctx.fillStyle = css; ctx.fill(); };

  switch (b.style) {
    case Style.Glass: {
      // curtain wall: spandrel lines per floor, mullions, a diagonal reflection
      ctx.beginPath();
      for (let k = 1; k <= nfl; k++) R(0, 1, k * fh - 0.35, k * fh);
      fill(sh.lit(M.glassFrame, fb * 0.8 + 0.1));
      const nb = Math.max(1, Math.floor(len / 2.4));
      if (lod >= 3) { ctx.beginPath(); for (let i = 1; i < nb; i++) R(i / nb - 0.012, i / nb + 0.012, 0, b.h); fill(sh.lit(M.glassFrame, fb * 0.7)); }
      ctx.beginPath(); R(0.08, 0.3, b.h * 0.35, b.h * 0.95); R(0.36, 0.44, b.h * 0.2, b.h * 0.8);
      fill(night ? 'rgba(120,150,210,0.10)' : 'rgba(255,255,255,0.16)');
      if (litFrac > 0) {
        ctx.beginPath(); let any = false;
        for (let k = 0; k < nfl; k++) for (let i = 0; i < nb; i++) if (hashf(seed, k * 97 + i, f) < litFrac * 0.9) { R(i / nb + 0.01, (i + 1) / nb - 0.01, k * fh + 0.2, (k + 1) * fh - 0.5); any = true; }
        if (any) fill(LIT[(seed >> 3) % 2 ? 3 : 2]);
      }
      return;
    }
    case Style.Office: {
      const nb = Math.max(1, Math.floor(len / 3));
      ctx.beginPath();
      for (let k = 1; k < nfl; k++) R(0.04, 0.96, k * fh + 0.95, k * fh + 2.45);
      fill(win);
      if (lod >= 3) { ctx.beginPath(); for (let i = 1; i < nb; i++) R(i / nb - 0.01, i / nb + 0.01, fh + 0.9, b.h - 0.6); fill(sh.lit(b.wall, fb)); }
      shopfront(ctx, b, sh, f, R, fill, len, fb, night);
      if (litFrac > 0) {
        ctx.beginPath(); let any = false;
        for (let k = 1; k < nfl; k++) for (let i = 0; i < nb; i++) if (hashf(seed, k * 97 + i, f) < litFrac * 0.7) { R(0.04 + (i / nb) * 0.92, 0.04 + ((i + 1) / nb) * 0.92 - 0.01, k * fh + 0.95, k * fh + 2.45); any = true; }
        if (any) fill(LIT[2]);
      }
      return;
    }
    case Style.Civic: {
      const nb = Math.max(1, Math.floor(len / 4.2));
      ctx.beginPath(); R(0, 1, 0, Math.min(1.1, b.h * 0.2)); fill(sh.lit(M.stoneDark, fb));
      ctx.beginPath();
      for (let k = 0; k < nfl; k++) for (let i = 0; i < nb; i++) {
        const c = (i + 0.5) / nb, hw = 0.55 / len;
        R(c - hw, c + hw, k * fh + 1.0, k * fh + Math.min(fh - 0.5, 2.9));
        if (litFrac > 0 && hashf(seed, k * 97 + i, f) < litFrac * 0.5) lit.push(c - hw, c + hw, k * fh + 1.0, k * fh + Math.min(fh - 0.5, 2.9));
      }
      fill(win);
      if (lod >= 3 && nb > 1) { ctx.beginPath(); for (let i = 0; i <= nb; i++) { const c = Math.min(0.985, Math.max(0.015, i / nb)); R(c - 0.22 / len, c + 0.22 / len, 1.1, b.h - 0.5); } fill(sh.lit(b.wall, fb + 0.14)); }
      ctx.beginPath(); R(0, 1, b.h - 0.55, b.h); fill(sh.lit(b.wall, fb + 0.18));
      break;
    }
    case Style.House: case Style.Cyclades: {
      const nb = Math.max(1, Math.floor(len / 2.7));
      const shut = b.style === Style.Cyclades ? 0x3f6fa0 : M.shutter[b.trim % M.shutter.length];
      ctx.beginPath(); R(0, 1, 0, 0.45); fill(sh.lit(b.style === Style.Cyclades ? 0xd9d4c8 : M.stoneDark, fb));
      const door = (seed >>> 9) % nb;
      ctx.beginPath();
      for (let k = 0; k < nfl; k++) for (let i = 0; i < nb; i++) {
        const c = (i + 0.5) / nb, hw = 0.42 / len;
        if (k === 0 && i === door && f === 0) continue;
        R(c - hw, c + hw, k * fh + 0.95, k * fh + Math.min(fh - 0.4, 2.35));
        if (litFrac > 0 && hashf(seed, k * 97 + i, f) < litFrac) lit.push(c - hw, c + hw, k * fh + 0.95, k * fh + Math.min(fh - 0.4, 2.35));
      }
      fill(win);
      if (lod >= 3) {
        ctx.beginPath();
        for (let k = 0; k < nfl; k++) for (let i = 0; i < nb; i++) {
          if (k === 0 && i === door && f === 0) continue;
          const c = (i + 0.5) / nb, hw = 0.42 / len, sw = 0.3 / len;
          R(c - hw - sw, c - hw, k * fh + 0.95, k * fh + Math.min(fh - 0.4, 2.35)); R(c + hw, c + hw + sw, k * fh + 0.95, k * fh + Math.min(fh - 0.4, 2.35));
        }
        fill(sh.lit(shut, fb));
        if (nfl > 1 && b.style === Style.House) { // wrought-iron balcony over the door
          ctx.beginPath(); const c = (door + 0.5) / nb; R(c - 1.1 / len, c + 1.1 / len, fh - 0.1, fh + 0.9); fill(sh.lit(0x3a3a3a, fb * 0.6 + 0.2));
        }
      }
      if (f === 0) { ctx.beginPath(); const c = (door + 0.5) / nb; R(c - 0.5 / len, c + 0.5 / len, 0, 2.2); fill(sh.lit(shut, fb * 0.7)); }
      if (b.style === Style.House) { ctx.beginPath(); R(0, 1, b.h - 0.35, b.h); fill(sh.lit(b.wall, fb + 0.2)); }
      break;
    }
    default: { // polykatoikia: balcony bands, awnings, a set-back penthouse on the roof
      const nb = Math.max(1, Math.floor(len / 3.5));
      const awn = M.awning[b.trim % M.awning.length];
      const hasBalc = len > 5;
      if (lod >= 3 && hasBalc) { ctx.beginPath(); for (let k = 1; k < nfl; k++) R(0.03, 0.97, k * fh - 0.42, k * fh - 0.1); fill(sh.lit(b.wall, fb - 0.3)); }
      ctx.beginPath();
      for (let k = (b.shop ? 1 : 0); k < nfl; k++) for (let i = 0; i < nb; i++) {
        const t0 = (i + 0.2) / nb, t1 = (i + 0.8) / nb;
        R(t0, t1, k * fh + 0.95, k * fh + 2.5);
        if (litFrac > 0 && hashf(seed, k * 97 + i, f) < litFrac) lit.push(t0, t1, k * fh + 0.95, k * fh + 2.5);
      }
      fill(win);
      if (hasBalc) {
        ctx.beginPath(); for (let k = 1; k < nfl; k++) R(0.03, 0.97, k * fh - 0.1, k * fh + 1.0);
        fill(sh.lit(b.wall, fb + 0.16));
      }
      if (lod >= 3) {
        ctx.beginPath(); let any = false;
        for (let k = 1; k < nfl; k++) for (let i = 0; i < nb; i++) if (hashf(seed, k * 31 + i, f + 5) < 0.42) { R((i + 0.12) / nb, (i + 0.88) / nb, k * fh + 2.05, k * fh + 2.8); any = true; }
        if (any) fill(sh.lit(awn, fb + 0.1));
      }
      if (b.shop) shopfront(ctx, b, sh, f, R, fill, len, fb, night);
      else { ctx.beginPath(); R(0.42, 0.42 + 1.4 / len, 0, 2.3); fill(sh.lit(0x54483c, fb)); }
    }
  }
  if (lit.length) {
    ctx.beginPath();
    for (let i = 0; i < lit.length; i += 4) R(lit[i], lit[i + 1], lit[i + 2], lit[i + 3]);
    fill(LIT[(seed >>> 6) % LIT.length]);
  }
}

function shopfront(ctx: CanvasRenderingContext2D, b: BItem, sh: Shader, f: number, R: (a: number, b: number, c: number, d: number) => void, fill: (css: string) => void, len: number, fb: number, night: boolean): void {
  ctx.beginPath(); R(0.05, 0.95, 0.25, 2.7);
  fill(night ? (hashf(b.seed, f, 77) < 0.75 ? '#ffd58a' : '#9fd0ff') : sh.lit(0x4f5b66, 0.3 + fb * 0.4));
  const awn = M.awning[(b.trim >> 3) % M.awning.length];
  ctx.beginPath(); R(0.03, 0.97, 2.55, 3.15); fill(sh.lit(awn, fb + 0.12));
  if (len > 9) { ctx.beginPath(); const nb = Math.floor(len / 4); for (let i = 1; i < nb; i++) R(i / nb - 0.2 / len, i / nb + 0.2 / len, 0, 2.6); fill(sh.lit(b.wall, fb)); }
}

function tileRoof(ctx: CanvasRenderingContext2D, b: BItem, r: number, sh: Shader, lod: number, px: number): void {
  const o = b.obb, z1 = b.z0 + b.h;
  const rise = Math.min(3.2, o.hw * 0.62);
  if (o.fill > 0.8 && b.ring.length <= 6) {
    kit.begin(ctx, sh, r, px, lod);
    kit.frame(o.cx, o.cy, z1, (Math.atan2(o.ax, -o.ay) * 180) / Math.PI);
    const ov = 0.35;
    if ((b.seed >>> 11) % 4 === 0 && o.hl > o.hw * 1.3) kit.gableNow(-o.hl - ov, -o.hw - ov, o.hl + ov, o.hw + ov, 0, rise, b.roof, b.wall);
    else kit.hipNow(-o.hl - ov, -o.hw - ov, o.hl + ov, o.hw + ov, 0, rise, b.roof);
    if (lod >= 3 && (b.seed >>> 17) % 3 === 0) kit.boxNow(o.hl * 0.3, -0.35, o.hl * 0.3 + 0.7, 0.35, rise * 0.5, rise + 0.9, b.wall, b.roof);
    return;
  }
  // frustum roof for irregular footprints
  const n = b.ring.length, cx = rotX(b.cx, b.cy, r), cy = rotY(b.cx, b.cy, r), s = 0.42;
  const order: number[] = [];
  for (let i = 0; i < n; i++) order.push(i);
  order.sort((a, c) => (RX[a] + RY[a] + RX[(a + 1) % n] + RY[(a + 1) % n]) - (RX[c] + RY[c] + RX[(c + 1) % n] + RY[(c + 1) % n]));
  const zt = z1 + rise * 0.8;
  for (const i of order) {
    const j = (i + 1) % n;
    const dx = RX[j] - RX[i], dy = RY[j] - RY[i], l = Math.hypot(dx, dy) || 1;
    const nx = (dy * b.sg) / l, ny = (-dx * b.sg) / l;
    const ix = cx + (RX[i] - cx) * s, iy = cy + (RY[i] - cy) * s, jx = cx + (RX[j] - cx) * s, jy = cy + (RY[j] - cy) * s;
    ctx.beginPath();
    ctx.moveTo((RX[i] - RY[i]) * 0.5, (RX[i] + RY[i]) * 0.25 - z1 * K); ctx.lineTo((RX[j] - RY[j]) * 0.5, (RX[j] + RY[j]) * 0.25 - z1 * K);
    ctx.lineTo((jx - jy) * 0.5, (jx + jy) * 0.25 - zt * K); ctx.lineTo((ix - iy) * 0.5, (ix + iy) * 0.25 - zt * K); ctx.closePath();
    ctx.fillStyle = sh.lit(b.roof, bright(nx * 0.6, ny * 0.6, 0.8)); ctx.fill();
  }
  ctx.beginPath();
  for (let i = 0; i < n; i++) { const ix = cx + (RX[i] - cx) * s, iy = cy + (RY[i] - cy) * s; const u = (ix - iy) * 0.5, v = (ix + iy) * 0.25 - zt * K; if (i) ctx.lineTo(u, v); else ctx.moveTo(u, v); }
  ctx.closePath(); ctx.fillStyle = sh.lit(b.roof, 1); ctx.fill();
}

function roofClutter(ctx: CanvasRenderingContext2D, b: BItem, r: number, sh: Shader, lod: number, px: number): void {
  const o = b.obb;
  if (o.hw < 2.2 || b.style === Style.Shed) return;
  kit.begin(ctx, sh, r, px, lod);
  kit.frame(o.cx, o.cy, b.z0 + b.h, (Math.atan2(o.ax, -o.ay) * 180) / Math.PI);
  const s = b.seed, hl = o.hl * Math.min(1, o.fill + 0.1), hw = o.hw * Math.min(1, o.fill + 0.1);
  const j = (k: number) => hashf(s, k, 5) - 0.5;
  if (b.style === Style.Glass) { kit.boxNow(-hl * 0.4, -hw * 0.4, hl * 0.3, hw * 0.3, 0, 2.6, 0xb4bcc0, 0xc8cfd2); kit.boxNow(hl * 0.45, -hw * 0.2, hl * 0.7, hw * 0.3, 0, 1.2, 0x9aa3a8); return; }
  if (b.style === Style.Poly && b.h > 11 && hw > 3.5) {
    // retiré: the set-back top floor with a pergola awning
    const a0 = -hl + 1.6 + hl * 0.3 * (j(1) + 0.5), a1 = hl - 1.6, b0 = -hw + 1.8, b1 = hw - 1.4;
    if (a1 - a0 > 3 && b1 - b0 > 2.5) {
      kit.boxNow(a0, b0, a1, b1, 0, 2.9, b.wall, b.roof);
      for (const fc of kit.boxFaces(a0, b0, a1, b1)) fc.bays(Math.max(1, Math.floor(fc.len / 3.2)), 1.7, 0.6, 2.3, sh.pal.night ? 0x26344f : M.window, -0.2);
      if (lod >= 3 && (s >>> 5) % 2) kit.poly([a0 - 1.4, b0, 2.5, a0, b0, 2.7, a0, b1, 2.7, a0 - 1.4, b1, 2.5], M.awning[b.trim % M.awning.length]);
    }
  } else {
    kit.boxNow(hl * 0.5 * j(1) - 1.4, hw * 0.5 * j(2) - 1.2, hl * 0.5 * j(1) + 1.4, hw * 0.5 * j(2) + 1.2, 0, 2.3, b.wall, b.roof);
  }
  if (lod >= 3) {
    // solar water heaters: tilted dark panel with a white tank
    const nh = 1 + ((s >>> 8) % 3);
    for (let i = 0; i < nh; i++) {
      const a = hl * 1.5 * j(10 + i), c = hw * 1.5 * j(20 + i);
      if (Math.abs(a) > hl - 1.2 || Math.abs(c) > hw - 1.2) continue;
      kit.poly([a, c, 0.2, a + 1.9, c, 0.2, a + 1.9, c + 1.1, 1.0, a, c + 1.1, 1.0], 0x56799c, 0.8);
      kit.poly([a, c + 1.0, 1.0, a + 1.9, c + 1.0, 1.0, a + 1.9, c + 1.5, 1.25, a, c + 1.5, 1.25], 0xf4f4f0, 1);
    }
  }
}

function ruinColumns(ctx: CanvasRenderingContext2D, b: BItem, r: number, sh: Shader, px: number): void {
  const o = b.obb;
  if (o.hl < 4) return;
  kit.begin(ctx, sh, r, px, 3);
  kit.frame(o.cx, o.cy, b.z0 + b.h, (Math.atan2(o.ax, -o.ay) * 180) / Math.PI);
  const n = Math.min(5, Math.floor(o.hl / 2.2));
  for (let i = 0; i < n; i++) {
    const hh = 0.6 + hashf(b.seed, i, 3) * 3.2;
    if (hashf(b.seed, i, 4) < 0.45) kit.columnNow(-o.hl + 1 + (i * (o.hl * 2 - 2)) / Math.max(1, n - 1), 0, 0, hh, 0.45, M.marble);
  }
}

function drawChurch(ctx: CanvasRenderingContext2D, b: BItem, r: number, sh: Shader, lod: number, px: number): void {
  // Byzantine cross-in-square: tiled arms, an octagonal drum and a tiled dome, an apse to the east.
  const o = b.obb;
  kit.begin(ctx, sh, r, px, lod);
  let rot = (Math.atan2(o.ax, -o.ay) * 180) / Math.PI;
  // put the apse on the more easterly end
  if (Math.sin((rot * Math.PI) / 180) < 0) rot += 180;
  kit.frame(o.cx, o.cy, b.z0, rot);
  const hl = o.hl, hw = o.hw, wh = Math.max(4.5, Math.min(b.h, hw * 1.5)), tile = b.roof;
  const stone = b.wall, band = 0xc98e68;
  const body = (a0: number, b0: number, a1: number, b1: number, h: number, layer: number) => {
    kit.add(layer, (a0 + a1) / 2, (b0 + b1) / 2, () => {
      kit.boxNow(a0, b0, a1, b1, 0, h, stone);
      if (lod >= 2) for (const f of kit.boxFaces(a0, b0, a1, b1)) {
        for (let z = 0.9; z < h - 0.3; z += 1.3) f.hline(z, band, 0.22, -0.05);
        f.arch(0.5, Math.min(1.6, f.len * 0.3), h * 0.3, h * 0.82, sh.pal.night ? 0xffd58a : 0x4b4038, sh.pal.night ? 0.6 : -0.3);
      }
    });
  };
  body(-hl, -hw, hl, hw, wh * 0.72, 0);
  kit.hip(-hl - 0.3, -hw - 0.3, hl + 0.3, hw + 0.3, wh * 0.72, hw * 0.3, tile, 1);
  // cross arms
  body(-hl * 0.95, -hw * 0.42, hl * 0.95, hw * 0.42, wh, 2);
  kit.gable(-hl, -hw * 0.45, hl, hw * 0.45, wh, hw * 0.32, tile, stone, 3);
  kit.add(3, 0, 0, () => {
    kit.frame(o.cx, o.cy, b.z0, rot + 90);
    kit.boxNow(-hw * 0.95, -hl * 0.36, hw * 0.95, hl * 0.36, 0, wh, stone);
    kit.gableNow(-hw, -hl * 0.38, hw, hl * 0.38, wh, hw * 0.3, tile, stone);
    kit.frame(o.cx, o.cy, b.z0, rot);
  }, 0.02);
  // apse
  kit.add(2, hl + 0.2, 0, () => { kit.columnNow(hl, 0, 0, wh * 0.7, hw * 0.34, stone, false); kit.coneNow(hl, 0, wh * 0.7, hw * 0.36, hw * 0.3, tile); });
  // drum and dome
  const dr = Math.min(hw, hl) * 0.46;
  kit.add(4, 0, 0, () => {
    kit.columnNow(0, 0, wh + hw * 0.1, dr * 1.3, dr, stone, false);
    if (lod >= 2) { const u = kit.U(0, 0), v = kit.V(0, 0, wh + hw * 0.1 + dr * 0.75); ctx.fillStyle = sh.pal.night ? '#ffd58a' : sh.lit(0x4b4038, 0.3); for (let i = -1; i <= 1; i++) ctx.fillRect(u + i * dr * 0.4 - dr * 0.07, v - dr * 0.3, dr * 0.14, dr * 0.5); }
    kit.domeNow(0, 0, wh + hw * 0.1 + dr * 1.3, dr * 1.08, tile, 0.9);
    const u = kit.U(0, 0), v = kit.V(0, 0, wh + hw * 0.1 + dr * 1.3 + dr * 1.2);
    ctx.strokeStyle = sh.lit(0xf4f0e4, 1); ctx.lineWidth = Math.max(px, 0.14);
    ctx.beginPath(); ctx.moveTo(u, v); ctx.lineTo(u, v - 1.1); ctx.moveTo(u - 0.35, v - 0.75); ctx.lineTo(u + 0.35, v - 0.75); ctx.stroke();
  });
  kit.flush();
}

// ---- trees ------------------------------------------------------------------------------

export function drawTree(ctx: CanvasRenderingContext2D, t: TItem, r: number, sh: Shader, lod: number, px: number, sway = 0): void {
  const rx = rotX(t.x, t.y, r), ry = rotY(t.x, t.y, r);
  const u = (rx - ry) * 0.5, v = (rx + ry) * 0.25 - t.z0 * K;
  const s = t.size;
  const col = t.sp === Species.Orange ? M.orange : t.sp === Species.Pine ? M.pine : t.sp === Species.Cypress ? M.cypress : t.sp === Species.Olive ? M.olive : M.plane;
  if (lod <= 1) {
    ctx.beginPath();
    if (t.sp === Species.Cypress) ctx.ellipse(u, v - 4 * K, s * 0.55, 4 * K, 0, 0, 6.2832);
    else ctx.arc(u, v - (s + 1.2) * K, s * 0.72, 0, 6.2832);
    ctx.fillStyle = sh.lit(col, 0.7); ctx.fill();
    return;
  }
  const trunk = sh.lit(M.trunk, 0.5);
  const sx = sway * s * 0.12;
  if (t.sp === Species.Cypress) {
    const h = (7 + (t.seed % 5)) * K;
    ctx.beginPath(); ctx.ellipse(u + sx * 0.5, v - h * 0.52, s * 0.55, h * 0.52, 0, 0, 6.2832); ctx.fillStyle = sh.lit(col, 0.3); ctx.fill();
    ctx.beginPath(); ctx.ellipse(u - s * 0.14 + sx * 0.5, v - h * 0.54, s * 0.33, h * 0.46, 0, 0, 6.2832); ctx.fillStyle = sh.lit(col, 0.85); ctx.fill();
    return;
  }
  const th = (t.sp === Species.Pine ? 4.5 + (t.seed % 3) : t.sp === Species.Orange ? 1.6 : 2.4) * K;
  ctx.beginPath(); ctx.moveTo(u, v); ctx.lineTo(u + sx * 0.4, v - th); ctx.strokeStyle = trunk; ctx.lineWidth = Math.max(px, s * 0.14); ctx.stroke();
  const cy = v - th - s * (t.sp === Species.Pine ? 0.25 : 0.5), cx = u + sx;
  const fy = t.sp === Species.Pine ? 0.55 : 0.86;
  ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.8, s * 0.8 * fy, 0, 0, 6.2832); ctx.fillStyle = sh.lit(col, 0.28); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx - s * 0.16, cy - s * 0.14 * fy, s * 0.62, s * 0.62 * fy, 0, 0, 6.2832); ctx.fillStyle = sh.lit(col, 0.78); ctx.fill();
  if (lod >= 3) {
    ctx.beginPath(); ctx.ellipse(cx - s * 0.3, cy - s * 0.3 * fy, s * 0.3, s * 0.26 * fy, 0, 0, 6.2832); ctx.fillStyle = sh.lit(col, 1); ctx.fill();
    if (t.sp === Species.Orange) {
      ctx.fillStyle = sh.lit(M.fruit, 0.95);
      for (let i = 0; i < 5; i++) { const a = hashf(t.seed, i, 1) * 6.28, d = hashf(t.seed, i, 2) * s * 0.6; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * fy, Math.max(px * 0.8, 0.2), 0, 6.2832); ctx.fill(); }
    }
  }
}
