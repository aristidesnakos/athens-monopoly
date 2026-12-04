import type { Pt, Ring } from './types';

export function signedArea(r: Ring): number {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function centroid(r: Ring): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    const f = p[0] * q[1] - q[0] * p[1];
    a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
  }
  if (Math.abs(a) < 1e-9) {
    let sx = 0, sy = 0;
    for (const p of r) { sx += p[0]; sy += p[1]; }
    return [sx / r.length, sy / r.length];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export function pointInRing(x: number, y: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(x: number, y: number, poly: Ring[]): boolean {
  if (!poly.length || !pointInRing(x, y, poly[0])) return false;
  for (let i = 1; i < poly.length; i++) if (pointInRing(x, y, poly[i])) return false;
  return true;
}

export function distToSeg(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

export function distToRing(x: number, y: number, r: Ring): number {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const v = distToSeg(x, y, r[j][0], r[j][1], r[i][0], r[i][1]);
    if (v < d) d = v;
  }
  return d;
}

export function bbox(r: Ring): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of r) { if (p[0] < a) a = p[0]; if (p[1] < b) b = p[1]; if (p[0] > c) c = p[0]; if (p[1] > d) d = p[1]; }
  return [a, b, c, d];
}

/** Chaikin corner cutting on a closed ring. */
export function chaikin(r: Ring, iters = 1): Ring {
  let cur = r;
  for (let k = 0; k < iters; k++) {
    const out: Ring = [];
    for (let i = 0, n = cur.length; i < n; i++) {
      const p = cur[i], q = cur[(i + 1) % n];
      out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      out.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    cur = out;
  }
  return cur;
}

/** Andrew monotone chain convex hull. */
export function convexHull(pts: Pt[]): Pt[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  const up: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

export interface OBB { cx: number; cy: number; ax: number; ay: number; hl: number; hw: number; fill: number }

/** Oriented bounding box aligned with the longest edge. `fill` = area / box area. */
export function orientedBox(r: Ring): OBB {
  let best = 0, ax = 1, ay = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const l = dx * dx + dy * dy;
    if (l > best) { best = l; const m = Math.sqrt(l); ax = dx / m; ay = dy / m; }
  }
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const p of r) {
    const a = p[0] * ax + p[1] * ay, b = -p[0] * ay + p[1] * ax;
    if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b;
  }
  let hl = (a1 - a0) / 2, hw = (b1 - b0) / 2;
  const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
  const cx = ca * ax - cb * ay, cy = ca * ay + cb * ax;
  const fill = Math.abs(signedArea(r)) / Math.max(1e-6, 4 * hl * hw);
  if (hw > hl) { const t = hl; hl = hw; hw = t; const tx = ax; ax = -ay; ay = tx; }
  return { cx, cy, ax, ay, hl, hw, fill };
}

export function polylineLength(l: Pt[]): number {
  let s = 0;
  for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
  return s;
}

/** Point and unit tangent at distance d along a polyline. */
export function alongPolyline(l: Pt[], d: number): [number, number, number, number] {
  for (let i = 1; i < l.length; i++) {
    const dx = l[i][0] - l[i - 1][0], dy = l[i][1] - l[i - 1][1];
    const s = Math.hypot(dx, dy);
    if (d <= s || i === l.length - 1) {
      const t = s ? Math.min(1, Math.max(0, d / s)) : 0;
      return [l[i - 1][0] + dx * t, l[i - 1][1] + dy * t, s ? dx / s : 1, s ? dy / s : 0];
    }
    d -= s;
  }
  return [l[0][0], l[0][1], 1, 0];
}
