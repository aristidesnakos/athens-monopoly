// Bespoke procedural landmarks: registry and dispatch.
import type { Kit } from '../draw/kit';
import type { LItem, Scene } from '../scene';
import { M } from '../palette';

import { REGISTRY } from './registry';
import './classical';
import './modern';
export { REGISTRY };

/** Icons grow at city zoom so the monuments stay recognisable from across the map. */
export function landmarkScale(tier: number, zoomCss: number): number {
  if (tier === 0) return Math.min(3.2, Math.max(1.3, 1.9 / zoomCss)); // the Parthenon keeps extra presence at every zoom
  if (tier === 1) return Math.min(3.2, Math.max(1, 1.7 / zoomCss));
  if (tier === 2) return Math.min(2.4, Math.max(1, 1.0 / zoomCss));
  return 1;
}

/** Resolve the 180-degree ambiguity of a long axis using a preferred front bearing. */
export function frontSign(rot: number, front: number | undefined): number {
  if (front === undefined) return 1;
  // local +b is at bearing rot + 90
  const d = (((rot + 90 - front) % 360) + 540) % 360 - 180;
  return Math.abs(d) <= 90 ? 1 : -1;
}

export function drawLandmark(k: Kit, L: LItem, scene: Scene, scale: number): void {
  k.frame(L.x, L.y, L.z0, L.rot, scale);
  const fn = REGISTRY[L.id];
  if (fn) fn(k, L, scene);
  else generic(k, L);
  k.flush();
}

function generic(k: Kit, L: LItem): void {
  k.box(-6, -4, 6, 4, 0, 6, M.stone, M.stoneDark);
}
