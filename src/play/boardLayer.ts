// The board drawn over the map: the 44 space markers (kind glyphs, district colours, ownership,
// upgrade level), the player tokens and short-lived effects. Presentation only: it is told what
// to show by the play controller and holds no rules.
import type { AthensMap, OverlayFn, OverlayHit } from '../map/renderer';
import { FONT_TEXT } from '../map/labels';
import { drawToken } from './tokens';

export type SpaceKind = 'start' | 'property' | 'transit' | 'event' | 'card' | 'tax' | 'rest';

export interface SpaceMark {
  id: string;
  order: number;
  kind: SpaceKind;
  x: number; y: number;
  /** District colour for properties. */
  color: string;
  label: string;
}

export interface PropMark { owner: number | null; level: number; pledged: boolean }

export interface TokenMark {
  seat: number;
  token: string;
  color: string;
  x: number; y: number;
  /** Space order the token rests on (for stacking); -1 while walking. */
  at: number;
  state: 'ok' | 'held' | 'exiled' | 'bankrupt' | 'finished';
  current: boolean;
}

interface Fx { kind: 'glint' | 'float' | 'ring'; x: number; y: number; t0: number; dur: number; text?: string; color?: string }

const ICONS: Record<string, Path2D | undefined> = {};
function icon(kind: string): Path2D {
  // 24 × 24 box, centred on (12, 12)
  const d: Record<string, string> = {
    start: 'M12 1.5 L14.6 8 L21.6 8.4 L16.2 12.8 L18 19.6 L12 15.8 L6 19.6 L7.8 12.8 L2.4 8.4 L9.4 8 Z',
    property: 'M12 3 L21 10.4 H18.6 V20 H13.8 V14.4 H10.2 V20 H5.4 V10.4 H3 Z',
    transit: 'M3.5 19 V5 H7.2 L12 12.6 L16.8 5 H20.5 V19 H17.2 V10.6 L12.9 17.2 H11.1 L6.8 10.6 V19 Z',
    event: 'M4 3.5 H20 V6.5 H18.4 Q18.4 8 17 8 V17 H18.6 V19 H20 V21 H4 V19 H5.4 V17 H7 V8 Q5.6 8 5.6 6.5 H4 Z M9.4 8 V17 H11 V8 Z M13 8 V17 H14.6 V8 Z',
    card: 'M6.5 3 H17.5 Q19 3 19 4.5 V19.5 Q19 21 17.5 21 H6.5 Q5 21 5 19.5 V4.5 Q5 3 6.5 3 Z M12 7 L15.4 12 L12 17 L8.6 12 Z',
    tax: 'M9 4 a6 6 0 1 0 0.01 0 Z M9 7 a3 3 0 1 1 -0.01 0 Z M16.5 10 a5 5 0 1 0 0.01 0 Z M16.5 12.6 a2.4 2.4 0 1 1 -0.01 0 Z',
    rest: 'M12 2 Q18.5 2.4 18.5 9 Q18.5 14.6 13.2 15.4 V19.4 H16.5 V21.4 H7.5 V19.4 H10.8 V15.4 Q5.5 14.6 5.5 9 Q5.5 2.4 12 2 Z',
  };
  return (ICONS[kind] ??= new Path2D(d[kind] ?? d.event));
}

export class BoardLayer {
  spaces: SpaceMark[];
  props: Record<string, PropMark> = {};
  tokens: TokenMark[] = [];
  seatColors: string[] = [];
  seatTokens: string[] = [];
  /** The finish space, when the game has one: flagged and always labelled, like the start. */
  finishId: string | null = null;
  /** Show markers at all (the "Board" toggle). */
  visible = true;
  private active: string | null = null;
  private targets = new Set<string>();
  private pos = new Map<string, [number, number, number]>();
  private fx: Fx[] = [];
  private byId = new Map<string, SpaceMark>();

