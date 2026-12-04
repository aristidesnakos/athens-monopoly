// Athenian light: three palettes and a tiny lighting model.
// A material colour (0xRRGGBB albedo) is multiplied by a tint interpolated between the palette's
// shadow tint and light tint according to a brightness b in [0, 1].
import type { PaletteName } from './types';

type V3 = [number, number, number];

export interface Palette {
  name: PaletteName;
  lo: V3;            // tint in shade
  hi: V3;            // tint in full light
  shadowLen: number; // ground shadow length per metre of height
  shadowCss: string;
  sky: [string, string, string];
  night: boolean;
  litFrac: number;   // fraction of windows lit
  labelInk: string; labelHalo: string; labelSoft: string;
  glow: string;      // district outline glow
  flood: boolean;    // monuments floodlit
}

export const PALETTES: Record<PaletteName, Palette> = {
  day: {
    name: 'day', lo: [0.7, 0.69, 0.76], hi: [1.02, 1.0, 0.955], shadowLen: 0.55,
    shadowCss: 'rgba(72,66,96,0.26)', sky: ['#a9d3ea', '#d9ecf2', '#f6efdf'],
    night: false, litFrac: 0, labelInk: '#2b2a33', labelHalo: 'rgba(255,252,244,0.94)', labelSoft: '#5b5648',
    glow: 'rgba(255,255,255,0.9)', flood: false,
  },
  golden: {
    name: 'golden', lo: [0.6, 0.5, 0.66], hi: [1.07, 0.94, 0.78], shadowLen: 1.55,
    shadowCss: 'rgba(80,44,96,0.34)', sky: ['#6f7fb6', '#f0a878', '#ffd9a0'],
    night: false, litFrac: 0.08, labelInk: '#33222b', labelHalo: 'rgba(255,244,222,0.94)', labelSoft: '#6b4a3c',
    glow: 'rgba(255,236,190,0.9)', flood: false,
  },
  night: {
    name: 'night', lo: [0.13, 0.155, 0.27], hi: [0.25, 0.285, 0.43], shadowLen: 0.4,
    shadowCss: 'rgba(4,6,20,0.3)', sky: ['#070b1c', '#101a36', '#1c2748'],
    night: true, litFrac: 0.42, labelInk: '#f6efdc', labelHalo: 'rgba(10,12,28,0.9)', labelSoft: '#c9c0a8',
    glow: 'rgba(255,214,140,0.85)', flood: true,
  },
};

/** Floodlight tint used for monuments at night. */
const FLOOD_LO: V3 = [0.4, 0.25, 0.13], FLOOD_HI: V3 = [1.12, 0.96, 0.7];

export class Shader {
  private memo = new Map<number, string>();
  private lo: V3; private hi: V3;
  constructor(public pal: Palette, flood = false) {
    this.lo = flood ? FLOOD_LO : pal.lo;
    this.hi = flood ? FLOOD_HI : pal.hi;
  }
  /** Lit colour for albedo `c` at brightness b (0 shade .. 1 full light). */
  lit(c: number, b: number): string {
    const q = b <= 0 ? 0 : b >= 1 ? 31 : (b * 31 + 0.5) | 0;
    const key = c * 32 + q;
    let s = this.memo.get(key);
    if (s === undefined) {
      const t = q / 31, lo = this.lo, hi = this.hi;
      const r = Math.min(255, ((c >> 16) & 255) * (lo[0] + (hi[0] - lo[0]) * t)) | 0;
      const g = Math.min(255, ((c >> 8) & 255) * (lo[1] + (hi[1] - lo[1]) * t)) | 0;
      const bl = Math.min(255, (c & 255) * (lo[2] + (hi[2] - lo[2]) * t)) | 0;
      s = `rgb(${r},${g},${bl})`;
      this.memo.set(key, s);
    }
    return s;
  }
  /** Flat, top-lit ground colour. */
  flat(c: number): string { return this.lit(c, 1); }
}

export function hex(c: number): string { return '#' + c.toString(16).padStart(6, '0'); }
export function mixc(a: number, b: number, t: number): number {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return ((r | 0) << 16) | ((g | 0) << 8) | (bl | 0);
}

