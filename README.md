# Peripatos (Περίπατος) — a walk through Athens

An original property-trading board game played on an isometric map of central Athens: the
map is the board. This README covers the renderer, the street route and the play UI.

A hand-written Canvas 2D isometric renderer for central Athens, built to host an original
property-trading board game. No map library, no WebGL, no UI framework: Vite + TypeScript.
Geometry is © OpenStreetMap contributors (ODbL), baked offline by the geodata pipeline into
`public/data/city.json` (see `docs/DATA_CONTRACT.md`).

![Acropolis at golden hour](docs/screens/05-acropolis-golden.jpg)

More screenshots in [`docs/screens/`](docs/screens).

## Run

```bash
npm install
npm run dev         # http://127.0.0.1:5173
npm test            # Vitest: renderer units, the street route, the rules engine
npm run e2e -- --trace off   # Playwright: map smoke tests and the game played through the UI
npm run route       # rebuild public/data/route.json after city.json or board.json changes
npm run build
```

Data source, in order: `?data=<url>` → `VITE_CITY_URL` → `/data/city.json` → the procedural
fixture in `src/dev/fixture.ts` (`?data=fixture` forces it). Other query switches:
`palette=day|golden|night`, `lang=el`, `rot=0..3`, `board=0` (hide the board loop),
`still` (reduced motion), `ui=0`, `debug` (frame statistics), `explore` (skip the welcome
dialog), `seed=<text>` (fixed dice and decks), `fast` (no animation or bot delay; for tests), `circuits=N` (a shorter game: N laps before the finish).

Controls: drag / one-finger pan with inertia, wheel or pinch to zoom about the cursor,
double-click to zoom, `Q` / `E` rotate in quarter turns, arrows or `WASD` pan, `+` / `-` zoom,
`0` whole city.

The loader (`src/map/loadCity.ts`) accepts both building encodings: v1 `{p, h, k}` objects and
the compact v2 `bk` + delta tuples. Footprints and heights are used as delivered. The board comes from
`content/board.json`; its loop follows the precomputed street route (see "The board route").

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

## Playing

`npm run dev`, then **New game**. The setup dialog takes 2 to 6 seats; each is a person or a
computer (the engine's heuristic bot). The default is one person against three computers.
Several people can share the device: secret ballots then go through a pass-the-device screen.
The game saves to `localStorage` after every action and offers to resume on the next visit.

Everything on screen comes from the rules engine (`src/game`): the UI renders `viewFor(state)`,
offers only `legalActions`, sends them through `reduce` and animates the returned events. Names,
lore, card and event texts come from `content/*.json` (and the compiled rules in the state) by
id. The UI holds no rules.

| Piece | File |
|---|---|
| Controller: session, event playback, walk animation, reveals, scoring | `src/play/app.ts` |
| One interface per prompt kind, trade builder, space card | `src/play/prompts.ts` |
| Board on the map: 44 markers, ownership, levels, tokens, effects | `src/play/boardLayer.ts` |
| Setup dialog, dice, tokens (six original Athenian silhouettes) | `src/play/setup.ts`, `dice.ts`, `tokens.ts` |
| Save/resume, bots | `src/play/session.ts` |
| Strings (EN/EL) and event narration | `src/play/i18n.ts`, `narrate.ts` |

`window.peripatos.sandbox(effect)` applies any effect at a MANAGE prompt through the engine's
`debugApplyEffect` (used by the tests to reach a vote, a trial or an ostracism directly).

## The board route

`npm run route` (`scripts/build-route.ts`, `src/map/routing.ts`) snaps the 44 spaces and routes
every leg, writing `public/data/route.json`. city.json's road layer has holes (old-town lanes
without centrelines, hill paths in fragments), so the router works on a 1.5 m walkability
raster: footprints block, mapped roads and paths are cheap, open ground between buildings is
dearer, hillsides away from a path dearer still, cliffs a last resort. Properties snap to the
street the data names when there is one within 120 m, otherwise to the nearest road; landmark
spaces to the nearest standable path by the landmark; metro spaces to the station. A unit test
fails when route.json is stale. The route is baked into the ground tiles so buildings and
hills hide it; a see-through trace keeps it readable from far away.

To run the e2e suite against the built site under the production headers (CSP):
`npm run build && node scripts/deploy/serve-dist.mjs 5188`, then
`E2E_BASE_URL=http://127.0.0.1:5188 npx playwright test --trace off`.
