// AthensMap: the public renderer. No game logic lives here.
import type { City, Lang, PaletteName, PickResult } from './types';
import { Camera, K, depth as depthOf, isoU, isoV, rotX, rotY } from './projection';
import { PALETTES, athensPalette, type Palette } from './palette';
import { Scene, T_BUILDING, T_LANDMARK } from './scene';
import { TILE, TileCache, TileRenderer, lodFor } from './tiles';
import { pointInRing } from './geom';
import { Labels } from './labels';
import { Ambient } from './ambient';
import { landmarkMeta } from './landmarks/meta';
import { landmarkScale } from './landmarks';
import { mulberry32 } from './prng';
import { normalizeCity, type RawCity } from './loadCity';

export type OverlayFn = (ctx: CanvasRenderingContext2D, map: AthensMap, timeMs: number) => void;
export type OverlayHit = (sx: number, sy: number, map: AthensMap) => string | null;

export interface MapOptions {
  canvas: HTMLCanvasElement;
  /** city.json as parsed: v1 building objects or the compact v2 tuples. */
  city: City | RawCity;
  lang?: Lang;
  palette?: PaletteName | 'auto';
  reducedMotion?: boolean;
  interactive?: boolean;
  /** Initial rotation 0..3. Default 3: looking north-east, the Acropolis seen from Philopappos. */
  rot?: number;
  /** Board loop polylines (world metres) to bake into the ground. */
  route?: [number, number][][];
}

export interface MapEvents {
  click: { sx: number; sy: number; world: [number, number, number]; pick: PickResult };
  hover: { sx: number; sy: number; pick: PickResult };
  move: { cx: number; cy: number; zoom: number; rot: number };
  palette: { name: PaletteName; auto: boolean };
  ready: Record<string, never>;
}

type Handler<K extends keyof MapEvents> = (e: MapEvents[K]) => void;

export class AthensMap {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly camera = new Camera();
  readonly scene: Scene;
  lang: Lang;
  reducedMotion: boolean;
  dpr = 1;
  /** Rolling frame statistics (ms). */
  stats = { frame: 0, avg: 0, max: 0, tiles: 0, pending: 0, tileMs: 0, sceneMs: 0 };

