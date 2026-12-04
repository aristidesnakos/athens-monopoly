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

## Output and size

`city.json` stays under the 2.5 MB budget. Knobs, in order of impact: `features.GRID`,
`features.MERGED_TOL`, `features.buildings(min_area)`, road minimum lengths in `features.roads`.

## Decisions a consumer should know about

- **Buildings.** Raw OSM has about 53,000 footprints in the extent (5.3 MB as JSON). To fit the budget,
  anonymous lots (kind `res`/`com`/`other`, no height tag, no wikidata/historic tag) are
  **merged**: footprints that touch are dissolved into one polygon, per kind, inside 140 m grid cells,
  with 2.4 m simplification. Every church, museum, civic, ancient building, every building with a `height`
  or `building:levels` tag, and every wikidata/historic-tagged building stays a separate entry at
  1.5 m simplification. Merged blocks get the default height of their kind, so heights there are placeholders.
  Footprints under 20 m² are dropped.
- **Kinds.** Untagged `building=yes` is classified `res` (central Athens is mostly apartment blocks).
  This is an assumption; `other` is only used for sheds, roofs, huts, containers and similar.
  Default heights: res 16, com 14, civic 14, museum 14, church 12, other 9, ancient 5 m.
- **Roads.** Tunnels, parking aisles, driveways and sidewalk/crossing footways are dropped. Segments are
  merged per (class, name) and simplified at 3 m. Unnamed local streets shorter than 12 m and unnamed
  footways shorter than 35 m are dropped for size. Names are `name:en`, else transliterated `name` (ELOT-like,
  `translit.py`). Names are kept for classes 0 to 2 and for Ermou, Dionysiou Areopagitou, Apostolou Pavlou and Adrianou.
- **Rail.** Only surface metro, tram and heavy-rail ways. Station `lines` come from OSM route relations
  (M1/M2/M3/T6); funicular stations get `F`.
- **Trees.** Only OSM `natural=tree` nodes (1,396); none are generated.

## Districts (property groups)

15 neighbourhoods from PLAN §5 plus 4 hill districts. Provenance is in `city.meta.json`.

| Source | Districts |
|---|---|
| OSM polygon taken as is | exarcheia (relation), mets (way), makrygianni (way), strefi / lycabettus / philopappos (forest / park polygons of the hill) |
| **Derived** (Voronoi of OSM `place` nodes, radius-capped, minus the real polygons above) | plaka, anafiotika, monastiraki, psyrri, thiseio, kerameikos, gazi, omonia, kolonaki, pangrati, koukaki |
| **Derived, fallback coordinate** (no usable place node) | syntagma (Syntagma Square, 37.9755 N 23.7348 E) |
| **Derived from hill contours** | acropolis (outermost contour ring) |

Voronoi cells are not snapped to streets, so boundaries are approximate. Neighbouring areas that are not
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

Elevations. **Sourced (OSM `ele` tag):** Acropolis 156 (relation), Lycabettus 277, Philopappos 147, Areopagus 102,
Pnyx 94, Hill of the Nymphs 85, Strefi 159, Ardittos 133. These are the OSM values; they were **not** cross-checked
against another source (Wikipedia was rate-limited). Strefi and Ardittos look high compared with commonly quoted figures.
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
