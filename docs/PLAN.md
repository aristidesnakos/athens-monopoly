# Peripatos — project plan

**Peripatos** (Περίπατος, "a walk"), subtitle "A walk through Athens", is the game's name,
chosen by the owner on 2026-12-04 as the **working title**. It is an original property-trading game
set on a real map of Athens. A first trademark and app-store screen the same day found a live
Android game with the same name and a similar theme, so the name is **not cleared for public
use** and the owner has parked the naming decision. Do not launch publicly, list in a store or
advertise under it. See `docs/game/brand/README.md`.

Owner decisions on the same date: keep the designer's defaults for Kleos value (₯50),
ostracism (2 turns), fixed-round game end, the 2-player fallbacks, and the ₯100-per-seat
starting bonus. See `docs/game/DESIGN.md`.

## 1. What the reference actually is

Reference: <https://map.seranova.jp/tokyo/> (studied 2026-12-04, rendered and unpacked).

It looks like a 3D map product but uses **no map library and no WebGL**. Findings:

| Aspect | What it does |
|---|---|
| Rendering | One `<canvas>`, **Canvas 2D only** (13 `getContext("2d")`, zero WebGL/Three/MapLibre/Leaflet). A hand-written isometric painter. |
| Projection | Lat/lon → local metres around a city origin (`x=(lon-lon0)*mPerLon`, `y=(lat0-lat)*mPerLat`), then iso: `sx=(x-y)*0.5`, `sy=(x+y)*0.25 - z*0.62`. |
| Geodata | OpenStreetMap, **pre-baked offline** into one `city.json` (1.1 MB): land, ward polygons, water, parks, 5,044 road polylines in 4 classes, 7,013 building lots as compact tuples, 1,574 real tower footprints with heights, 3,817 trees, a rail loop. Integer metres, no runtime tile fetching. |
| Landmarks | ~33 named anchor points in the data; each landmark is **drawn procedurally in code** (Tokyo Tower, shrines, bridges), not loaded as a model or image. |
| Buildings | Generic lots are extruded boxes with procedural lit windows and roofs; a seeded PRNG keeps the city identical on every load. |
| Life | Animated cars on roads, ships, blimp, drones, fireworks, weather (rain/snow from a forecast baked into the JSON), day/dusk/night palette driven by the real local clock, optional WebAudio. |
| Shell | Vite-built single bundle (413 KB), one sprite atlas (WebP), self-hosted fonts, a static poster image shown until the live canvas has drawn, minimap, search, guided tour, EN/JA. |
| Interaction | Pan/zoom/rotate on the canvas, hit-testing buildings to open a profile panel. |

The fidelity comes from three things, in order: real street geometry, a consistent
hand-tuned art direction, and bespoke landmark drawings. None of it needs heavy tooling.

## 2. Tool set for the Athens build

| Need | Tool | Why |
|---|---|---|
| Street, building, park, coast geometry | OpenStreetMap via Overpass API (Geofabrik Greece extract as fallback) | Same source as the reference; ODbL, attribution required. |
| Geometry processing | Python: `shapely`, `pyproj`, `osmium`/`requests` | Clip, simplify, classify, quantise to integer metres. |
| Terrain | Hand-authored hill height field (Acropolis, Lycabettus, Philopappos, Areopagus, Pnyx, Strefi, Ardittos) from OSM peak elevations | Athens is defined by its hills; Tokyo's renderer is flat. This is the one place we must go beyond the reference. |
| App shell | Vite + TypeScript, no UI framework for the map | Matches the reference's weight and load time. |
| Renderer | Canvas 2D isometric painter, seeded PRNG, `requestAnimationFrame` | Proven by the reference; full art control. |
| Landmark art | Procedural canvas drawings per landmark | Parthenon, Erechtheion, Odeon of Herodes Atticus, Temple of Olympian Zeus, Panathenaic Stadium, Parliament, etc. |
| Game state | Pure TypeScript reducer, deterministic, seedable | Testable without the canvas; multiplayer-ready later. |
| Content | JSON in `content/`, bilingual EN/EL, every fact sourced | Keeps writers and engineers out of each other's files. |
| Tests | Vitest (rules), Playwright (visual smoke) | |
| Hosting | Static deploy (Vercel) | No server needed for hot-seat play. |

