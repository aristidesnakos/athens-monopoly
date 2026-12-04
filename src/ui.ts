// Minimal DOM chrome around the canvas. No framework.
import type { AthensMap, PaletteName, PickResult } from './map';
import { athensClock } from './map/palette';
import { LANDMARK_META } from './map/landmarks/meta';
import { DISTRICT_HUES, hex } from './map/palette';

const T = {
  en: { title: 'Peripatos', sub: 'A walk through Athens', now: 'Athens now', day: 'Day', golden: 'Golden hour', night: 'Night', auto: 'Live', board: 'Board', building: 'Building', district: 'District', space: 'Board space', height: 'm tall', help: 'Drag to pan · scroll to zoom · Q / E to rotate', zoomIn: 'Zoom in', zoomOut: 'Zoom out', rotL: 'Rotate left', rotR: 'Rotate right', home: 'Whole city', fly: 'Go there' },
  el: { title: 'Περίπατος', sub: 'Ένας περίπατος στην Αθήνα', now: 'Αθήνα τώρα', day: 'Ημέρα', golden: 'Χρυσή ώρα', night: 'Νύχτα', auto: 'Ζωντανά', board: 'Ταμπλό', building: 'Κτίριο', district: 'Συνοικία', space: 'Θέση ταμπλό', height: 'μ. ύψος', help: 'Σύρετε για μετακίνηση · ρόδα για ζουμ · Q / E για περιστροφή', zoomIn: 'Μεγέθυνση', zoomOut: 'Σμίκρυνση', rotL: 'Περιστροφή αριστερά', rotR: 'Περιστροφή δεξιά', home: 'Όλη η πόλη', fly: 'Πήγαινε' },
};
const KIND = { en: { res: 'Residential', com: 'Commercial', civic: 'Civic', church: 'Church', ancient: 'Ancient', museum: 'Museum', other: 'Building' }, el: { res: 'Κατοικίες', com: 'Εμπορικό', civic: 'Δημόσιο', church: 'Εκκλησία', ancient: 'Αρχαίο', museum: 'Μουσείο', other: 'Κτίριο' } };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export interface ChromeHooks {
  /** Fill the info card for a board space; return false to fall back to the landmark card. */
  spaceInfo?(id: string, card: HTMLElement): boolean;
  /** Called after the language or palette changed. */
  onRender?(): void;
  /** Called when the "Board" toggle changes. */
  onBoard?(on: boolean): void;
  /** Called when the info card opens or closes. */
  onInfo?(pick: PickResult): void;
  boardOn?: boolean;
  /** The game's name and subtitle in a language (from content). */
  title?(lang: 'en' | 'el'): { name: string; sub: string };
}
export interface Chrome { render(): void; showInfo(p: PickResult): void; bar: HTMLElement; head: HTMLElement; setLanguage(lang: 'en' | 'el'): void }

