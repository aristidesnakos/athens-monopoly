// Labels: districts, hills, landmarks, stations and street names, in English or Greek,
// with halos and greedy collision avoidance. Drawn live every frame in CSS pixels.
import type { Palette } from './palette';
import type { Scene } from './scene';
import type { AthensMap } from './renderer';
import { K } from './projection';
import { landmarkMeta } from './landmarks/meta';
import { landmarkScale } from './landmarks';
import { polylineLength, alongPolyline } from './geom';
import type { Lang, Pt } from './types';

export const FONT_DISPLAY = '"GFS Didot", "Didot", Georgia, serif';
export const FONT_TEXT = '"Commissioner Variable", "Commissioner", system-ui, sans-serif';

/** Greek capitals drop their accents. */
export function upper(s: string, lang: Lang): string {
  if (lang !== 'el') return s.toUpperCase();
  return s.toLocaleUpperCase('el').normalize('NFD').replace(/[́̈́]/g, '').normalize('NFC');
}

/** Road names arrive as "English|Ελληνικά" or a single string. */
export function roadName(name: string | undefined, lang: Lang): string {
  if (!name) return '';
  const i = name.indexOf('|');
  if (i < 0) return name;
  return lang === 'el' ? name.slice(i + 1) : name.slice(0, i);
}

interface Street { name: string; cls: number; line: Pt[]; len: number }
interface Box { x0: number; y0: number; x1: number; y1: number }

export class Labels {
  private streets: Street[] = [];
  private widths = new Map<string, number>();
  private boxes: Box[] = [];

  constructor(private scene: Scene) {
    const best = new Map<string, Street[]>();
    for (const r of scene.city.roads ?? []) {
      if (!r[2] || r[1].length < 2) continue;
      const len = polylineLength(r[1]);
      if (len < 90) continue;
      const list = best.get(r[2]) ?? [];
      list.push({ name: r[2], cls: r[0], line: r[1], len });
      best.set(r[2], list);
    }
    for (const list of best.values()) { list.sort((a, b) => b.len - a.len); this.streets.push(...list.slice(0, 4)); }
  }

  private width(ctx: CanvasRenderingContext2D, font: string, text: string, spacing = 0): number {
    const key = font + '|' + spacing + '|' + text;
    let w = this.widths.get(key);
    if (w === undefined) { ctx.font = font; w = ctx.measureText(text).width + spacing * text.length; this.widths.set(key, w); }
    return w;
  }

  private free(b: Box): boolean {
    for (const o of this.boxes) if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return false;
    return true;
  }

