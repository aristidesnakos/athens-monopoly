# Peripatos (Περίπατος) — a walk through Athens

Stage 1C: the isometric city map and renderer.

A hand-written Canvas 2D isometric renderer for central Athens, built to host an original
property-trading board game. No map library, no WebGL, no UI framework: Vite + TypeScript.
Geometry is © OpenStreetMap contributors (ODbL), baked offline by the geodata pipeline into
`public/data/city.json` (see `docs/DATA_CONTRACT.md`).

![Acropolis at golden hour](docs/screens/05-acropolis-golden.jpg)

More screenshots in [`docs/screens/`](docs/screens).

## Run

```bash
npm install
npm run data:pull   # until the branches are merged: copies city.json and board.json into .cache/
npm run dev         # http://127.0.0.1:5173
npm test            # Vitest: projection, PRNG, picking, labels, clock
npm run e2e -- --trace off   # Playwright smoke test (starts the dev server itself)
npm run build
```

Data source, in order: `?data=<url>` → `VITE_CITY_URL` → `/data/city.json` → the procedural
fixture in `src/dev/fixture.ts` (`?data=fixture` forces it). Other query switches:
`palette=day|golden|night`, `lang=el`, `rot=0..3`, `board=0` (hide the board loop),
`still` (reduced motion), `ui=0`, `debug` (frame statistics).

Controls: drag / one-finger pan with inertia, wheel or pinch to zoom about the cursor,
double-click to zoom, `Q` / `E` rotate in quarter turns, arrows or `WASD` pan, `+` / `-` zoom,
`0` whole city.

The loader (`src/map/loadCity.ts`) accepts both building encodings: v1 `{p, h, k}` objects and
the compact v2 `bk` + delta tuples. Footprints and heights are used as delivered. The board comes from
`content/board.json` (bundled when present); its loop is routed along streets by
`src/map/route.ts` where the road graph connects, with straight legs otherwise.

## How it draws

| Piece | File | Notes |
|---|---|---|
| Projection, camera | `src/map/projection.ts` | `u=(x-y)/2`, `v=(x+y)/4 - z·0.62`, four rotations, terrain-aware inverse |
| Terrain | `src/map/terrain.ts` | hill contours → 4 m height field → marching-squares terraces; the Acropolis is a walled plateau |
| Scene | `src/map/scene.ts` | typologies from kind, height and district, planted trees, per-rotation spatial index, hill occlusion flags |
| Tiles | `src/map/tiles.ts` | everything static is baked into 512 px tiles per rotation × palette × √2 zoom band; a frame is a handful of `drawImage` calls; idle frames pre-bake the surrounding ring |
| Ground | `src/map/draw/ground.ts` | roads as `Path2D` in world space through an iso canvas transform (lane markings by stroke sandwich), districts, greens, terraces with draped paths |
| Buildings, trees | `src/map/draw/buildings.ts` | polykatoikia with balconies, awnings and roof-top solar heaters, tiled neoclassical houses, Cycladic Anafiotika, glass, civic, Byzantine churches, ruins |
| Landmarks | `src/map/landmarks/*` | 37 monuments drawn in code with a small solid-drawing kit (`draw/kit.ts`) |
| Light | `src/map/palette.ts` | day / golden hour / night from the Europe/Athens clock; monuments floodlit at night |
| Labels | `src/map/labels.ts` | English / Greek, halos, greedy collision avoidance, street names along the street |
| Ambient | `src/map/ambient.ts` | cars, pedestrians, Syntagma pigeons, the funicular, swaying trees; honours `prefers-reduced-motion` |

Levels of detail: city zoom shows district tints and glowing outlines over a swept-extrusion
fabric with enlarged landmark icons; mid zoom draws every building; street zoom adds windows,
shutters, awnings, lane markings, live trees and people.

## Renderer API (for the game layer)

```ts
import { AthensMap } from './map';
import { createBoardOverlay } from './map/overlay';

const map = new AthensMap({ canvas, city, lang: 'en', palette: 'auto', rot: 3 });
map.start();

map.flyTo(x, y, zoom?, durationMs?);       // world metres, CSS px per iso unit
map.home();
map.worldToScreen(x, y, z?) -> [sx, sy];   // z defaults to the ground height
map.screenToWorld(sx, sy)   -> [x, y, z];  // follows the terrain
map.lonLatToWorld(lat, lon) -> [x, y];     // uses city.proj
map.groundAt(x, y)          -> z;
map.pick(sx, sy)            -> { type: 'space' | 'landmark' | 'building' | 'district', id, ... } | null;
map.setHighlight(['parthenon', 'plaka', 'b:1234']);
const remove = map.addOverlay((ctx, map, timeMs) => { /* CSS-pixel drawing */ }, hitTest?);
map.on('click' | 'hover' | 'move' | 'palette' | 'ready', handler);
map.setPalette('auto' | 'day' | 'golden' | 'night'); map.setLanguage('en' | 'el');
map.rotate(1 | -1); map.zoomBy(factor, sx?, sy?);
map.settled; map.stats;                    // tiles painted?  rolling frame times
```

`createBoardOverlay(pins)` returns `{ draw, hit, setActive, setPins }` for
`map.addOverlay(draw, hit)`: the board-space pin style and the highlighted route. Overlay hit
targets come back from `pick` as `{ type: 'space', id }`. The renderer holds no game rules.

## Attribution and licence of the data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the
[Open Database Licence (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/). The derived geometry in
`public/data/city.json` is a Derived Database under the same licence; keep the on-map attribution
visible in any deployment.

Deployment: see [`docs/DEPLOY.md`](docs/DEPLOY.md).
