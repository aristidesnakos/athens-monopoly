# Geodata pipeline (Stage 1A)

Turns OpenStreetMap data for the extent in `docs/PLAN.md` §5 into `public/data/city.json`
(shape defined by `docs/DATA_CONTRACT.md`). Data © OpenStreetMap contributors (ODbL).

## Rerun

```bash
pip install -r pipeline/requirements.txt
python3 pipeline/build.py      # cache -> public/data/city.json + city.meta.json (about 10 s)
python3 pipeline/validate.py   # contract + size check
python3 pipeline/preview.py    # public/data/preview.png (top-down sanity render)
```

`build.py` calls `fetch.py` first; with a complete cache nothing is downloaded. On a fresh
checkout `pipeline/cache/` (git-ignored) is empty, so the first run downloads the extent
from `api.openstreetmap.org/api/0.6/map` as 117 tiles of 0.005 degrees (a tile is split in four on HTTP 400),
one request at a time with a 1.2 s pause, honouring 429 retry hints. Expect roughly 40 minutes and about 190 MB
of cache. Every raw response is cached and elements are deduplicated by id when merged.
Overpass and Geofabrik were not reachable from the build environment, so they are not used.

Modules: `fetch.py` (tiles) / `osm.py` (merge) / `geo.py` (projection, geometry) / `features.py`
(buildings, roads, rail, areas, trees, stations) / `districts.py` / `hills.py` + `terrain.py` /
`landmarks.py` (explicit OSM ids) / `build.py` (assembly) / `validate.py` / `preview.py`.

Provenance for every landmark, district and hill is written to `public/data/city.meta.json`
(not part of the contract, safe to ignore).

## Output and size (contract v2)

`city.json` is about 2.5 MB against the 4.5 MB budget. Buildings use the compact form `[kIdx, h, x0, y0, dx1, dy1, ...]` with the
`bk` table; one entry per real OSM footprint (about 53,600), no merging, 1.5 m simplification, footprints under 12 m² dropped.

## Decisions a consumer should know about

- **Building heights.** OSM `height` (1,449) or `building:levels` x 3.2 (1,678) where present; the other ~50,500 are estimates
  seeded from the OSM id (`features.estimate_height`, relation ids offset by 2^40): Plaka/Anafiotika/Thiseio/Psyrri 2 to 4 floors;
  Kolonaki/Omonia/Syntagma/Exarcheia/Pangrati/Koukaki 5 to 8 (bigger footprints taller); elsewhere 3 to 7; churches 8 to 16 m,
  ancient 3 to 7 m, museums 10 to 16 m, civic about 10 to 20 m, sheds 3 to 5 m. Heights are deterministic on rerun. Estimated heights are not real.
- **Zones.** Untagged footprints (no height/levels) inside `green.arch` or the Acropolis plateau become `ancient` (2 to 5 m); those inside a hill's outermost contour or a park polygon over 2,000 m² become `other` (2 to 5 m), seeded. Footprints overlapping a building-sized landmark `fp` by more than 50% are dropped (the renderer draws the landmark); area-type landmarks (gardens, squares, campuses, Kerameikos, Pnyx, stadium) are exempt. This also drops tagged duplicates such as the Odeon, church and museum footprints that coincide with their landmark (flip `features.AREA_LANDMARKS` or the check if undesired). `validate.py` fails on any res/com building above 8 m inside an archaeological polygon.
- **Archaeological sites (older note).** Untagged footprints (no height/levels, kind res/com/other) inside `green.arch` polygons or the Acropolis plateau are reclassified `ancient` and given 2 to 4 m (46 of them); tagged structures keep their own kind and height.
- **Kinds.** Untagged `building=yes` is classified `res` (assumption); `other` is only sheds, roofs, huts and similar.
- **Roads.** Tunnels, parking aisles, driveways and sidewalk/crossing footways are dropped. Segments are merged per (class, name)
  and simplified at 3 m. Unnamed local streets under 12 m and unnamed footways under 35 m are dropped. Names are `name:en`, else
  as `"English|Ελληνικά"` (English: `name:en`, else `int_name`, else transliterated `name`; Greek: `name:el`, else `name`), kept for classes 0 to 2 and Ermou, Dionysiou Areopagitou, Apostolou Pavlou, Adrianou.
- **Rail.** Surface metro, tram, heavy rail only. Station `lines` come from OSM route relations (M1/M2/M3/T6); funicular is `F`.
- **Trees.** Only OSM `natural=tree` nodes (1,396).

## Districts (property groups)

15 neighbourhoods from PLAN §5 plus 4 hill districts. Provenance is in `city.meta.json`.

