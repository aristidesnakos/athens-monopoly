// Minimal DOM chrome around the canvas. No framework.
import type { AthensMap, PaletteName, PickResult } from './map';
import { athensClock } from './map/palette';
import { LANDMARK_META } from './map/landmarks/meta';
import { createBoardOverlay, type BoardPin } from './map/overlay';
import { DISTRICT_HUES, hex } from './map/palette';
import { routeLoop } from './map/route';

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

export interface BoardData {
  groups: { id: string; en: string; el: string; color: string }[];
  spaces: { id: string; order: number; kind: NonNullable<BoardPin['kind']>; en: string; el: string; lat: number; lon: number; landmark?: string | null; group?: string | null; lore?: { en: string; el: string } }[];
}
const KINDS: Record<'en' | 'el', Record<string, string>> = {
  en: { start: 'Start', property: 'Property', transit: 'Transit', event: 'Event', card: 'Card', tax: 'Tax', rest: 'Rest' },
  el: { start: 'Αφετηρία', property: 'Ιδιοκτησία', transit: 'Συγκοινωνία', event: 'Γεγονός', card: 'Κάρτα', tax: 'Φόρος', rest: 'Στάση' },
};

export function mountUI(map: AthensMap, source: string, boardData: BoardData | null = null): void {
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
  const board = el('button', 'pill'); board.type = 'button';
  bar.append(seg, lang, board);

  const info = el('div', 'card info hidden');
  const help = el('div', 'help');
  const mini = el('canvas', 'mini') as HTMLCanvasElement;
  root.append(head, tools, bar, info, help, mini);

  // ---- board overlay: the real content/board.json when present, else a few sample spaces ----
  const lm = map.scene.city.landmarks ?? {};
  const groupOf = new Map((boardData?.groups ?? []).map(g => [g.id, g]));
  const spaceOf = new Map((boardData?.spaces ?? []).map(sp => [sp.id, sp]));
  const sample: [string, BoardPin['kind'], number][] = [['syntagma_sq', 'start', 0], ['parliament', 'property', 2], ['zappeion', 'property', 2], ['olympieion', 'property', 4], ['hadrians_arch', 'card', 4], ['theatre_dionysus', 'property', 0], ['parthenon', 'property', 0], ['socrates_prison', 'event', 5], ['hephaestus', 'property', 6], ['monastiraki_sq', 'transit', 7], ['kapnikarea', 'property', 7]];
  const pins = (): BoardPin[] => boardData
    ? boardData.spaces.slice().sort((p, q) => p.order - q.order).map(sp => { const w = map.lonLatToWorld(sp.lat, sp.lon); return { id: sp.id, x: w[0], y: w[1], order: sp.order, kind: sp.kind, color: (sp.group && groupOf.get(sp.group)?.color) || '#3d4a5c', label: map.lang === 'el' ? sp.el : sp.en }; })
    : sample.filter(([id]) => lm[id]).map(([id, kind, hue], i) => ({ id, x: lm[id].p[0], y: lm[id].p[1], order: i, kind, color: hex(DISTRICT_HUES[hue] ? shade(DISTRICT_HUES[hue]) : 0x1f5f8b), label: (map.lang === 'el' ? LANDMARK_META[id]?.el : LANDMARK_META[id]?.en) ?? id }));
  // the loop follows streets where the road graph connects; straight legs otherwise (proper snapping is stage 3)
  const line = boardData ? routeLoop(map.scene.city, pins().map(p => [p.x, p.y] as [number, number])) : undefined;
  const overlay = createBoardOverlay(pins(), { line });
  let removeOverlay: (() => void) | null = null;
  const setBoard = (on: boolean) => {
    if (on && !removeOverlay) removeOverlay = map.addOverlay(overlay.draw, overlay.hit);
    else if (!on && removeOverlay) { removeOverlay(); removeOverlay = null; overlay.setActive(null); }
    board.classList.toggle('on', on);
  };
  board.onclick = () => setBoard(!removeOverlay);
  setBoard(boardData ? q.get('board') !== '0' : q.get('board') === '1');

  // ---- info card ---------------------------------------------------------------------------
  let last: PickResult = null;
  const showInfo = (p: PickResult) => {
    last = p;
    const t = T[map.lang];
    if (!p) { info.classList.add('hidden'); map.setHighlight([]); overlay.setActive(null); return; }
    info.classList.remove('hidden'); info.innerHTML = '';
    const k = el('div', 'kicker'), n = el('div', 'name'), s = el('div', 'second');
    const sp = p.type === 'space' ? spaceOf.get(p.id) : undefined;
    if (sp) {
      const g = sp.group ? groupOf.get(sp.group) : undefined;
      k.textContent = `${sp.order} · ${KINDS[map.lang][sp.kind] ?? sp.kind}${g ? ' · ' + (map.lang === 'el' ? g.el : g.en) : ''}`;
      n.textContent = map.lang === 'el' ? sp.el : sp.en; s.textContent = map.lang === 'el' ? sp.en : sp.el;
      map.setHighlight(sp.landmark ? [sp.landmark] : []); overlay.setActive(sp.id);
      info.append(k, n, s);
      const lore = sp.lore?.[map.lang];
      if (lore) info.append(el('div', 'lore', lore));
      return;
    }
    if (p.type === 'landmark' || p.type === 'space') {
      const m = LANDMARK_META[p.id];
      k.textContent = p.type === 'space' ? t.space : (map.lang === 'el' ? 'Μνημείο' : 'Landmark');
      n.textContent = m ? (map.lang === 'el' ? m.el : m.en) : p.id; s.textContent = m ? (map.lang === 'el' ? m.en : m.el) : '';
      map.setHighlight([p.id]); overlay.setActive(p.type === 'space' ? p.id : null);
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
    title.textContent = map.lang === 'el' ? 'ΠΕΡΙΠΑΤΟΣ' : 'PERIPATOS'; sub.textContent = t.sub;
    document.title = `${t.title} — ${t.sub}`;
    clock.textContent = `${t.now} · ${athensClock()} · ${t[map.palette]}`;
    segBtns.forEach((b, i) => { b.textContent = t[modes[i]]; b.classList.toggle('on', map.paletteMode === modes[i]); b.setAttribute('aria-pressed', String(map.paletteMode === modes[i])); });
    lang.textContent = map.lang === 'en' ? 'Ελληνικά' : 'English';
    board.textContent = t.board; help.textContent = t.help + (source === 'fixture' ? ' · fixture data' : '');
    bIn.title = t.zoomIn; bOut.title = t.zoomOut; bL.title = t.rotL; bR.title = t.rotR; bHome.title = t.home;
    for (const b of [bIn, bOut, bL, bR, bHome]) b.setAttribute('aria-label', b.title);
    overlay.setPins(pins());
    document.body.dataset.palette = map.palette;
    if (last) showInfo(last);
  }
  map.on('palette', () => { render(); paintBase(); miniDirty = true; });
  setInterval(render, 30000);
  render(); paintBase(); compass.style.transform = 'rotate(-45deg)'; loop();

  if (q.has('debug')) {
    const dbg = el('div', 'debug'); root.append(dbg);
    setInterval(() => { const s = map.stats; dbg.textContent = `frame ${s.avg.toFixed(1)} ms avg · ${s.max.toFixed(1)} max · tiles ${s.tiles} · pending ${s.pending} · tile ${s.tileMs.toFixed(1)} ms · zoom ${map.camera.zoom.toFixed(2)}`; }, 400);
  }
}

function shade(c: number): number {
  const r = ((c >> 16) & 255) * 0.72, g = ((c >> 8) & 255) * 0.72, b = (c & 255) * 0.72;
  return ((r | 0) << 16) | ((g | 0) << 8) | (b | 0);
}