/** Materials: day albedos. */
export const M = {
  land: 0xe9dfc8, block: 0xe2d8c3, kerb: 0xf6f0e0, plaza: 0xf0e7d2,
  road0: 0xc2bcb2, road1: 0xcbc5ba, road2: 0xd6d0c4, road3: 0xd9d4ca, road4: 0xf4e8cc, casing: 0xb4ab9c,
  mark: 0xffffff, paver: 0xdccba6,
  park: 0xa8bd7a, parkDark: 0x8fa865, cem: 0x9db389, arch: 0xdcc998, archDark: 0xc9b480, scrub: 0x94a468,
  water: 0x8fc6d8, waterDeep: 0x6fb0c8,
  rock: 0xd2bb94, rockDark: 0xbfa57c, rockPale: 0xe2d2ae, cliff: 0xd6cab4, earth: 0xb99870, masonry: 0xe6d6b0, plateau: 0xdbc99c,
  marble: 0xf6f0e2, marbleWarm: 0xecdfc0, marbleShade: 0xd8cbb0, poros: 0xd9c49a,
  poly: [0xf6f1e6, 0xf0e8d8, 0xeadfcc, 0xf4e9d2, 0xe9e1d4, 0xf1e2c6, 0xe4dccc, 0xf8ecd0, 0xefd9ba, 0xede6da, 0xf4eedf, 0xe9d6bc, 0xf2dcc0, 0xe6cdb4],
  neo: [0xf0d9a8, 0xe9c99e, 0xf3e4c2, 0xe8b89e, 0xdcc4a0, 0xf5ebd9, 0xe3ceb0, 0xcfd8d8, 0xefd0a0, 0xe6ad8e],
  white: 0xfbf9f3,
  tile: [0xc8704a, 0xbd6540, 0xd07c55, 0xb95e3e, 0xc97a52],
  flatRoof: [0xe9e2d2, 0xe2dac8, 0xefe8da, 0xd9d0bd, 0xe6dccb, 0xdcd6c8, 0xead9c0, 0xd3c8b6, 0xf2ece0, 0xd9c2a8],
  awning: [0x3f7f5f, 0xd98b3a, 0xe9ddc0, 0x9f3b32, 0x3f6fa0, 0xe3c050, 0x2f6f5a, 0xcf6a3a],
  shutter: [0x4e6e58, 0x7a5a44, 0x4f6f8f, 0x8f3f38, 0x6f6f6a, 0x3f5f4a],
  glass: 0x93bccd, glassDark: 0x6f9ab2, glassFrame: 0xdfe8ea,
  window: 0x596a7c, windowLit: [0xffd98a, 0xffc56a, 0xffe7b0, 0xcfe4ff],
  stone: 0xe8dbbf, stoneDark: 0xd3c3a2, brick: 0xd6ad84, concrete: 0xd4d0c8, metal: 0x9aa3a8,
  olive: 0x93a570, cypress: 0x3f6449, pine: 0x5d8b52, orange: 0x4a8a48, fruit: 0xf29a2e, plane: 0x80ae5c, trunk: 0x7b6248,
  car: [0xf3f1ec, 0xd94a3a, 0x3f6fa0, 0x2f3540, 0xf0c63a, 0x9aa3a8, 0xe9e2d0],
  taxi: 0xf5c518,
};

/** District tints for the city-zoom view (muted Mediterranean hues). */
export const DISTRICT_HUES = [0xe9b08a, 0xa9c7a0, 0xe6cf8a, 0x9cc3cf, 0xd9a3a8, 0xc3b3d6, 0xb8cf9a, 0xe9c0a0, 0x9fc0b4, 0xe0b680, 0xb5c2de, 0xd8c690];

/** Palette for the current time in Athens. */
export function athensPalette(now = new Date()): PaletteName {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: 'numeric', minute: 'numeric', month: 'numeric', day: 'numeric', hour12: false }).formatToParts(now);
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value ?? 0);
  const h = (get('hour') % 24) + get('minute') / 60;
  // approximate sunrise/sunset for latitude 38N (local clock time incl. DST): solar noon ~ 12:25 / 13:25
  const doy = (get('month') - 1) * 30.4 + get('day');
  const half = 6.08 + 1.33 * Math.cos(((doy - 172) / 365) * 2 * Math.PI); // half day length in hours
  const dst = doy > 88 && doy < 300 ? 1 : 0;
  const noon = 12.4 + dst;
  const rise = noon - half, set = noon + half;
  if (h < rise - 0.4 || h > set + 0.45) return 'night';
  if (h < rise + 0.9 || h > set - 1.1) return 'golden';
  return 'day';
}

export function athensClock(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
}