| Source | Districts |
|---|---|
| OSM polygon taken as is | exarcheia (relation), mets (way), makrygianni (way), strefi / lycabettus / philopappos (forest / park polygons of the hill) |
| **Derived** (Voronoi of OSM `place` nodes, radius-capped, minus the real polygons above) | plaka, anafiotika, monastiraki, psyrri, thiseio, kerameikos, gazi, omonia, kolonaki, pangrati, koukaki |
| **Derived, fallback coordinate** (no usable place node) | syntagma (Syntagma Square, 37.9755 N 23.7348 E) |
| **Derived from hill contours** | acropolis (outermost contour ring) |

The 19 districts are a strict partition (no overlaps beyond a few hundred m² of rounding; `validate.py` checks pairs). Real OSM polygons
and hill polygons have priority (acropolis, philopappos, lycabettus, strefi, exarcheia, mets, makrygianni). The Voronoi districts are then
snapped: the Voronoi cells are cut into faces by the class 0 to 2 roads and named pedestrian streets, and a face goes wholly to the district that holds
most of it unless another district holds a part more than 1,500 m² away from the face edge (that part keeps the Voronoi cut). About 60% of the
shared district boundaries end up on those roads (`district_snap` in `city.meta.json`); the rest cut through blocks with no major road nearby.
Each district has `src` (`osm` or `derived`), and hills have `src: derived` (contours are derived). Neighbouring areas that are not
game districts (Petralona, Neos Kosmos, Kypseli and others) are used as invisible seeds so the named cells do not spread.

## Hills and contours: approximations

There is no DEM available, so **the contour rings are not surveyed contours.** Each hill has 3 to 6 nested rings
made from a real OSM outline, and their `z` is a linear interpolation between `base` and the peak.

- *outward* (acropolis, philopappos, areopagus, pnyx, nymphs): the OSM summit outline (Acropolis relation, Philopappos
  monument, Areopagus ruins, Pnyx site, or a small circle round the peak) is the top ring; the lower rings are that outline buffered
  outward to an estimated foot distance (Acropolis 105 m, Philopappos 230 m, Areopagus 55 m, Pnyx 75 m, Nymphs 120 m).
- *inward* (lycabettus, strefi, ardittos): the OSM forest/wood polygon of the hill is the foot ring, and inner rings are that
  polygon scaled toward the peak. Lycabettus' polygon extends far east of the peak, so its rings are lopsided
  (steeper west face), which matches the real hill only roughly.

Elevations. Peaks come from OSM `ele` tags, cross-checked against en.wikipedia.org (details and URLs in `city.meta.json` under `hills.*.elevation_check`):
verified: Lycabettus 277, Ardittos 133. **Corrected:** Strefi OSM 159 -> 150 (Wikipedia, "approximately 150 m"). Conflict, kept OSM: Acropolis 156
(Wikipedia says the rock rises 150 m). Unverified (no more Wikipedia retries; treat as OSM-only): Philopappos 147, Areopagus 102, Pnyx 94, Hill of the Nymphs 85 (the Wikipedia articles give no elevation).
**Estimated:** every hill's `base` (street level at the foot: 64 to 125 m), and every landmark `z` that is not a peak.
Landmark `z` comes from `terrain.py`: inside a hill it is interpolated between contours, elsewhere it is an inverse-distance blend
of about 20 hand-estimated street spot heights (95 m at Syntagma, 60 m at Kerameikos, ...). Treat landmark `z` as +/- 10 m.

## Landmarks

All 37 contract ids resolve to explicit OSM elements (`landmarks.SPEC`), each with footprint ring, anchor and long-axis `rot`
(degrees clockwise from north, 0 to 179, from the minimum rotated rectangle). Nothing needed a fallback coordinate.
Notes:

- `socrates_prison`: anchor is OSM node 778533784 "Prison of Socrates" (traditional attribution); footprint is way 1567821501,
  the mapped rock-cut chambers on the north-east slope of Philopappos Hill.
- `areopagus`: footprint is the ruins way, anchor is the OSM peak node.
- `lycabettus_chapel`: anchor is the Agios Georgios node, footprint the church building beside it.
- `lycabettus_funicular`: the lower (Aristippou) station building.
- `polytechnic`: the NTUA Patission campus polygon. `university`: the Propylaia main building on Panepistimiou (way 846736983, tagged only `name=Πανεπιστήμιον`).
- `national_library`: the Vallianeios building (the neoclassical National Library). `zappeion`: the Zappeion Megaron.
- `olympieion`: the temple ruins way (not the larger archaeological-site polygon, which is in `green.arch`).
- `national_garden`, `kerameikos`, squares: the area polygons, so `fp` is large; the anchor is the polygon centroid.

## Other cities

`pipeline/openslice/` is a city-agnostic prototype of this pipeline (Overture Maps + Copernicus DEM, any bbox).
See `pipeline/openslice/README.md` and `docs/OPEN_PIPELINE.md`. The Athens build above is unchanged.
