// Types for public/data/city.json, exactly as specified in docs/DATA_CONTRACT.md.
export type Pt = [number, number];
export type Ring = Pt[];
export type Polygon = Ring[]; // [outer, hole1, ...]

export type RoadClass = 0 | 1 | 2 | 3 | 4;
export type Road = [RoadClass, Pt[], string?];
export type BuildingKind = 'res' | 'com' | 'civic' | 'church' | 'ancient' | 'museum' | 'other';

export interface District { en: string; el: string; poly: Polygon[]; label: Pt }
export interface Station { en: string; el: string; p: Pt; lines: string[] }
export interface Building { p: Ring; h: number; k: BuildingKind }
export interface Contour { z: number; ring: Ring }
export interface Hill { id: string; en: string; el: string; peak: Pt; h: number; base: number; contours: Contour[] }
export interface LandmarkDatum { p: Pt; z: number; rot: number; fp?: Ring }

export interface City {
  proj: [number, number, number, number]; // lat0, lon0, mPerLon, mPerLat
  bb: [number, number, number, number];
  generated_at: string;
  attribution: string;
  land: Polygon[];
  districts: Record<string, District>;
  water: Polygon[];
  green: { park: Polygon[]; cem: Polygon[]; arch: Polygon[] };
  roads: Road[];
  rail: [string, Pt[]][];
  stations: Station[];
  buildings: Building[];
  trees: Pt[];
  hills: Hill[];
  landmarks: Record<string, LandmarkDatum>;
}

export type Lang = 'en' | 'el';
export type PaletteName = 'day' | 'golden' | 'night';

export type PickResult =
  | { type: 'space'; id: string }
  | { type: 'landmark'; id: string; name: string }
  | { type: 'building'; id: number; kind: BuildingKind; h: number }
  | { type: 'district'; id: string; name: string }
  | null;
