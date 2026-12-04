// Accepts both forms of city.json: v1 buildings as {p, h, k} objects, and the compact v2 form
// (a "bk" kind table plus delta-encoded integer tuples, one entry per real footprint).
import type { Building, BuildingKind, City, Ring } from './types';

export interface RawCity extends Omit<City, 'buildings'> {
  bk?: string[];
  buildings: (Building | number[])[];
}

/** True if the file carried one entry per real footprint with estimated heights (v2). */
export function isCompact(raw: RawCity): boolean { return Array.isArray(raw.bk) && Array.isArray(raw.buildings?.[0]); }

export function normalizeCity(raw: RawCity | City): City & { perFootprint?: boolean } {
  const r = raw as RawCity;
  if ((raw as { perFootprint?: boolean }).perFootprint !== undefined) return raw as City;
  const compact = isCompact(r);
  const out: Building[] = [];
  const kinds = r.bk ?? [];
  for (const b of r.buildings ?? []) {
    if (!Array.isArray(b)) { out.push(b); continue; }
    if (b.length < 8) continue;
    let x = b[2], y = b[3];
    const p: Ring = [[x, y]];
    for (let i = 4; i + 1 < b.length; i += 2) { x += b[i]; y += b[i + 1]; p.push([x, y]); }
    out.push({ p, h: b[1], k: (kinds[b[0]] ?? 'other') as BuildingKind });
  }
  return { ...(r as unknown as City), buildings: out, perFootprint: compact };
}
