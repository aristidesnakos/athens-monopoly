// Isometric projection shared by renderer, picking and the game layer.
//   world: x east, y south, z up (metres)
//   rot r in 0..3 turns the world in 90 degree steps about the origin
//   iso:   u = (rx - ry) * 0.5,  v = (rx + ry) * 0.25 - z * K
export const K = 0.62;

const COS = [1, 0, -1, 0];
const SIN = [0, 1, 0, -1];

export function rotX(x: number, y: number, r: number): number { return x * COS[r] - y * SIN[r]; }
export function rotY(x: number, y: number, r: number): number { return x * SIN[r] + y * COS[r]; }
export function isoU(x: number, y: number, r: number): number {
  return (rotX(x, y, r) - rotY(x, y, r)) * 0.5;
}
export function isoV(x: number, y: number, z: number, r: number): number {
  return (rotX(x, y, r) + rotY(x, y, r)) * 0.25 - z * K;
}
/** Painter's depth: larger is nearer the viewer. */
export function depth(x: number, y: number, r: number): number {
  return rotX(x, y, r) + rotY(x, y, r);
}
/** Inverse of (isoU, isoV) on the plane z. */
export function isoInverse(u: number, v: number, z: number, r: number): [number, number] {
  const vv = v + z * K;
  const rx = 2 * vv + u;
  const ry = 2 * vv - u;
  // inverse rotation
  return [rx * COS[r] + ry * SIN[r], -rx * SIN[r] + ry * COS[r]];
}

export interface CameraState { cx: number; cy: number; zoom: number; rot: number }

export class Camera implements CameraState {
  cx = 0; cy = 0; zoom = 1; rot = 0;
  w = 800; h = 600;
  minZoom = 0.12; maxZoom = 9;

  setViewport(w: number, h: number): void { this.w = w; this.h = h; }

  worldToScreen(x: number, y: number, z = 0): [number, number] {
    const r = this.rot;
    return [
      (isoU(x, y, r) - isoU(this.cx, this.cy, r)) * this.zoom + this.w / 2,
      (isoV(x, y, z, r) - isoV(this.cx, this.cy, 0, r)) * this.zoom + this.h / 2,
    ];
  }

  /** Screen to world on a horizontal plane at height z. */
  screenToPlane(sx: number, sy: number, z = 0): [number, number] {
    const r = this.rot;
    const u = (sx - this.w / 2) / this.zoom + isoU(this.cx, this.cy, r);
    const v = (sy - this.h / 2) / this.zoom + isoV(this.cx, this.cy, 0, r);
    return isoInverse(u, v, z, r);
  }

  /**
   * Screen to world on terrain. `height(x, y)` returns ground z. Marches the view ray from the
   * viewer side so the first (nearest) surface under the pointer is returned.
   */
  screenToWorld(sx: number, sy: number, height?: (x: number, y: number) => number, maxZ = 0): [number, number, number] {
    if (!height || maxZ <= 0) { const p = this.screenToPlane(sx, sy, 0); return [p[0], p[1], 0]; }
    // Along the ray, the point at height z is screenToPlane(z). Scan z downwards from maxZ:
    // the first z at which ground >= z is the visible surface.
    const steps = 48;
    let prevZ = maxZ, prevP = this.screenToPlane(sx, sy, maxZ), prevD = height(prevP[0], prevP[1]) - prevZ;
    if (prevD >= 0) return [prevP[0], prevP[1], prevZ];
    for (let i = 1; i <= steps; i++) {
      const z = maxZ * (1 - i / steps);
      const p = this.screenToPlane(sx, sy, z);
      const d = height(p[0], p[1]) - z;
      if (d >= 0) {
        const t = prevD === d ? 0 : -prevD / (d - prevD);
        const zz = prevZ + (z - prevZ) * t;
        const pp = this.screenToPlane(sx, sy, zz);
        return [pp[0], pp[1], zz];
      }
      prevZ = z; prevP = p; prevD = d;
    }
    return [prevP[0], prevP[1], 0];
  }

  /** Zoom by factor keeping the world point under (sx, sy) fixed. */
  zoomAbout(sx: number, sy: number, factor: number): void {
    const before = this.screenToPlane(sx, sy, 0);
    this.zoom = Math.min(this.maxZoom, Math.max(this.minZoom, this.zoom * factor));
    const after = this.screenToPlane(sx, sy, 0);
    this.cx += before[0] - after[0];
    this.cy += before[1] - after[1];
  }

  /** Pan by a screen-space delta. */
  panScreen(dx: number, dy: number): void {
    const a = this.screenToPlane(0, 0, 0), b = this.screenToPlane(dx, dy, 0);
    this.cx -= b[0] - a[0];
    this.cy -= b[1] - a[1];
  }
}
