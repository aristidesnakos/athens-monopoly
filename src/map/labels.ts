import type { Palette } from './palette';
import type { Scene } from './scene';
import type { AthensMap } from './renderer';
export class Labels {
  constructor(public scene: Scene) {}
  draw(_ctx: CanvasRenderingContext2D, _map: AthensMap, _pal: Palette): void {}
}