  /** The route as [x, y, z] runs, for the faint see-through trace over buildings. */
  private trace: Float32Array[] = [];

  constructor(private map: AthensMap, spaces: SpaceMark[], legs: [number, number][][] = []) {
    this.spaces = spaces;
    for (const leg of legs) {
      const a = new Float32Array(leg.length * 3);
      leg.forEach((p, i) => { a[i * 3] = p[0]; a[i * 3 + 1] = p[1]; a[i * 3 + 2] = map.groundAt(p[0], p[1]); });
      this.trace.push(a);
    }
    for (const s of spaces) this.byId.set(s.id, s);
  }

  space(id: string): SpaceMark | undefined { return this.byId.get(id); }
  setLabels(labels: Record<string, string>): void { for (const s of this.spaces) s.label = labels[s.id] ?? s.label; }
  setActive(id: string | null): void { this.active = id; }
  /** Spaces offered as choices (metro destinations, market purchases): they pulse. */
  setTargets(ids: Iterable<string>): void { this.targets = new Set(ids); }

  glint(x: number, y: number): void { this.fx.push({ kind: 'glint', x, y, t0: performance.now(), dur: 1400 }); }
  ring(x: number, y: number, color: string): void { this.fx.push({ kind: 'ring', x, y, t0: performance.now(), dur: 900, color }); }
  float(x: number, y: number, text: string, color: string): void {
    const now = performance.now();
    // stagger floats that start at the same place
    const same = this.fx.filter(f => f.kind === 'float' && Math.hypot(f.x - x, f.y - y) < 20 && now - f.t0 < 500).length;
    this.fx.push({ kind: 'float', x, y, t0: now + same * 260, dur: 1700, text, color });
  }

  /** Resting place of a seat's token on a space: tokens sharing a space fan out around it. */
  restPoint(order: number, seat: number, seatsHere: number[]): [number, number] {
    const s = this.spaces[order];
    const n = seatsHere.length, i = Math.max(0, seatsHere.indexOf(seat));
    if (n <= 1) return [s.x, s.y];
    const r = 9 + n * 1.5, a = (i / n) * Math.PI * 2 + 0.6;
    return [s.x + Math.cos(a) * r, s.y + Math.sin(a) * r];
  }

