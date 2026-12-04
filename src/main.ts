import '@fontsource/gfs-didot/greek-400.css';
import '@fontsource/gfs-didot/latin-400.css';
import '@fontsource-variable/commissioner/index.css';
import './style.css';
import { AthensMap } from './map';
import type { City } from './map';
import { makeFixture } from './dev/fixture';
import { mountUI, type BoardData } from './ui';

// content/board.json belongs to the game-design workstream; bundle it when it is in the tree.
const bundledBoard = import.meta.glob('../content/board.json', { eager: true, import: 'default' }) as Record<string, BoardData>;

async function loadBoard(): Promise<BoardData | null> {
  const b = Object.values(bundledBoard)[0];
  if (b) return b;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}content/board.json`);
    if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) return (await res.json()) as BoardData;
  } catch { /* no board yet */ }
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
  const [{ city, source }, board] = await Promise.all([
    loadCity(),
    loadBoard(),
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
  mountUI(map, source, board);
  map.on('ready', () => document.getElementById('poster')?.classList.add('gone'));
  map.start();
  (window as unknown as { athensMap: AthensMap }).athensMap = map;
}

main();