## 3. Stages

| # | Stage | Model | Depends on | Output |
|---|---|---|---|---|
| 0 | Reference study, plan, contracts | (orchestrator) | — | `docs/` |
| 1A | Geodata pipeline | Sonnet 5.5 | 0 | `pipeline/`, `public/data/city.json` |
| 1B | Game design and cultural content | Opus 5.5 | 0 | `content/`, `docs/game/` |
| 1C | Map design and renderer | **Fable 5.2** | 0 (fixture first, then 1A data) | app scaffold, `src/map/` |
| 2 | Game engine and play UI | Opus 5.5 | 1B, 1C | `src/game/`, `src/ui/` |
| 3 | Integration: route snapping of the board path onto real streets, tokens moving on the map | Fable 5.2 | 1A, 2 | |
| 4 | QA, accessibility, performance, deploy | Sonnet 5.5 | 3 | |

Stages 1A, 1B and 1C run in parallel. They cannot collide because each owns disjoint paths.

## 4. File ownership (do not write outside your lane)

| Session | Owns | Branch |
|---|---|---|
| 1A Geodata | `pipeline/**`, `public/data/**` | `claude/athens-geodata` |
| 1B Game design | `content/**`, `docs/game/**` | `claude/athens-board-design` |
| 1C Map renderer | everything else at the root (`package.json`, `index.html`, `vite.config.*`, `src/**`, `tests/**`) | `claude/athens-map-renderer` |
| Orchestrator | `docs/PLAN.md`, `docs/DATA_CONTRACT.md` | `claude/great-mendel-eywmax` |

Current ownership (2026-12-04, after stages 1A to 2A merged; the table above is history):

| Session | Owns | Branch |
|---|---|---|
| Design and engine: finish space, an arrival event on every space, Acropolis sunset hold | `content/**`, `docs/game/**`, `src/game/**`, `tests/game/**` | `claude/athens-finish-events` |
| Play UI and street route (one human against bots first) | `src/play/**`, `src/map/**`, `src/main.ts`, `src/ui.ts`, `tests/e2e/**`, `tests/unit/**`, `scripts/build-route.ts`, `public/data/route.json`, `index.html`, `package.json` | `claude/peripatos-play-ui` |
| Deploy | `vercel.json`, `scripts/deploy/**`, `docs/DEPLOY.md` | `claude/peripatos-deploy` |
| Coordinator | `docs/PLAN.md`, `docs/DATA_CONTRACT.md`, merges | `claude/great-mendel-eywmax` |

Current goal (owner, 2026-12-04): one human plays a whole game against bots on the Athens map,
from a clearly marked start (Syntagma) to a designated finish, with an event at every space.

If a contract in `docs/DATA_CONTRACT.md` needs to change, do not edit it: write the proposed
change in your final report and message the orchestrator.

## 5. Map extent

Historic and central Athens, roughly 5.5 km × 5 km:

- South-west corner 37.9520, 23.7020 — north-east corner 37.9960, 23.7640
- Projection origin: Syntagma Square, 37.9755, 23.7348
- Must include: Acropolis and its slopes, Ancient Agora, Areopagus, Pnyx, Philopappos Hill
  (with the cave known as the Prison of Socrates), Plaka, Anafiotika, Monastiraki, Psyrri,
  Thiseio, Kerameikos, Gazi, Omonia, Exarcheia, Strefi Hill, Kolonaki, Lycabettus, Syntagma,
  the National Garden, Zappeion, Temple of Olympian Zeus, Panathenaic Stadium, Mets,
  Pangrati, Koukaki, Makrygianni.

## 6. Rules for all sessions

- The reference site is for studying technique. Do not copy its code, data, artwork, fonts
  or text.
- OSM data is ODbL: keep an "© OpenStreetMap contributors" attribution visible on the map.
- Design an original game. Do not reproduce the Monopoly board layout, card texts, token
  designs, or naming.
- Cultural and historical statements must be accurate and sourced. Where tradition and
  scholarship disagree (the "Prison of Socrates" is a traditional attribution, not an
  established fact), say so in the lore text.