export function mountUI(map: AthensMap, source: string, hooks: ChromeHooks = {}): Chrome {
  const root = document.getElementById('ui')!;
  const q = new URLSearchParams(location.search);
  root.innerHTML = '';

  const head = el('div', 'card head');
  const title = el('div', 'title'), sub = el('div', 'sub'), clock = el('div', 'clock');
  head.append(title, sub, clock);

  const tools = el('div', 'tools');
  const btn = (label: string, glyph: string, fn: () => void) => { const b = el('button', 'tool', glyph); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.onclick = fn; tools.append(b); return b; };
  const bIn = btn('', '+', () => map.zoomBy(1.6)), bOut = btn('', '−', () => map.zoomBy(1 / 1.6));
  const bL = btn('', '⟲', () => map.rotate(-1)), bR = btn('', '⟳', () => map.rotate(1));
  const bHome = btn('', '⌂', () => map.home());
  const compass = el('div', 'compass'); compass.innerHTML = '<span>N</span>'; tools.append(compass);

  const bar = el('div', 'card bar');
  const seg = el('div', 'seg'); seg.setAttribute('role', 'group');
  const modes: (PaletteName | 'auto')[] = ['auto', 'day', 'golden', 'night'];
  const segBtns = modes.map(m => { const b = el('button', 'segbtn'); b.type = 'button'; b.onclick = () => map.setPalette(m); seg.append(b); return b; });
  const lang = el('button', 'pill'); lang.type = 'button';
  lang.onclick = () => { map.setLanguage(map.lang === 'en' ? 'el' : 'en'); render(); };
  lang.dataset.act = 'lang';
  const board = el('button', 'pill'); board.type = 'button';
  bar.append(seg, lang, board);

  const info = el('div', 'card info hidden');
  const help = el('div', 'help');
  const mini = el('canvas', 'mini') as HTMLCanvasElement;
  root.append(head, tools, bar, info, help, mini);

  let boardOn = hooks.boardOn !== false;
  const setBoard = (on: boolean) => { boardOn = on; board.classList.toggle('on', on); board.setAttribute('aria-pressed', String(on)); hooks.onBoard?.(on); };
  board.onclick = () => setBoard(!boardOn);
  board.classList.toggle('on', boardOn); board.setAttribute('aria-pressed', String(boardOn));

  // ---- info card ---------------------------------------------------------------------------
  let last: PickResult = null;
  const showInfo = (p: PickResult) => {
    last = p;
    const t = T[map.lang];
    if (!p) { info.classList.add('hidden'); map.setHighlight([]); hooks.onInfo?.(null); return; }
    hooks.onInfo?.(p);
    info.classList.remove('hidden'); info.innerHTML = '';
    const k = el('div', 'kicker'), n = el('div', 'name'), s = el('div', 'second');
    if (p.type === 'space' && hooks.spaceInfo?.(p.id, info)) { hooks.onInfo?.(p); return; }
    if (p.type === 'landmark' || p.type === 'space') {
      const m = LANDMARK_META[p.id];
      k.textContent = p.type === 'space' ? t.space : (map.lang === 'el' ? 'Μνημείο' : 'Landmark');
      n.textContent = m ? (map.lang === 'el' ? m.el : m.en) : p.id; s.textContent = m ? (map.lang === 'el' ? m.en : m.el) : '';
      map.setHighlight([p.id]);
      const L = map.scene.landmarks.find(l => l.id === p.id);
      if (L) { const go = el('button', 'pill go', t.fly); go.type = 'button'; go.onclick = () => map.flyTo(L.x, L.y, Math.max(map.camera.zoom, 3.2)); info.append(k, n, s, go); return; }
    } else if (p.type === 'district') {
      const d = map.scene.districts.find(x => x.id === p.id)!;
      k.textContent = t.district; n.textContent = map.lang === 'el' ? d.el : d.en; s.textContent = map.lang === 'el' ? d.en : d.el;
      map.setHighlight([p.id]);
    } else {
      k.textContent = t.building; n.textContent = KIND[map.lang][p.kind]; s.textContent = `${Math.round(p.h)} ${t.height}`;
      map.setHighlight(['b:' + p.id]);
    }
    info.append(k, n, s);
  };
  map.on('click', e => showInfo(e.pick));

  // ---- minimap -----------------------------------------------------------------------------
  const MW = 168, MH = 132, dpr = Math.min(2, window.devicePixelRatio || 1);
  mini.width = MW * dpr; mini.height = MH * dpr; mini.style.width = MW + 'px'; mini.style.height = MH + 'px';
  const mctx = mini.getContext('2d')!;
  const [bx0, by0, bx1, by1] = map.scene.city.bb;
  const ms = Math.min(MW / (bx1 - bx0), MH / (by1 - by0)), mox = (MW - (bx1 - bx0) * ms) / 2, moy = (MH - (by1 - by0) * ms) / 2;
  const mp = (x: number, y: number): [number, number] => [mox + (x - bx0) * ms, moy + (y - by0) * ms];
  const base = document.createElement('canvas'); base.width = mini.width; base.height = mini.height;
  const paintBase = () => {
    const c = base.getContext('2d')!; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, MW, MH);
    const night = map.palette === 'night';
    c.fillStyle = night ? '#1a2240' : '#efe6d2'; c.fillRect(mox, moy, (bx1 - bx0) * ms, (by1 - by0) * ms);
    const poly = (rings: [number, number][][], fill: string) => { c.beginPath(); for (const r of rings) { r.forEach((p, i) => { const s = mp(p[0], p[1]); if (i) c.lineTo(s[0], s[1]); else c.moveTo(s[0], s[1]); }); c.closePath(); } c.fillStyle = fill; c.fill('evenodd'); };
    map.scene.districts.forEach(d => { for (const pl of d.rings) poly(pl, hex(DISTRICT_HUES[d.hue % DISTRICT_HUES.length]) + (night ? '55' : '99')); });
    for (const p of map.scene.city.green?.park ?? []) poly(p, night ? '#2f4a3a' : '#a8bd7a');
    for (const h of map.scene.city.hills ?? []) h.contours.forEach((ct, i) => poly([ct.ring], night ? `rgba(190,160,110,${0.25 + i * 0.08})` : `rgba(170,130,80,${0.22 + i * 0.1})`));
    c.strokeStyle = night ? 'rgba(255,214,150,0.7)' : 'rgba(255,255,255,0.95)'; c.lineWidth = 1;
    for (const r of map.scene.city.roads ?? []) { if (r[0] > 1) continue; c.beginPath(); r[1].forEach((p, i) => { const s = mp(p[0], p[1]); if (i) c.lineTo(s[0], s[1]); else c.moveTo(s[0], s[1]); }); c.stroke(); }
  };
  const paintMini = () => {
    mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, mini.width, mini.height); mctx.drawImage(base, 0, 0);
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cam = map.camera, cs = [cam.screenToPlane(0, 0), cam.screenToPlane(cam.w, 0), cam.screenToPlane(cam.w, cam.h), cam.screenToPlane(0, cam.h)];
    mctx.beginPath(); cs.forEach((p, i) => { const s = mp(p[0], p[1]); if (i) mctx.lineTo(s[0], s[1]); else mctx.moveTo(s[0], s[1]); }); mctx.closePath();
    mctx.fillStyle = 'rgba(200,85,58,0.16)'; mctx.fill(); mctx.strokeStyle = '#c8553a'; mctx.lineWidth = 1.5; mctx.stroke();
  };
  mini.onclick = e => { const r = mini.getBoundingClientRect(); map.flyTo(bx0 + (e.clientX - r.left - mox) / ms, by0 + (e.clientY - r.top - moy) / ms); };
  let miniDirty = true;
  map.on('move', () => { miniDirty = true; compass.style.transform = `rotate(${-45 - map.camera.rot * 90}deg)`; });
  const loop = () => { if (miniDirty) { paintMini(); miniDirty = false; } requestAnimationFrame(loop); };

  // ---- text --------------------------------------------------------------------------------
  function render(): void {
    const t = T[map.lang];
    document.documentElement.lang = map.lang;
    const gt = hooks.title?.(map.lang) ?? { name: t.title, sub: t.sub };
    title.textContent = gt.name.toLocaleUpperCase(map.lang === 'el' ? 'el-GR' : 'en-US'); sub.textContent = gt.sub || t.sub;
    document.title = `${gt.name} — ${gt.sub || t.sub}`;
    clock.textContent = `${t.now} · ${athensClock()} · ${t[map.palette]}`;
    segBtns.forEach((b, i) => { b.textContent = t[modes[i]]; b.classList.toggle('on', map.paletteMode === modes[i]); b.setAttribute('aria-pressed', String(map.paletteMode === modes[i])); });
    lang.textContent = map.lang === 'en' ? 'Ελληνικά' : 'English';
    board.textContent = t.board; help.textContent = t.help + (source === 'fixture' ? ' · fixture data' : '');
    bIn.title = t.zoomIn; bOut.title = t.zoomOut; bL.title = t.rotL; bR.title = t.rotR; bHome.title = t.home;
    for (const b of [bIn, bOut, bL, bR, bHome]) b.setAttribute('aria-label', b.title);
    document.body.dataset.palette = map.palette;
    hooks.onRender?.();
    if (last) showInfo(last);
  }
  map.on('palette', () => { render(); paintBase(); miniDirty = true; });
  setInterval(render, 30000);
  render(); paintBase(); compass.style.transform = 'rotate(-45deg)'; loop();

  if (q.has('debug')) {
    const dbg = el('div', 'debug'); root.append(dbg);
    setInterval(() => { const s = map.stats; dbg.textContent = `frame ${s.avg.toFixed(1)} ms avg · ${s.max.toFixed(1)} max · tiles ${s.tiles} · pending ${s.pending} · tile ${s.tileMs.toFixed(1)} ms · zoom ${map.camera.zoom.toFixed(2)}`; }, 400);
  }
  return { render, showInfo, bar, head, setLanguage: l => { map.setLanguage(l); render(); } };
}

function shade(c: number): number {
  const r = ((c >> 16) & 255) * 0.72, g = ((c >> 8) & 255) * 0.72, b = (c & 255) * 0.72;
  return ((r | 0) << 16) | ((g | 0) << 8) | (b | 0);
}
