import '@fontsource/gfs-didot/greek-400.css';
import '@fontsource/gfs-didot/latin-400.css';
import '@fontsource-variable/commissioner/index.css';
import './style.css';
import { AthensMap } from './map';
import type { City } from './map';
import { makeFixture } from './dev/fixture';
import './play/play.css';
import { mountPlay } from './play/app';
import type { RouteData } from './map/routing';

async function loadRoute(): Promise<RouteData | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/route.json`);
    if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) return (await res.json()) as RouteData;
  } catch { /* straight legs between the hand-placed pins */ }
  return null;
}

async function loadCity(): Promise<{ city: City; source: string }> {
  const q = new URLSearchParams(location.search);
  const url = q.get('data') ?? import.meta.env.VITE_CITY_URL ?? `${import.meta.env.BASE_URL}data/city.json`;
  if (url !== 'fixture') {
    try {
      const res = await fetch(url);
      if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) return { city: (await res.json()) as City, source: url };
    } catch { /* fall through to the fixture */ }
  }
  return { city: makeFixture(), source: 'fixture' };
}

async function main(): Promise<void> {
  const canvas = document.getElementById('map') as HTMLCanvasElement;
  const q = new URLSearchParams(location.search);
  const [{ city, source }, route] = await Promise.all([
    loadCity(),
    loadRoute(),
    Promise.all([document.fonts.load('16px "GFS Didot"', 'AΑθήνα'), document.fonts.load('600 12px "Commissioner Variable"', 'AΑθήνα')]).catch(() => undefined),
  ]);
  const pal = q.get('palette');
  const map = new AthensMap({
    canvas, city,
    lang: q.get('lang') === 'el' ? 'el' : 'en',
    palette: pal === 'day' || pal === 'golden' || pal === 'night' ? pal : 'auto',
    reducedMotion: q.has('still') ? true : undefined,
    rot: q.has('rot') ? Number(q.get('rot')) : undefined,
  });
  if (q.get('ui') === '0') document.body.classList.add('noui');
  // the precomputed street route belongs to the real city data, not to the procedural fixture
  mountPlay(map, source === 'fixture' ? null : route, {
    fast: q.has('fast'), explore: q.has('explore') || q.get('ui') === '0', seed: q.get('seed') ?? undefined, source,
    board: q.get('board') !== '0', circuits: Number(q.get('circuits')) || undefined,
  });
  map.on('ready', () => document.getElementById('poster')?.classList.add('gone'));
  map.start();
  (window as unknown as { athensMap: AthensMap }).athensMap = map;
}

main();