  draw(ctx: CanvasRenderingContext2D, map: AthensMap, pal: Palette): void {
    const cam = map.camera, z = cam.zoom, lang = map.lang, W = cam.w, H = cam.h, scene = this.scene;
    this.boxes.length = 0;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const sp = ctx as CanvasRenderingContext2D & { letterSpacing?: string };

    const text = (s: string, x: number, y: number, font: string, ink: string, halo: number, alpha = 1, spacing = 0) => {
      ctx.font = font; if ('letterSpacing' in sp) sp.letterSpacing = spacing + 'px';
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = pal.labelHalo; ctx.lineWidth = halo; ctx.strokeText(s, x + spacing / 2, y);
      ctx.fillStyle = ink; ctx.fillText(s, x + spacing / 2, y);
      ctx.globalAlpha = 1; if ('letterSpacing' in sp) sp.letterSpacing = '0px';
    };
    const place = (s: string, x: number, y: number, font: string, size: number, spacing = 0, pad = 4): boolean => {
      const w = this.width(ctx, font, s, spacing);
      const b = { x0: x - w / 2 - pad, y0: y - size * 0.62 - pad, x1: x + w / 2 + pad, y1: y + size * 0.62 + pad };
      if (b.x1 < 0 || b.x0 > W || b.y1 < 0 || b.y0 > H) return false;
      if (!this.free(b)) return false;
      this.boxes.push(b);
      return true;
    };

    // 1. the great monuments first, then districts, then the rest
    const lms = scene.landmarks.map(L => ({ L, m: landmarkMeta(L.id) })).sort((a, b) => b.m.prio - a.m.prio);
    const thr = (p: number) => (p >= 10 ? 0 : p >= 8 ? 0.22 : p >= 7 ? 0.36 : p >= 6 ? 0.55 : p >= 5 ? 0.8 : p >= 4 ? 1.1 : 1.6);
    const drawLandmarks = (minPrio: number, maxPrio: number) => {
      for (const { L, m } of lms) {
        if (m.prio < minPrio || m.prio > maxPrio || z < thr(m.prio)) continue;
        const s = landmarkScale(L.tier, z);
        const [sx, sy0] = cam.worldToScreen(L.x, L.y, L.z0);
        const sy = sy0 - (L.h * K * s + 4) * z - 12;
        const name = lang === 'el' ? m.el : m.en;
        const size = m.prio >= 8 ? 13.5 : 12;
        const font = `600 ${size}px ${FONT_TEXT}`;
        if (!place(name, sx, sy, font, size)) continue;
        text(name, sx, sy, font, pal.labelInk, 3.6);
      }
    };
    drawLandmarks(8, 99);

    if (z < 1.7) {
      const big = z < 0.45;
      const size = big ? 17 : 14, spacing = big ? 3 : 2;
      const font = `${size}px ${FONT_DISPLAY}`;
      const alpha = Math.min(1, (1.7 - z) / 0.5);
      for (const d of scene.districts) {
        const [sx, sy] = cam.worldToScreen(d.label[0], d.label[1], 0);
        const name = upper(lang === 'el' ? d.el : d.en, lang);
        if (!place(name, sx, sy, font, size, spacing, 6)) continue;
        text(name, sx, sy, font, pal.labelInk, 4.5, alpha, spacing);
      }
    }
    drawLandmarks(0, 7);

    // hills
    if (z > 0.3 && z < 3.2) {
      const font = `italic 500 12px ${FONT_TEXT}`;
      for (const h of scene.city.hills ?? []) {
        if (h.id === 'acropolis' || !h.en || scene.city.landmarks?.[h.id]) continue;
        const zz = scene.terrain.ground(h.peak[0], h.peak[1]);
        const [sx, sy0] = cam.worldToScreen(h.peak[0], h.peak[1], zz);
        const name = lang === 'el' ? h.el : h.en, sy = sy0 + 16;
        if (!place(name, sx, sy, font, 12)) continue;
        text(name, sx, sy, font, pal.labelSoft, 3.2);
      }
    }

    // metro stations
    if (z >= 1.0) {
      const font = `600 11px ${FONT_TEXT}`;
      for (const st of scene.city.stations ?? []) {
        const [sx, sy] = cam.worldToScreen(st.p[0], st.p[1], scene.terrain.ground(st.p[0], st.p[1]));
        if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;
        const name = lang === 'el' ? st.el : st.en;
        if (!place(name, sx, sy + 15, font, 11, 0, 3)) continue;
        const funicular = st.lines.length > 0 && st.lines.every(l => l === 'F');
        ctx.beginPath(); ctx.arc(sx, sy - 2, 7.5, 0, Math.PI * 2); ctx.fillStyle = funicular ? '#8a4b2a' : '#1f5f8b'; ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = '#fff'; ctx.stroke();
        if (funicular) { // a cable car on its inclined track, not a metro roundel
          ctx.beginPath(); ctx.moveTo(sx - 5, sy + 1.2); ctx.lineTo(sx + 5, sy - 4.6); ctx.lineWidth = 1.3; ctx.stroke();
          ctx.save(); ctx.translate(sx, sy - 2.6); ctx.rotate(-0.53); ctx.fillStyle = '#fff'; ctx.fillRect(-3.4, -4.2, 6.8, 3.6); ctx.restore();
        } else { ctx.font = `700 9.5px ${FONT_TEXT}`; ctx.fillStyle = '#fff'; ctx.fillText('M', sx, sy - 1.5); }
        text(name, sx, sy + 15, font, pal.labelInk, 3.2);
      }
    }

    // street names, along the street
    if (z >= 1.7) {
      const font = `500 11px ${FONT_TEXT}`;
      const done = new Map<string, [number, number][]>();
      for (const st of this.streets) {
        if (z < (st.cls <= 1 ? 1.7 : st.cls === 4 ? 2.2 : 2.6)) continue;
        const name = roadName(st.name, lang);
        const w = this.width(ctx, font, name);
        if (st.len * z * 0.5 < w * 1.15) continue;
        for (const f of [0.5, 0.25, 0.75]) {
          const [x, y, tx, ty] = alongPolyline(st.line, st.len * f);
          const [sx, sy] = cam.worldToScreen(x, y, scene.terrain.ground(x, y));
          if (sx < 30 || sx > W - 30 || sy < 20 || sy > H - 20) continue;
          const prev = done.get(st.name);
          if (prev && prev.some(p => Math.hypot(p[0] - sx, p[1] - sy) < 420)) continue;
          const a = cam.worldToScreen(x + tx * 10, y + ty * 10, 0), b = cam.worldToScreen(x, y, 0);
          let ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
          if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
          const hw = (Math.abs(Math.cos(ang)) * w) / 2 + 8, hh = (Math.abs(Math.sin(ang)) * w) / 2 + 8;
          const box = { x0: sx - hw, y0: sy - hh, x1: sx + hw, y1: sy + hh };
          if (!this.free(box)) continue;
          this.boxes.push(box);
          (prev ?? done.set(st.name, []).get(st.name)!).push([sx, sy]);
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
          text(name, 0, 0, font, pal.labelSoft, 3);
          ctx.restore();
          break;
        }
      }
    }
  }
}