  draw: OverlayFn = (ctx, map, t) => {
    if (!this.visible) { this.pos.clear(); return; }
    const cam = map.camera, z = cam.zoom, still = map.reducedMotion;
    const R = Math.max(9, Math.min(15, 7.6 + z * 2.4));
    // The route itself is baked into the ground, so buildings and hills hide it correctly. This
    // faint trace on top keeps the loop readable where it runs behind them.
    if (this.trace.length) {
      ctx.beginPath();
      for (const a of this.trace) for (let i = 0; i < a.length; i += 3) { const q = cam.worldToScreen(a[i], a[i + 1], a[i + 2]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
      const night = map.palette === 'night';
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // strong at city and district zoom where roofs cover most streets, faint at street zoom
      const k = z < 0.9 ? 1 : z > 2.2 ? 0.32 : 1 - ((z - 0.9) / 1.3) * 0.68;
      ctx.globalAlpha = 0.5 * k; ctx.strokeStyle = night ? '#0c0a1c' : '#5a2a18'; ctx.lineWidth = 6.5; ctx.stroke();
      ctx.globalAlpha = 0.9 * k; ctx.strokeStyle = night ? '#ffe7ad' : '#fffaf0'; ctx.lineWidth = 4.2; ctx.stroke();
      ctx.globalAlpha = 0.95 * k; ctx.strokeStyle = '#c8553a'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.lineCap = 'butt'; ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    const marks = this.spaces.map(s => ({ s, p: cam.worldToScreen(s.x, s.y, map.groundAt(s.x, s.y)) }));
    marks.sort((a, b) => a.p[1] - b.p[1]);
    this.pos.clear();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const labelAll = z >= 2.3;
    for (const { s, p } of marks) {
      const [sx, sy] = p;
      if (sx < -80 || sx > cam.w + 80 || sy < -90 || sy > cam.h + 60) continue;
      const on = s.id === this.active, tgt = this.targets.has(s.id);
      const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(t / 240);
      const ends = s.kind === 'start' || s.id === this.finishId;
      const r = on ? R * 1.22 : tgt ? R * (1.08 + 0.1 * pulse) : ends ? R * 1.18 : R;
      const cy = sy - r * 1.55;
      this.pos.set(s.id, [sx, cy, r]);
      const pm = this.props[s.id];
      const owner = pm && pm.owner !== null ? pm.owner : -1;
      // ground shadow and pointer
      ctx.fillStyle = 'rgba(30,20,40,0.3)'; ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.55, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - r * 0.42, cy + r * 0.7); ctx.lineTo(sx + r * 0.42, cy + r * 0.7); ctx.closePath();
      ctx.fillStyle = owner >= 0 ? this.seatColors[owner] : '#fffdf6'; ctx.fill();
      if (tgt) { ctx.beginPath(); ctx.arc(sx, cy, r + 5 + pulse * 4, 0, Math.PI * 2); ctx.strokeStyle = `rgba(255,190,60,${0.9 - pulse * 0.4})`; ctx.lineWidth = 3; ctx.stroke(); }
      // body: rounded square for properties, disc for everything else
      const body = () => { ctx.beginPath(); if (s.kind === 'property') ctx.roundRect(sx - r, cy - r, r * 2, r * 2, r * 0.36); else ctx.arc(sx, cy, r, 0, Math.PI * 2); };
      // ownership ring in the owner's colour (the owner's token badge is the non-colour signal)
      if (owner >= 0) { ctx.beginPath(); if (s.kind === 'property') ctx.roundRect(sx - r - 3.2, cy - r - 3.2, r * 2 + 6.4, r * 2 + 6.4, r * 0.36 + 3); ctx.fillStyle = this.seatColors[owner]; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#fffdf6'; ctx.stroke(); }
      body();
      const fill = s.kind === 'property' ? s.color : s.kind === 'transit' ? '#1f5fa8' : s.kind === 'start' ? '#c8553a' : '#fffdf6';
      ctx.fillStyle = fill; ctx.globalAlpha = pm?.pledged ? 0.55 : 1; ctx.fill(); ctx.globalAlpha = 1;
      ctx.lineWidth = owner >= 0 ? 1.4 : 2; ctx.strokeStyle = s.kind === 'property' || s.kind === 'transit' || s.kind === 'start' ? '#fffdf6' : '#3a3540'; ctx.stroke();
      // glyph
      const g = (r * 1.36) / 24;
      ctx.save(); ctx.translate(sx - 12 * g, cy - 12 * g); ctx.scale(g, g);
      ctx.fillStyle = s.kind === 'property' || s.kind === 'transit' || s.kind === 'start' ? '#fffdf6' : s.kind === 'card' ? '#7d4fa3' : s.kind === 'tax' ? '#9a6a12' : s.kind === 'rest' ? '#3f7d3a' : '#3a3540';
      ctx.fill(icon(s.kind), 'evenodd');
      ctx.restore();
      if (pm?.pledged) { // a horos (boundary stone): hatch across the marker
        ctx.save(); body(); ctx.clip(); ctx.strokeStyle = 'rgba(40,30,30,0.75)'; ctx.lineWidth = 1.6;
        for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(sx - r + k * r * 0.6, cy + r); ctx.lineTo(sx + r + k * r * 0.6, cy - r); ctx.stroke(); }
        ctx.restore();
      }
      // upgrade level: little columns standing on the marker
      if (pm && pm.level > 0) {
        const w = r * 0.42, h = r * 0.8, gap = r * 0.16, tot = pm.level * w + (pm.level - 1) * gap;
        for (let k = 0; k < pm.level; k++) {
          const x = sx - tot / 2 + k * (w + gap), y = cy - r - h - 1;
          ctx.fillStyle = '#fffdf6'; ctx.strokeStyle = '#3a3540'; ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.rect(x - 1.2, y - 2, w + 2.4, 2.4); ctx.fill(); ctx.stroke();
        }
      }
      // owner badge: the owner's token, top right
      if (owner >= 0) drawToken(ctx, this.seatTokens[owner], this.seatColors[owner], sx + r * 0.95, cy - r * 0.95, Math.max(5.5, r * 0.56));
      if (s.id === this.finishId) { // a finish flag standing on the marker
        const fx = sx + r * 0.2, fy = cy - r;
        ctx.strokeStyle = '#2b2a33'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx, fy + 2); ctx.lineTo(fx, fy - r * 1.3); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx, fy - r * 1.3); ctx.lineTo(fx + r * 1.05, fy - r * 0.98); ctx.lineTo(fx, fy - r * 0.62); ctx.closePath();
        ctx.fillStyle = '#d9a441'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#2b2a33'; ctx.stroke();
      }
      if ((on || tgt || labelAll || ends) && s.label) {
        ctx.font = `600 ${on ? 12 : 11}px ${FONT_TEXT}`;
        const w = ctx.measureText(s.label).width + 14, lx = sx - w / 2, ly = sy + 5;
        ctx.fillStyle = on ? '#2b2a33' : ends ? (s.kind === 'start' ? '#c8553a' : '#d9a441') : 'rgba(255,253,246,0.94)'; ctx.beginPath(); ctx.roundRect(lx, ly, w, 18, 9); ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = s.kind === 'property' ? s.color : '#3a3540'; ctx.stroke();
        ctx.fillStyle = on || (ends && s.kind === 'start') ? '#fffdf6' : '#2b2a33'; ctx.fillText(s.label, sx, ly + 9.5);
      }
    }

    // tokens, far to near; the current player's on top
    const toks = this.tokens.filter(k => k.state !== 'bankrupt').map(k => ({ k, p: cam.worldToScreen(k.x, k.y, map.groundAt(k.x, k.y)) }));
    toks.sort((a, b) => (a.k.current ? 1 : 0) - (b.k.current ? 1 : 0) || a.p[1] - b.p[1]);
    const TR = Math.max(11, Math.min(19, 9 + z * 3));
    for (const { k, p } of toks) {
      const [sx, sy] = p;
      if (sx < -60 || sx > cam.w + 60 || sy < -90 || sy > cam.h + 60) continue;
      const bob = k.current && !still ? Math.abs(Math.sin(t / 300)) * 3 : 0;
      const cy = sy - TR * 1.9 - bob;
      ctx.fillStyle = 'rgba(30,20,40,0.34)'; ctx.beginPath(); ctx.ellipse(sx, sy, TR * 0.7, TR * 0.3, 0, 0, Math.PI * 2); ctx.fill();
      if (k.current) { ctx.beginPath(); ctx.ellipse(sx, sy, TR * 1.05, TR * 0.46, 0, 0, Math.PI * 2); ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.strokeStyle = k.color; ctx.lineWidth = 1.2; ctx.stroke(); }
      // pawn stem
      ctx.beginPath(); ctx.moveTo(sx - TR * 0.5, sy); ctx.quadraticCurveTo(sx - TR * 0.12, sy - TR * 0.5, sx - TR * 0.3, cy + TR * 0.7); ctx.lineTo(sx + TR * 0.3, cy + TR * 0.7); ctx.quadraticCurveTo(sx + TR * 0.12, sy - TR * 0.5, sx + TR * 0.5, sy); ctx.closePath();
      ctx.fillStyle = k.color; ctx.fill(); ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.globalAlpha = k.state === 'exiled' ? 0.6 : 1;
      drawToken(ctx, k.token, k.color, sx, cy, TR);
      ctx.globalAlpha = 1;
      if (k.state === 'held') { // bars: held in place
        ctx.save(); ctx.beginPath(); ctx.arc(sx, cy, TR, 0, Math.PI * 2); ctx.clip();
        ctx.strokeStyle = 'rgba(30,26,36,0.85)'; ctx.lineWidth = Math.max(1.6, TR * 0.14);
        for (let q = -1; q <= 1; q++) { ctx.beginPath(); ctx.moveTo(sx + q * TR * 0.55, cy - TR); ctx.lineTo(sx + q * TR * 0.55, cy + TR); ctx.stroke(); }
        ctx.restore();
      } else if (k.state === 'finished') { // a gold wreath ring: this walker has arrived
        ctx.beginPath(); ctx.arc(sx, cy, TR + 3, 0, Math.PI * 2); ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 3.5; ctx.setLineDash([4, 2.5]); ctx.stroke(); ctx.setLineDash([]);
      } else if (k.state === 'exiled') { // an ostrakon: a potsherd badge
        const bx = sx + TR * 0.8, by = cy - TR * 0.8, b = Math.max(6, TR * 0.55);
        ctx.beginPath(); ctx.moveTo(bx - b, by - b * 0.5); ctx.lineTo(bx - b * 0.2, by - b); ctx.lineTo(bx + b, by - b * 0.3); ctx.lineTo(bx + b * 0.6, by + b); ctx.lineTo(bx - b * 0.7, by + b * 0.7); ctx.closePath();
        ctx.fillStyle = '#b5673f'; ctx.fill(); ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#fffdf6'; ctx.font = `700 ${Math.round(b * 1.2)}px ${FONT_TEXT}`; ctx.fillText('✕', bx, by + 0.5);
      }
    }

    // effects
    const now = performance.now();
    this.fx = this.fx.filter(f => now - f.t0 < f.dur);
    for (const f of this.fx) {
      const u = (now - f.t0) / f.dur;
      if (u < 0) continue;
      const [sx, sy] = cam.worldToScreen(f.x, f.y, map.groundAt(f.x, f.y));
      if (f.kind === 'glint') {
        const a = Math.sin(u * Math.PI), rr = 26 + u * 46;
        ctx.save(); ctx.translate(sx, sy - 34); ctx.rotate(u * 1.2);
        ctx.fillStyle = `rgba(255,224,130,${a * 0.9})`;
        ctx.beginPath();
        for (let q = 0; q < 8; q++) { const ang = (q / 8) * Math.PI * 2; ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr); ctx.lineTo(Math.cos(ang + Math.PI / 8) * rr * 0.22, Math.sin(ang + Math.PI / 8) * rr * 0.22); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else if (f.kind === 'ring') {
        ctx.beginPath(); ctx.ellipse(sx, sy, 14 + u * 44, (14 + u * 44) * 0.5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = f.color ?? '#fff'; ctx.globalAlpha = 1 - u; ctx.lineWidth = 4; ctx.stroke(); ctx.globalAlpha = 1;
      } else if (f.text) {
        const y = sy - 58 - u * 46, a = u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25;
        ctx.globalAlpha = a; ctx.font = `700 15px ${FONT_TEXT}`;
        const w = ctx.measureText(f.text).width + 16;
        ctx.fillStyle = f.color ?? '#2b2a33'; ctx.beginPath(); ctx.roundRect(sx - w / 2, y - 12, w, 24, 12); ctx.fill();
        ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#fffdf6'; ctx.fillText(f.text, sx, y + 0.5); ctx.globalAlpha = 1;
      }
    }
  };

  hit: OverlayHit = (sx, sy) => {
    let best: string | null = null, bd = Infinity;
    for (const [id, [x, y, r]] of this.pos) { const d = Math.hypot(sx - x, sy - y); if (d < r + 6 && d < bd) { bd = d; best = id; } }
    return best;
  };
}
