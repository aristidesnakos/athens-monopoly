import type { Kit } from '../draw/kit';
import type { LItem, Scene } from '../scene';
export type LandmarkDraw = (k: Kit, L: LItem, scene: Scene) => void;
export const REGISTRY: Record<string, LandmarkDraw> = {};
