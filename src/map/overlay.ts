// Presentation helpers for the game layer to come: a "board space" pin style and a highlighted
// route style. They plug into AthensMap.addOverlay and carry no game rules.
import type { AthensMap, OverlayFn, OverlayHit } from './renderer';
import { FONT_DISPLAY, FONT_TEXT } from './labels';

export interface BoardPin {
  id: string;
  x: number; y: number;        // world metres
  order?: number;              // number shown on the pin
  color?: string;              // group colour
  label?: string;
  kind?: 'start' | 'property' | 'transit' | 'event' | 'card' | 'tax' | 'rest';
}

export interface BoardOverlay {
  draw: OverlayFn;
  hit: OverlayHit;
  setActive(id: string | null): void;
  setPins(pins: BoardPin[]): void;
}

const GLYPH: Record<string, string> = { start: '★', transit: 'M', event: '!', card: '?', tax: '₯', rest: '☕' };

export function createBoardOverlay(pins: BoardPin[], opts: { route?: boolean; closed?: boolean; line?: [number, number][] } = {}): BoardOverlay {
  let list = pins.slice();
  let active: string | null = null;
  const pos = new Map<string, [number, number, number]>();

  const draw: OverlayFn = (ctx, map, t) => {
    const cam = map.camera, z = cam.zoom, night = map.palette === 'night';
    const pts = list.map(p => { const g = map.groundAt(p.x, p.y); return { p, s: cam.worldToScreen(p.x, p.y, g) }; });
    // route: soft casing, then marching dashes in the group colours' neutral
    if (opts.route !== false && pts.length > 1) {
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // a street-following polyline when given, otherwise straight legs between pins
      const line = opts.line ? opts.line.map(p => cam.worldToScreen(p[0], p[1], map.groundAt(p[0], p[1]))) : pts.map(q => q.s);
      const path = () => { ctx.beginPath(); line.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); if (opts.closed !== false) ctx.closePath(); };
      path(); ctx.strokeStyle = night ? 'rgba(10,14,30,0.55)' : 'rgba(60,40,30,0.28)'; ctx.lineWidth = 9; ctx.stroke();
      path(); ctx.strokeStyle = night ? 'rgba(255,224,150,0.95)' : 'rgba(255,253,246,0.96)'; ctx.lineWidth = 5.5; ctx.stroke();
      path(); ctx.setLineDash([10, 12]); ctx.lineDashOffset = map.reducedMotion ? 0 : -(t / 45) % 22;
      ctx.strokeStyle = '#c8553a'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    }
    // pins, far to near
    pts.sort((a, b) => a.s[1] - b.s[1]);
    const R = Math.max(7.5, Math.min(15, 6.5 + z * 3.2));
    pos.clear();
    for (const { p, s } of pts) {
      const [sx, sy] = s;
      if (sx < -60 || sx > cam.w + 60 || sy < -80 || sy > cam.h + 60) continue;
      const on = p.id === active;
      const r = on ? R * 1.25 : R, stem = r * 1.25, cy = sy - stem - r;
      const lift = on && !map.reducedMotion ? Math.abs(Math.sin(t / 260)) * 5 : 0;
      pos.set(p.id, [sx, cy - lift, r]);
      ctx.fillStyle = 'rgba(30,20,40,0.28)'; ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.75, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx - r * 0.35, sy - stem * 0.6, sx - r, cy - lift + r * 0.75, sx - r, cy - lift);
      ctx.arc(sx, cy - lift, r, Math.PI, 0);
      ctx.bezierCurveTo(sx + r, cy - lift + r * 0.75, sx + r * 0.35, sy - stem * 0.6, sx, sy); ctx.closePath();
      ctx.fillStyle = p.color ?? '#1f5f8b'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fffdf6'; ctx.stroke();
      ctx.beginPath(); ctx.arc(sx, cy - lift, r * 0.7, 0, Math.PI * 2); ctx.fillStyle = '#fffdf6'; ctx.fill();
      const glyph = (p.kind && GLYPH[p.kind]) ?? (p.order !== undefined ? String(p.order) : '');
      ctx.fillStyle = '#2b2a33'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `${p.kind && GLYPH[p.kind] ? '700' : '400'} ${Math.round(r * 0.95)}px ${p.kind && GLYPH[p.kind] ? FONT_TEXT : FONT_DISPLAY}`;
      ctx.fillText(glyph, sx, cy - lift + r * 0.06);
      if (p.label && on) {
        ctx.font = `600 11.5px ${FONT_TEXT}`;
        const w = ctx.measureText(p.label).width + 14, lx = sx - w / 2, ly = cy - lift - r - 22;
        ctx.fillStyle = on ? '#2b2a33' : 'rgba(255,253,246,0.95)'; ctx.beginPath(); ctx.roundRect(lx, ly, w, 18, 9); ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = p.color ?? '#1f5f8b'; ctx.stroke();
        ctx.fillStyle = on ? '#fffdf6' : '#2b2a33'; ctx.fillText(p.label, sx, ly + 9.5);
      }
    }
  };

  const hit: OverlayHit = (sx, sy) => {
    let best: string | null = null, bd = Infinity;
    for (const [id, [x, y, r]] of pos) { const d = Math.hypot(sx - x, sy - y); if (d < r + 5 && d < bd) { bd = d; best = id; } }
    return best;
  };

  return { draw, hit, setActive: id => { active = id; }, setPins: p => { list = p.slice(); } };
}