  private tr: TileRenderer;
  private cache: TileCache;
  private labels: Labels;
  private ambient: Ambient;
  private pal: Palette = PALETTES.day;
  private palMode: PaletteName | 'auto' = 'auto';
  private overlays: { fn: OverlayFn; hit?: OverlayHit }[] = [];
  private highlight = new Set<string>();
  private handlers: { [K in keyof MapEvents]?: Handler<K>[] } = {};
  private raf = 0;
  private running = false;
  private lastT = 0;
  private fly: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; t0: number; dur: number } | null = null;
  private vel = { x: 0, y: 0 };
  private zoomTarget = 0; private zoomAnchor: [number, number] = [0, 0];
  private keys = new Set<string>();
  private ready = false;
  private fade: { img: HTMLCanvasElement; t0: number } | null = null;
  private hoverId: string | null = null;
  private stars: [number, number, number][] = [];
  private frameTimes: number[] = [];
  private cleanup: (() => void)[] = [];
  private palTimer = 0;

  constructor(opts: MapOptions) {
    this.canvas = opts.canvas;
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.lang = opts.lang ?? 'en';
    this.reducedMotion = opts.reducedMotion ?? (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const t0 = performance.now();
    this.scene = new Scene(normalizeCity(opts.city));
    this.stats.sceneMs = performance.now() - t0;
    this.tr = new TileRenderer(this.scene);
    if (opts.route) this.tr.ground.setRoute(opts.route);
    this.cache = new TileCache(this.tr);
    this.labels = new Labels(this.scene);
    this.ambient = new Ambient(this.scene);
    const rnd = mulberry32(77);
    for (let i = 0; i < 140; i++) this.stars.push([rnd(), rnd() * 0.6, 0.3 + rnd() * 0.7]);
    this.camera.rot = ((opts.rot ?? 3) % 4 + 4) % 4;
    this.resize();
    this.home(false);
    this.setPalette(opts.palette ?? 'auto');
    if (opts.interactive !== false) this.bind();
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.canvas);
    this.cleanup.push(() => ro.disconnect());
    this.palTimer = window.setInterval(() => { if (this.palMode === 'auto') this.setPalette('auto'); }, 60000);
  }

  // ---- public API -----------------------------------------------------------------------

  on<K extends keyof MapEvents>(type: K, fn: Handler<K>): () => void {
    const list = (this.handlers[type] ??= [] as never) as Handler<K>[];
    list.push(fn);
    return () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); };
  }
  private emit<K extends keyof MapEvents>(type: K, e: MapEvents[K]): void {
    for (const fn of (this.handlers[type] ?? []) as Handler<K>[]) fn(e);
  }

  start(): void { if (!this.running) { this.running = true; this.lastT = performance.now(); this.raf = requestAnimationFrame(this.tick); } }
  stop(): void { this.running = false; cancelAnimationFrame(this.raf); }
  destroy(): void { this.stop(); clearInterval(this.palTimer); for (const c of this.cleanup) c(); this.cache.clear(); }

  /** Animate the camera to world (x, y) at `zoom` (CSS px per iso unit). */
  flyTo(x: number, y: number, zoom?: number, durationMs = 1100): void {
    const z1 = Math.min(this.camera.maxZoom, Math.max(this.camera.minZoom, zoom ?? this.camera.zoom));
    if (this.reducedMotion || durationMs <= 0) { this.camera.cx = x; this.camera.cy = y; this.camera.zoom = z1; this.zoomTarget = 0; this.fly = null; this.moved(); return; }
    this.fly = { x0: this.camera.cx, y0: this.camera.cy, z0: this.camera.zoom, x1: x, y1: y, z1, t0: performance.now(), dur: durationMs };
    this.vel.x = this.vel.y = 0; this.zoomTarget = 0;
  }
  /** Fit the whole city. */
  home(animate = true): void {
    const [x0, y0, x1, y1] = this.scene.city.bb;
    const span = (x1 - x0 + (y1 - y0)) * 0.5;
    const z = Math.min(this.camera.w / (span * 1.04), this.camera.h / (span * 0.56));
    this.camera.minZoom = Math.min(0.12, z * 0.6);
    if (animate) this.flyTo((x0 + x1) / 2, (y0 + y1) / 2, z); else { this.camera.cx = (x0 + x1) / 2; this.camera.cy = (y0 + y1) / 2; this.camera.zoom = z; }
  }
  worldToScreen(x: number, y: number, z?: number): [number, number] {
    return this.camera.worldToScreen(x, y, z ?? this.scene.terrain.ground(x, y));
  }
  /** Screen (CSS px) to world, following the terrain. Returns [x, y, z]. */
  screenToWorld(sx: number, sy: number): [number, number, number] {
    const t = this.scene.terrain;
    return this.camera.screenToWorld(sx, sy, (x, y) => t.ground(x, y), t.maxH);
  }
  /** Lat/lon to world metres using the projection stored in the data file. */
  lonLatToWorld(lat: number, lon: number): [number, number] {
    const [lat0, lon0, mLon, mLat] = this.scene.city.proj;
    return [(lon - lon0) * mLon, (lat0 - lat) * mLat];
  }
  groundAt(x: number, y: number): number { return this.scene.terrain.ground(x, y); }

  /** Highlight landmarks ('parthenon'), districts ('plaka') or buildings ('b:123'). */
  setHighlight(ids: Iterable<string>): void { this.highlight = new Set(ids); }
  /** Add a per-frame overlay drawn above the city and below labels. Returns a remover. */
  addOverlay(fn: OverlayFn, hit?: OverlayHit): () => void {
    const o = { fn, hit }; this.overlays.push(o);
    return () => { const i = this.overlays.indexOf(o); if (i >= 0) this.overlays.splice(i, 1); };
  }
  /** Set or clear the board loop baked into the ground (repaints the tiles). */
  setRoute(lines: [number, number][][] | null): void { this.tr.ground.setRoute(lines ?? []); this.cache.clear(); }
  setPalette(name: PaletteName | 'auto'): void {
    this.palMode = name;
    const resolved = name === 'auto' ? athensPalette() : name;
    if (resolved !== this.pal.name || !this.ready) { this.pal = PALETTES[resolved]; }
    this.emit('palette', { name: resolved, auto: name === 'auto' });
  }
  get palette(): PaletteName { return this.pal.name; }
  get paletteMode(): PaletteName | 'auto' { return this.palMode; }
  setLanguage(lang: Lang): void { this.lang = lang; }
  rotate(dir: 1 | -1): void {
    if (!this.reducedMotion) { const img = document.createElement('canvas'); img.width = this.canvas.width; img.height = this.canvas.height; img.getContext('2d')!.drawImage(this.canvas, 0, 0); this.fade = { img, t0: performance.now() }; }
    this.camera.rot = (this.camera.rot + dir + 4) % 4;
    this.moved();
  }
  zoomBy(factor: number, sx = this.camera.w / 2, sy = this.camera.h / 2): void {
    const base = this.zoomTarget || this.camera.zoom;
    this.zoomTarget = Math.min(this.camera.maxZoom, Math.max(this.camera.minZoom, base * factor));
    this.zoomAnchor = [sx, sy]; this.fly = null;
    if (this.reducedMotion) { this.camera.zoomAbout(sx, sy, this.zoomTarget / this.camera.zoom); this.zoomTarget = 0; this.moved(); }
  }

  /** What is under the pointer: overlay target (board space), landmark, building, or district. */
  pick(sx: number, sy: number): PickResult {
    for (let i = this.overlays.length - 1; i >= 0; i--) {
      const id = this.overlays[i].hit?.(sx, sy, this);
      if (id) return { type: 'space', id };
    }
    const cam = this.camera, r = cam.rot, scene = this.scene;
    const u = (sx - cam.w / 2) / cam.zoom + isoU(cam.cx, cam.cy, r), v = (sy - cam.h / 2) / cam.zoom + isoV(cam.cx, cam.cy, 0, r);
    const ix = scene.index(r);
    const items = ix.query(u - 0.5, v - 0.5, u + 0.5, v + 0.5, []);
    items.sort((a, b) => ix.depth[b] - ix.depth[a]);
    const lod = lodFor(cam.zoom);
    for (const i of items) {
      if (ix.flag[i] === 2) continue;
      if (ix.type[i] === T_LANDMARK) {
        const L = scene.landmarks[ix.ref[i]];
        const s = landmarkScale(L.tier, cam.zoom);
        const lu = isoU(L.x, L.y, r), lv = isoV(L.x, L.y, L.z0, r);
        const du = (u - lu) / (L.r * s * 0.75), dv = (v - (lv - L.h * K * s * 0.4)) / ((L.h * K * 0.6 + L.r * 0.36) * s);
        if (du * du + dv * dv <= 1) { const m = landmarkMeta(L.id); return { type: 'landmark', id: L.id, name: this.lang === 'el' ? m.el : m.en }; }
      } else if (ix.type[i] === T_BUILDING && lod >= 1) {
        const b = scene.buildings[ix.ref[i]];
        // inside the roof, the footprint, or the swept walls between them
        const hit = (z: number) => { const w = cam.screenToPlane(sx, sy, z); return pointInRing(w[0], w[1], b.ring); };
        if (hit(b.z0 + b.h) || hit(b.z0) || hit(b.z0 + b.h * 0.5) || (b.h > 12 && (hit(b.z0 + b.h * 0.25) || hit(b.z0 + b.h * 0.75)))) {
          return { type: 'building', id: b.idx, kind: b.kind, h: b.h };
        }
      }
    }
    const w = this.screenToWorld(sx, sy);
    for (const d of scene.districts) {
      if (w[0] < d.bb[0] || w[0] > d.bb[2] || w[1] < d.bb[1] || w[1] > d.bb[3]) continue;
      for (const poly of d.rings) if (pointInRing(w[0], w[1], poly[0])) return { type: 'district', id: d.id, name: this.lang === 'el' ? d.el : d.en };
    }
    return null;
  }

  /** Developer aid: time (ms) to paint one tile at the view centre for a CSS zoom level. */
  benchTile(zoomCss: number): number {
    const band = TileCache.bandFor(zoomCss * this.dpr), bz = TileCache.bandZoom(band);
    const cu = isoU(this.camera.cx, this.camera.cy, this.camera.rot), cv = isoV(this.camera.cx, this.camera.cy, 0, this.camera.rot);
    const c = document.createElement('canvas'); c.width = TILE; c.height = TILE;
    const t0 = performance.now();
    this.tr.render(c.getContext('2d')!, this.camera.rot, this.pal, bz, this.dpr, Math.floor((cu * bz) / TILE), Math.floor((cv * bz) / TILE));
    return performance.now() - t0;
  }

  /** True when the tiles for the current view are all painted. */
  get settled(): boolean { return this.ready && this.cache.pending === 0 && !this.fly && !this.zoomTarget; }

  // ---- internals ------------------------------------------------------------------------

  private dprCap = 2;
  private resize(): void {
    const dpr = Math.min(this.dprCap, window.devicePixelRatio || 1);
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    this.dpr = dpr;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    }
    this.camera.setViewport(w, h);
    this.cache.max = Math.max(120, Math.ceil(((w * dpr * 1.42) / TILE + 2) * ((h * dpr * 1.42) / TILE + 2) * 2.6));
  }

  private moved(): void { const c = this.camera; this.emit('move', { cx: c.cx, cy: c.cy, zoom: c.zoom, rot: c.rot }); }

  private bind(): void {
    const el = this.canvas, cam = this.camera;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0, lastX = 0, lastY = 0, lastT = 0, pinch = 0, downX = 0, downY = 0;
    const pos = (e: PointerEvent | WheelEvent | MouseEvent) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as [number, number]; };
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      const [x, y] = pos(e);
      pts.set(e.pointerId, { x, y });
      moved = 0; lastX = x; lastY = y; downX = x; downY = y; lastT = performance.now(); this.isDown = true;
      this.vel.x = this.vel.y = 0; this.fly = null; this.zoomTarget = 0;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    };
    const move = (e: PointerEvent) => {
      const [x, y] = pos(e);
      const p = pts.get(e.pointerId);
      if (!p) {
        if (e.pointerType === 'mouse') this.hover(x, y);
        return;
      }
      p.x = x; p.y = y;
      if (pts.size === 1) {
        const dx = x - lastX, dy = y - lastY;
        moved += Math.abs(dx) + Math.abs(dy);
        cam.panScreen(dx, dy);
        const now = performance.now(), dt = Math.max(1, now - lastT);
        this.vel.x = this.vel.x * 0.5 + (dx / dt) * 0.5; this.vel.y = this.vel.y * 0.5 + (dy / dt) * 0.5;
        lastX = x; lastY = y; lastT = now;
        this.moved();
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (pinch > 0) cam.zoomAbout(mx, my, d / pinch);
        pinch = d; moved += 10;
        this.moved();
      }
    };
    const up = (e: PointerEvent) => {
      const had = pts.delete(e.pointerId);
      if (!had) return;
      const [x, y] = pos(e);
      if (pts.size === 0) {
        this.isDown = false;
        if (moved < 6 && Math.hypot(x - downX, y - downY) < 6) {
          this.vel.x = this.vel.y = 0;
          this.emit('click', { sx: x, sy: y, world: this.screenToWorld(x, y), pick: this.pick(x, y) });
        } else if (performance.now() - lastT > 80 || this.reducedMotion) this.vel.x = this.vel.y = 0;
      } else { const q = [...pts.values()][0]; lastX = q.x; lastY = q.y; this.vel.x = this.vel.y = 0; }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const [x, y] = pos(e);
      const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      this.zoomBy(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0018)), x, y);
    };
    const dbl = (e: MouseEvent) => { const [x, y] = pos(e); this.zoomBy(2, x, y); };
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === '+' || k === '=') this.zoomBy(1.5);
      else if (k === '-' || k === '_') this.zoomBy(1 / 1.5);
      else if (k === 'q') this.rotate(-1);
      else if (k === 'e') this.rotate(1);
      else if (k === '0' || k === 'Home') this.home();
      else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's'].includes(k)) { this.keys.add(k); e.preventDefault(); }
    };
    const ku = (e: KeyboardEvent) => { this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); };
    const blur = () => this.keys.clear();
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('dblclick', dbl);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', blur);
    el.style.touchAction = 'none';
    this.cleanup.push(() => {
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel); el.removeEventListener('dblclick', dbl);
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur);
    });
  }

  private hoverT = 0;
  private hover(x: number, y: number): void {
    const now = performance.now();
    if (now - this.hoverT < 40) return;
    this.hoverT = now;
    const p = this.pick(x, y);
    const id = !p ? null : p.type === 'building' ? 'b:' + p.id : p.type === 'district' ? null : p.id;
    if (id !== this.hoverId) { this.hoverId = id; this.canvas.style.cursor = p && (p.type === 'landmark' || p.type === 'space') ? 'pointer' : ''; }
    this.emit('hover', { sx: x, sy: y, pick: p });
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(64, now - this.lastT);
    this.lastT = now;
    const t0 = performance.now();
    this.update(dt, now);
    this.draw(now, dt);
    const ft = performance.now() - t0;
    const ftList = this.frameTimes; ftList.push(ft); if (ftList.length > 120) ftList.shift();
    this.stats.frame = ft; this.stats.avg = ftList.reduce((a, b) => a + b, 0) / ftList.length; this.stats.max = Math.max(...ftList);
    this.stats.tiles = this.cache.size; this.stats.pending = this.cache.pending; this.stats.tileMs = this.cache.lastRenderMs;
    // adaptive resolution: if plain blitting cannot hold the frame rate, render at a lower pixel ratio
    if (this.cache.pending === 0 && now - this.idleSince > 400 && ft > 24 && this.dpr > 1) {
      if (++this.slow > 45) { this.slow = 0; this.dprCap = Math.max(1, this.dpr - 0.5); this.cache.clear(); this.resize(); this.frameTimes.length = 0; }
    } else if (ft < 12) this.slow = Math.max(0, this.slow - 1);
  };

  private update(dt: number, now: number): void {
    const cam = this.camera;
    let changed = false;
    if (this.fly) {
      const f = this.fly, t = Math.min(1, (now - f.t0) / f.dur), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      cam.cx = f.x0 + (f.x1 - f.x0) * e; cam.cy = f.y0 + (f.y1 - f.y0) * e;
      cam.zoom = Math.exp(Math.log(f.z0) + (Math.log(f.z1) - Math.log(f.z0)) * e);
      if (t >= 1) this.fly = null;
      changed = true;
    }
    if (this.zoomTarget) {
      const k = 1 - Math.exp(-dt / 70);
      const z = Math.exp(Math.log(cam.zoom) + (Math.log(this.zoomTarget) - Math.log(cam.zoom)) * k);
      cam.zoomAbout(this.zoomAnchor[0], this.zoomAnchor[1], z / cam.zoom);
      if (Math.abs(Math.log(this.zoomTarget / cam.zoom)) < 0.003) { cam.zoomAbout(this.zoomAnchor[0], this.zoomAnchor[1], this.zoomTarget / cam.zoom); this.zoomTarget = 0; }
      changed = true;
    }
    if (Math.abs(this.vel.x) + Math.abs(this.vel.y) > 0.01) {
      // inertia (only applies after release: pointermove zeroes it otherwise via direct pan)
      if (!this.dragging()) { cam.panScreen(this.vel.x * dt, this.vel.y * dt); const f = Math.exp(-dt / 260); this.vel.x *= f; this.vel.y *= f; changed = true; }
    }
    if (this.keys.size) {
      const s = dt * 0.7;
      let dx = 0, dy = 0;
      if (this.keys.has('ArrowLeft') || this.keys.has('a')) dx += s;
      if (this.keys.has('ArrowRight') || this.keys.has('d')) dx -= s;
      if (this.keys.has('ArrowUp') || this.keys.has('w')) dy += s;
      if (this.keys.has('ArrowDown') || this.keys.has('s')) dy -= s;
      if (dx || dy) { cam.panScreen(dx, dy); changed = true; }
    }
    // keep the camera over the city
    const [x0, y0, x1, y1] = this.scene.city.bb;
    cam.cx = Math.min(x1, Math.max(x0, cam.cx)); cam.cy = Math.min(y1, Math.max(y0, cam.cy));
    if (changed) this.moved();
  }
  private isDown = false;
  private dragging(): boolean { return this.isDown; }

  private draw(now: number, dt: number): void {
    const ctx = this.ctx, cam = this.camera, dpr = this.dpr, pal = this.pal;
    const W = this.canvas.width, H = this.canvas.height;
    this.cache.frame++;
    // sky
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, pal.sky[0]); g.addColorStop(0.55, pal.sky[1]); g.addColorStop(1, pal.sky[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (pal.night) {
      ctx.fillStyle = '#fff';
      for (const s of this.stars) { ctx.globalAlpha = s[2] * (0.6 + 0.4 * Math.sin(now / 900 + s[0] * 40)); ctx.fillRect(s[0] * W, s[1] * H, dpr, dpr); }
      ctx.globalAlpha = 1;
    }

    // tiles
    const r = cam.rot, dz = cam.zoom * dpr;
    const band = TileCache.bandFor(dz), bz = TileCache.bandZoom(band), scale = dz / bz;
    const cu = isoU(cam.cx, cam.cy, r), cv = isoV(cam.cx, cam.cy, 0, r);
    const span = (b: number) => {
      const z = TileCache.bandZoom(b), s = dz / z;
      return { z, s, tx0: Math.floor((cu * z - W / 2 / s) / TILE), tx1: Math.floor((cu * z + W / 2 / s) / TILE), ty0: Math.floor((cv * z - H / 2 / s) / TILE), ty1: Math.floor((cv * z + H / 2 / s) / TILE) };
    };
    const blit = (b: number, onlyIfMissing: boolean) => {
      const sp = span(b);
      for (let ty = sp.ty0; ty <= sp.ty1; ty++) for (let tx = sp.tx0; tx <= sp.tx1; tx++) {
        const t = this.cache.get(r, pal.name, b, tx, ty);
        if (!t) continue;
        const x0 = Math.round((tx * TILE - cu * sp.z) * sp.s + W / 2), y0 = Math.round((ty * TILE - cv * sp.z) * sp.s + H / 2);
        const x1 = Math.round(((tx + 1) * TILE - cu * sp.z) * sp.s + W / 2), y1 = Math.round(((ty + 1) * TILE - cv * sp.z) * sp.s + H / 2);
        ctx.drawImage(t.canvas, x0, y0, x1 - x0, y1 - y0);
      }
      void onlyIfMissing;
    };
    const cur = span(band);
    const missing: [number, number, number][] = [];
    for (let ty = cur.ty0; ty <= cur.ty1; ty++) for (let tx = cur.tx0; tx <= cur.tx1; tx++) {
      if (!this.cache.get(r, pal.name, band, tx, ty)) { const dx = (tx + 0.5) * TILE - cu * bz, dy = (ty + 0.5) * TILE - cv * bz; missing.push([tx, ty, dx * dx + dy * dy]); }
    }
    const camKey = cam.cx * 3 + cam.cy * 7 + cam.zoom * 1000 + r;
    if (camKey !== this.camKey) { this.camKey = camKey; this.idleSince = now; }
    // better downscaling only once the camera rests: it costs several ms per frame at high pixel ratios
    ctx.imageSmoothingQuality = scale > 0.86 || now - this.idleSince < 140 ? 'low' : 'medium';
    if (missing.length) {
      // stand-ins from coarser, then finer bands while the right ones are painted
      for (let b = band - 6; b < band; b++) blit(b, true);
      if (missing.length > 2) for (let b = band + 2; b > band; b--) blit(b, true);
    }
    blit(band, false);
    // paint missing tiles within a time budget, nearest the centre first
    if (missing.length) {
      missing.sort((a, b) => a[2] - b[2]);
      const start = performance.now(), budget = this.ready ? 9 : 40;
      let n = 0;
      for (const m of missing) {
        const t = this.cache.make(r, pal, band, m[0], m[1], dpr, now);
        const x0 = Math.round((t.tx * TILE - cu * bz) * scale + W / 2), y0 = Math.round((t.ty * TILE - cv * bz) * scale + H / 2);
        const x1 = Math.round(((t.tx + 1) * TILE - cu * bz) * scale + W / 2), y1 = Math.round(((t.ty + 1) * TILE - cv * bz) * scale + H / 2);
        ctx.drawImage(t.canvas, x0, y0, x1 - x0, y1 - y0);
        n++;
        if (performance.now() - start > budget) break;
      }
      this.cache.pending = missing.length - n;
      this.idleSince = now;
    } else {
      this.cache.pending = 0;
      // idle: pre-bake a ring of tiles around the view, then the neighbouring zoom bands
      if (this.ready && now - this.idleSince > 180 && !this.isDown && this.stats.frame < 10) this.prebake(r, pal, band, cu, cv, dz, W, H, now);
    }
    if (!this.ready && this.cache.pending === 0) { this.ready = true; this.emit('ready', {}); }

    // live layers, in CSS pixels
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ambient.draw(ctx, this, now, dt, pal);
    this.drawHighlights(ctx, now);
    for (const o of this.overlays) { ctx.save(); o.fn(ctx, this, now); ctx.restore(); }
    this.labels.draw(ctx, this, pal);

    if (this.fade) {
      const a = 1 - (now - this.fade.t0) / 260;
      if (a <= 0) this.fade = null;
      else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(this.fade.img, 0, 0); ctx.globalAlpha = 1; }
    }
  }

  private idleSince = 0;
  private camKey = 0;
  private slow = 0;
  private prebake(r: number, pal: Palette, band: number, cu: number, cv: number, dz: number, W: number, H: number, now: number): void {
    // never pre-bake into a full cache: that evicts tiles the next idle frame bakes again, forever
    if (this.cache.size >= this.cache.max - 8) return;
    for (const [b, margin] of [[band, 1], [band - 1, 0], [band + 1, 0]] as [number, number][]) {
      const z = TileCache.bandZoom(b), s = dz / z;
      const tx0 = Math.floor((cu * z - W / 2 / s) / TILE) - margin, tx1 = Math.floor((cu * z + W / 2 / s) / TILE) + margin;
      const ty0 = Math.floor((cv * z - H / 2 / s) / TILE) - margin, ty1 = Math.floor((cv * z + H / 2 / s) / TILE) + margin;
      if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > this.cache.max * 0.4) continue;
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        if (this.cache.get(r, pal.name, b, tx, ty)) continue;
        this.cache.make(r, pal, b, tx, ty, this.dpr, now);
        return;
      }
    }
  }

  private drawHighlights(ctx: CanvasRenderingContext2D, now: number): void {
    const ids = this.highlight;
    if (!ids.size && !this.hoverId) return;
    const cam = this.camera, r = cam.rot, scene = this.scene;
    const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 320);
    const ring = (x: number, y: number, z: number, rad: number, strong: boolean) => {
      const [sx, sy] = cam.worldToScreen(x, y, z);
      const rw = rad * cam.zoom * 0.7071, rh = rad * cam.zoom * 0.3536;
      ctx.beginPath(); ctx.ellipse(sx, sy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,214,90,${strong ? 0.2 + 0.12 * pulse : 0.12})`; ctx.fill();
      ctx.lineWidth = strong ? 3 : 2; ctx.strokeStyle = `rgba(255,255,255,${strong ? 0.95 : 0.7})`; ctx.stroke();
      ctx.lineWidth = strong ? 6 + pulse * 4 : 4; ctx.strokeStyle = `rgba(255,190,60,${strong ? 0.4 : 0.25})`; ctx.stroke();
    };
    const building = (idx: number, strong: boolean) => {
      const b = scene.buildings[idx];
      if (!b) return;
      ctx.beginPath();
      for (const z of [b.z0 + b.h]) b.ring.forEach((p, i) => { const s = cam.worldToScreen(p[0], p[1], z); if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); });
      ctx.closePath();
      ctx.fillStyle = strong ? 'rgba(255,214,90,0.45)' : 'rgba(255,255,255,0.28)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.stroke();
    };
    const one = (id: string, strong: boolean) => {
      if (id.startsWith('b:')) { building(Number(id.slice(2)), strong); return; }
      const L = scene.landmarks.find(l => l.id === id);
      if (L) { ring(L.x, L.y, L.z0, L.r * landmarkScale(L.tier, cam.zoom) * 1.05, strong); return; }
      const d = scene.districts.find(q => q.id === id);
      if (d) {
        ctx.beginPath();
        for (const poly of d.rings) for (const rg of poly) { rg.forEach((p, i) => { const s = cam.worldToScreen(p[0], p[1], 0); if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }); ctx.closePath(); }
        ctx.fillStyle = `rgba(255,214,90,${0.14 + 0.08 * pulse})`; ctx.fill('evenodd');
        ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,190,60,0.45)'; ctx.stroke();
        ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.stroke();
      }
    };
    for (const id of ids) one(id, true);
    if (this.hoverId && !ids.has(this.hoverId)) one(this.hoverId, false);
    void r; void rotX; void rotY; void depthOf;
  }
}
