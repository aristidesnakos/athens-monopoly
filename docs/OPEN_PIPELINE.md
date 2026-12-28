# Open pipeline: can the Athens geodata work become a reusable open-source tool?

> **Update, 2026-12-28.** The pipeline described here has been extracted to its own public repository,
> **https://github.com/aristidesnakos/open-cities** (`cityslice/`), together with 12 built city centres.
> Development continues there: its landmark code is newer than `pipeline/openslice/` in this repository
> (it also uses article short descriptions and reviewer pins). Use that repository for new slices; the
> copy here is kept as the record of the prototype. The catalogue design and business case are in
> `docs/OPEN_CITIES_BUSINESS_CASE.md`.

Written 2026-12-27. Scope: audit of `pipeline/`, a test of bulk data sources from this build
environment, a design proposal for a generalised tool, and a working prototype
(`pipeline/openslice/`) that built a Thessaloniki slice.

**Short answer: yes.** About two thirds of the pipeline is already city-agnostic, the slow part
(tile-by-tile OSM API) can be replaced by a one-minute bulk query, and the hand-made parts
(terrain, landmarks, districts, height table) each have an automatic replacement that works,
with different levels of quality. The prototype produced a contract-valid `city.json` for
central Thessaloniki in about one minute of download plus 4 seconds of processing, with no
city-specific code.

What is measured below was run in this session. What is estimated or not verified is labelled.

---

## 1. Audit of `pipeline/`

| Module | Lines | Verdict | What ties it to Athens |
|---|---|---|---|
| `fetch.py` | 87 | generic logic, Athens constants | `SW`/`NE` bbox hard-coded. Works anywhere, but 117 requests and about 40 min for 30 km²; does not scale. |
| `osm.py` | 59 | generic | Nothing. OSM XML merge and dedupe by id. |
| `geo.py` | 180 | generic logic, Athens constants | `LAT0, LON0, SW, NE` and the derived `BB`/`BBOX` are module globals, imported everywhere. Needs a frame object passed in. |
| `features.py` buildings | ~130 | mostly generic | `building_kind`, compact delta encoding, landmark-overlap drop are generic. `estimate_height` uses the `LOW` / `BLOCK` district-name sets (Plaka, Kolonaki, ...); `AREA_LANDMARKS` lists Athens ids. |
| `features.py` roads, rail, areas, trees, stations | ~210 | generic | Only `KEEP_PED` (Ermou, Adrianou, ...), a regex of named pedestrian streets to keep. |
| `translit.py` | 55 | generic for Greek | Reusable for all of Greece. Other scripts need their own transliteration. |
| `validate.py` | 200 | generic except one list | `REQUIRED_LANDMARKS` (37 Athens ids). |
| `preview.py` | 80 | generic | Fixed input path only. |
| `landmarks.py` | 106 | **Athens-specific** | `SPEC`: 37 ids mapped to explicit OSM way/relation/node ids. `resolve()` (footprint, anchor, long-axis rotation) is generic. |
| `districts.py` | 203 | **half and half** | `TARGETS` (15 names, regexes, fallback coordinates), `RADIUS`, `FILLERS` (15 invisible seed coordinates), `FIXED_ORDER`. The Voronoi + snap-to-major-roads algorithm is generic and worth keeping. |
| `hills.py`, `terrain.py`, `HILLS`/`ELEV_CHECK` in `build.py` | ~200 | **Athens-specific** | 8 hills with OSM ids, estimated foot distances and bases; about 20 hand-estimated spot heights; Wikipedia cross-checks. Contours are buffered outlines, not surveyed. A DEM makes all of this unnecessary. |
| `build.py` assembly | ~110 | generic | Acropolis relation id used for the archaeology zone. |

By line count roughly 1,100 of 1,690 lines are reusable as they are or after replacing module
globals with parameters. The four Athens-specific things are exactly the ones named in the
brief: landmark ids, district seeds, the per-neighbourhood height table, and hand-made terrain.

## 2. Bulk data sources, tested from this environment

The network here is allowlisted. Result of one probe per host:

| Source | Reachable here | Result |
|---|---|---|
| **Overture Maps** GeoParquet, `s3://overturemaps-us-west-2` | **yes** | Used for the prototype. Release `2026-12-16.0`. |
| **Copernicus DEM GLO-30**, `copernicus-dem-30m.s3.amazonaws.com` | **yes** | Used for the prototype (windowed read of the cloud-optimised GeoTIFF). |
| Mapzen/AWS terrain tiles, `elevation-tiles-prod.s3.amazonaws.com` | yes | Not used. Alternative DEM source (mixed sources, web-mercator PNG tiles). |
| Geofabrik (`download.geofabrik.de`) | no (blocked by proxy) | Not tested. |
| OSM API, Overpass, Nominatim, planet.openstreetmap.org | no | The original `fetch.py` cannot run in this session either. |
| Wikidata (entity data and SPARQL) | no | Landmark ranking by sitelinks could not be tested. |
| osmdata.openstreetmap.de (coastline/water polygons) | no | Not needed: Overture `base/water` carries the sea polygon. |
| Greek cadastre (`ktimatologio.gr`, `gis.ktimanet.gr`), `geodata.gov.gr` | no | Not verified. See 2.3. |
| `extensions.duckdb.org` | no | DuckDB cannot install `httpfs`/`spatial` here. |

### 2.1 Overture Maps (measured)

DuckDB was the suggested tool but its extension download host is blocked, so the prototype uses
**pyarrow** directly: anonymous S3, a filter on the `bbox` struct columns, and parquet row-group
statistics do the pruning. No extension and no GDAL needed for the vector side.

Central Thessaloniki, bbox 22.915,40.605,22.985,40.650 (29.6 km², 20.2 km² of it land):

| Overture type | Rows | Time | Dataset scanned |
|---|---|---|---|
| buildings/building | 26,566 | 30 s | 512 files, 278 GB |
| transportation/segment | 9,432 | 9 s | 128 files, 73 GB |
| base/land, land_use, land_cover, water, infrastructure | 862 / 1,235 / 38 / 78 / 4,933 | 18 s | |
| places/place | 19,584 | 2 s | |
| divisions/division, division_area | 56 / 48 | 2 s | |

About one minute and 28 MB of cache for a city centre, against 40 minutes and 190 MB for the
tile-by-tile OSM API. The same run for the Athens extent took 75 s.

All of Greece, counted in this session by reading only the bbox columns and testing against
Overture's own country polygon (about 60 s):

- **6,231,642 buildings** (14.4 M rows in the bounding rectangle, which also covers western Turkey)
- **1,860,607 transportation segments**
- only **7,156 buildings have `height`** and **68,108 have `num_floors`**: 1.2 % of the country

What Overture gives and does not give, as observed:

- Building footprints in Thessaloniki: 98 % from OpenStreetMap, 2 % Microsoft ML Buildings (fills gaps).
- **Heights are sparse.** Thessaloniki: 125 `height`, 2,498 `num_floors` of 26,566 (9.7 %). Athens extent: 1,449 and 1,671 of 54,428, identical to what the OSM pipeline found (1,449 and 1,678). Overture adds no height data for Greece beyond OSM. Estimation stays necessary.
- **Buildings lose their OSM tags.** A building row has `names`, `class`, `subtype`, `height`, `num_floors`, roof fields, and nothing else: no `tourism`, `historic`, `wikidata`. The White Tower, the Rotunda and the Parthenon are just named polygons. 76 % of Thessaloniki buildings have no class at all.
- `base/*` types keep OSM tags (`source_tags`) and `wikidata`, so parks, squares, archaeological sites, towers, memorials keep their notability signals.
- `places/place` (Meta/Microsoft/Foursquare derived) has categories and a confidence score and correctly labels "Λευκός Πύργος" as `monument` (0.95). It is noisy (apartments named after the monument next door).
- Sea: `base/water` has the ocean polygon; clipping it to the bbox gives a clean coastline with piers.
- Road segments carry tunnel/bridge flags with linear referencing, and names in Greek with an `en` variant on some.
- Rail has no `service=siding/yard` distinction that I could find, so the port rail yard comes through as main line.
- Station nodes exist (`subway_station`, `railway_station`) but route relations (which line stops where) are not in Overture.

### 2.2 Copernicus DEM GLO-30 (measured)

Windowed read of the 1-degree COG tile for the Thessaloniki extent: 274 x 184 cells, a few
seconds, elevations 0 to 378 m. Checked against known Athens summits by running the generic
builder on the Athens extent:

| Hill | Hand value in `city.json` | GLO-30 (max of 3x3 cells, 30 m grid) |
|---|---|---|
| Acropolis | 156 | 155 |
| Lycabettus | 277 | 262 |
| Philopappos | 147 | 137 |
| Strefi | 150 | 146 |
| Ardittos | 133 | 129 |
| Areopagus | 102 | 106 |
| Pnyx | 94 | 104 |
| Hill of the Nymphs | 85 | 101 |

Good enough to replace every hand-estimated number. Limits: 30 m posting flattens sharp summits
(Lycabettus is 15 m low), and GLO-30 is a **surface** model, so dense blocks and tree canopy
read a few metres high (the low western hills read 10 to 16 m high). Street-level `z` for the 11
Athens landmarks that matched differs from the hand estimates by 1 to 16 m; the hand estimates
were already documented as +/- 10 m.

### 2.3 Not tested, with what I know (verify before relying on it)

- **Geofabrik Greece extract**: a single `.osm.pbf` for the country, a few hundred MB, updated daily, ODbL. Its advantage over Overture is the full OSM tag set (`wikidata`, `tourism`, `historic`, `building:levels`, roof tags, route relations for station lines). It needs `osmium`/`pyosmium` and local processing instead of a cloud query. Recommended as the tag source next to Overture, not instead of it.
- **EU-DEM v1.1** (25 m): Copernicus has been steering users to GLO-30; I could not check its current availability. No reason to prefer it.
- **Greek cadastre (Ktimatologio)** elevation: a 5 m DEM from the LSO orthophoto project exists. Whether it is openly downloadable in bulk and under which licence is **not verified** (hosts unreachable from here). If it is open it would be the better source for city terrain.
- **Wikidata sitelink counts** would be the best single ranking signal for landmarks (see 4.4).

## 3. Proposed design

### 3.1 Interface

```
cityslice build --bbox 22.915,40.605,22.985,40.650 --name thessaloniki
cityslice build --place "Δήμος Πατρέων"            # polygon from Overture divisions
cityslice build --country GR --tiles               # whole country, tiled
```

`--place` resolves to an Overture `division_area` polygon (Greek municipalities are present as
`county`; both were returned for Thessaloniki), so no geocoder is needed.

### 3.2 Output format (v1 proposal)

Keep the current `city.json` (contract v2) as the **single-file profile**: one bbox, one local
frame, everything in one file. The prototype emits it. It is right for one city centre up to
about 10 x 10 km and it is what both games already load.

Add a **tiled profile** for anything larger:

```
<dataset>/
  manifest.json        schema version, CRS, tile size, bbox, source versions, licences,
                       attribution string, per-tile byte size and sha256
  places.json          landmarks, districts, stations, named hills (things that have identity
                       and can span tiles), each with the tiles it touches
  overview.json        coast, class 0-2 roads, rail, coarse terrain; for maps and far LOD
  tiles/<E>_<N>.json   1 km x 1 km: buildings, roads, rail, green, water, trees, terrain grid
```

- **CRS.** A per-city local equirectangular frame (what `city.json` uses) drifts by more than 10 m beyond about 10 km from the origin. For country coverage use one national metric grid: EPSG:2100 (GGRS87 / Greek Grid) for Greece, the UTM zone elsewhere. Tiles are indexed by the kilometre of their south-west corner; coordinates inside a tile are integer metres from that corner (smaller numbers, better compression). The manifest states the CRS so consumers never hard-code it.
- **Tile rules.** A building belongs to the tile holding its centroid and is never clipped. Roads and rail are cut at tile edges with a shared vertex. Area polygons are clipped. This gives seamless loading without duplicate buildings.
- **Terrain.** A `terrain` grid per tile (34 x 34 samples at 30 m with one-sample overlap). The prototype already emits this key for the whole slice. `hills` stays as an optional, derived convenience layer.
- **Sea.** `land` becomes the real land polygon (extent minus sea) and `sea` is listed separately; both are in the prototype.
- **Provenance.** Every building carries `h` and the tile states per-source counts; optionally a parallel array `hs` (0 measured, 1 from floors, 2 estimated) so a consumer can tell real heights from guesses. The Athens README is careful about this distinction and the format should keep it.
- **Versioning.** `schema: "cityslice/1"` in every file; semver; additive keys are minor versions; a JSON Schema file and the validator live in the repo.
- **Encoding.** JSON first (debuggable, loads anywhere). A binary profile (FlatGeobuf or a simple typed-array layout) only if size becomes a problem; it has not so far.

### 3.3 Size estimates

Measured:

| Slice | Extent | Buildings | `city.json` | gzip -9 | Bytes per building (raw / gzip) |
|---|---|---|---|---|---|
| Athens (hand pipeline) | 29.7 km² | 53,600 | 2.64 MB | 0.82 MB | 49 / 15 |
| Thessaloniki (prototype, with terrain grid) | 29.6 km² | 26,374 | 1.37 MB | 0.47 MB | 54 / 18 |

Extrapolated (estimate, not measured):

- **A whole city**: Thessaloniki urban area or Athens basin, a few hundred thousand buildings: 10 to 40 MB raw, 3 to 12 MB compressed.
- **All of Greece**: 6.23 M buildings x about 50 bytes = about 310 MB of vector JSON, about 100 MB gzipped. Terrain for 132,000 km² at 30 m is about 147 M samples: about 300 MB as 16-bit, perhaps 60 to 100 MB compressed. **Total roughly 0.6 GB raw, 0.2 GB compressed**, in up to about 135,000 land tiles, most of them nearly empty.
- **Build time for Greece** (estimate): a few GB of download, and at the measured 4 s per 26,000 buildings about 15 to 20 minutes of single-core processing. Under an hour on a laptop.

### 3.4 Hosting

- **Code**: GitHub. **Sample slices** (five or six Greek cities, a few MB each): committed or attached to releases, so the README can show a demo that loads immediately.
- **Country dataset**: too many small files for a git repo. Either one archive per release (GitHub release assets allow 2 GB per file; Zenodo gives a DOI and suits a dataset others cite), or an object store with HTTP range support (Cloudflare R2 has no egress fee) serving tiles directly, or all tiles packed into one PMTiles-style archive read by range requests. Start with release assets; move to R2 only if someone actually streams tiles.
- Monthly rebuilds can follow Overture's monthly release; the manifest records the release id.

### 3.5 Repository structure

```
cityslice/
  README.md  LICENSE (code)  LICENSE-DATA.md  ATTRIBUTION.md
  cityslice/
    sources/overture.py  sources/dem.py  sources/osm_pbf.py (optional tag enrichment)
    frame.py             projection / tiling
    layers/buildings.py roads.py rail.py areas.py terrain.py districts.py landmarks.py
    heights.py           estimation models, pluggable per country
    names/translit_el.py one module per script
    encode.py  tiles.py  validate.py  preview.py  cli.py
  schema/cityslice-1.schema.json   docs/FORMAT.md
  profiles/gr.toml       country defaults: CRS, floor height, height priors, transliteration
  examples/three-viewer/ minimal Three.js loader (the gta-athens renderer, stripped down)
  tests/                 golden-file tests on two tiny bboxes
```

Per-city **overrides** stay possible and are the right home for the Athens-specific work: an
optional `overrides/athens.toml` with pinned landmark ids, district names and renames. The hand
curation done for Athens is then an override file on top of the generic build, not a fork.

### 3.6 Naming

Working name in this repo: `openslice`. Candidates: **cityslice** (says what it is),
**topos** (Greek for place; short but generic), **polis-tiles**. I could not check package-index
or trademark collisions from here; check PyPI, npm and GitHub before choosing.

### 3.7 Licensing

Not legal advice; these are the terms as I understand them, and the Overture page should be
re-read before publishing because I could not reach it from here.

- **OpenStreetMap data is ODbL 1.0.** Two obligations matter:
  - *Attribution*: "© OpenStreetMap contributors" visible wherever the data is used, including in the games.
  - *Share-alike on derivative databases*: `city.json` and the tiles are derivative databases. If they are distributed publicly (and a web game that serves the file does distribute it) they must be offered under ODbL. Publishing the dataset openly under ODbL satisfies this by construction. A game built on it is a *produced work*: it needs attribution, not ODbL for its code or art.
- **Overture Maps** licences are per theme: buildings, transportation, base and divisions contain OSM data and are ODbL; places is CDLA-Permissive-2.0 (with some newer sources under Apache-2.0). Attribution to "Overture Maps Foundation" plus the upstream sources. The 2 % Microsoft ML Buildings footprints are ODbL as well. Because the output is ODbL anyway, mixing these is unproblematic; the places data is permissive and may be combined into an ODbL database.
- **Copernicus DEM GLO-30**: free to use and to redistribute derived products, with the notice "© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved". The prototype writes this into `attribution`.
- **Recommendation**: code under MIT or Apache-2.0; data under ODbL 1.0 with an `ATTRIBUTION.md` listing OSM, Overture, Microsoft, Copernicus; the attribution string embedded in every file (already the case).
- Estimated heights are the project's own contribution; mark them as estimates in the format so nobody mistakes them for survey data.

## 4. Prototype: Thessaloniki

Code in `pipeline/openslice/` (about 600 lines), output in `public/data/slices/thessaloniki/`
(`city.json`, `city.meta.json`, `preview.png`). The Athens files and pipeline are untouched.

```bash
python3 pipeline/openslice/build.py --name thessaloniki \
  --bbox 22.915,40.605,22.985,40.650 --origin 40.6325,22.9409 --out public/data/slices/thessaloniki
```

Result: **26,374 buildings, 6,096 road polylines, 305 rail polylines, 11 stations, 561 trees,
24 districts, 60 landmarks, sea polygon, 199 x 168 terrain grid; 1.37 MB; passes the existing
contract validator** (run through `pipeline/openslice/validate.py`, which only removes the
Athens landmark list). Origin is Aristotelous Square.

The same command with the Athens bbox was used as a benchmark against the hand-made file.

### 4.1 What worked

- **Fetch**: one minute instead of forty, no rate limits, no tile splitting.
- **Buildings**: Athens benchmark 54,428 footprints against 53,600 by hand (the difference is landmark-overlap drops and ML-building gap fill). Same compact encoding.
- **Roads**: 10,447 against 10,289 for Athens. Tunnels are removed using Overture's linear-referenced flags.
- **Trees**: 1,396 against 1,396.
- **Coastline and sea**: correct for Thessaloniki including the port piers, with no extra data source. Athens centre has no sea; untested on islands.
- **Real elevation**: every landmark `z` and the `terrain` grid come from the DEM. No hand numbers.
- **Height estimation without a neighbourhood table**: untagged residential/commercial buildings take the median floor count of the 8 nearest tagged buildings within 400 m, plus a deterministic +/- 1 floor from a hash of the Overture id. Thessaloniki: 123 measured, 2,443 from floors, 19,739 from neighbours, 3,616 fallback (no tagged neighbour), 453 by kind or zone. The validator's flatness check passes (36 distinct heights, most common 13 %).
- **Districts without a seed list**: 7 real polygons from Overture divisions (Ano Poli, Kamara, Dioikitirio, ...) plus 17 radius-capped Voronoi cells from neighbourhood points (Ladadika, Fragomachalas, Ano Toumba, ...). No overlaps above the validator's tolerance.

### 4.2 What worked partly

- **Landmarks.** The automatic top 60 for Thessaloniki (of 167 candidates) contains much of what a visitor would expect: Aristotelous Square, White Tower, Arch of Galerius, OTE Tower, the Archaeological, Byzantine Culture and Jewish museums, Agios Dimitrios, Alaca Imaret, Yeni Cami, Bezesteni, Pasha Hamam, Modiano market, both stadiums. It also contains three hospitals, a school, university departments, a senior centre and an entry called just "Plateia". **Hagia Sophia appears only as its park, the Roman Agora only as its museum, and the Rotunda not under that name** (a "St George" church entry may be it; not confirmed), because Overture stripped the buildings' tags and no place record matched their names.
  Measured against the 37 hand-picked Athens landmarks: **12 are in the automatic top 60, 22 in the top 100, 31 among all 271 candidates.** The Parthenon ranks 67th, behind museums and squares. The six not found at all: Pnyx, Prison of Socrates, Academy, University, National Library, the funicular station. So detection is good and **ranking is weak**. The fix is data, not tuning: full OSM tags from a PBF extract and Wikidata sitelink counts. **Since fixed with Wikipedia edition counts, see 4.6: 28 in the top 60, Parthenon first.**
- **Hills.** The prominence-based detector (walk down from each DEM summit while the contour stays closed and no other summit joins) finds **3 of the 8** hand-defined Athens hills: Lycabettus, the Acropolis (unnamed: OSM has no peak node for it) and Philopappos. Strefi, Ardittos, Areopagus, Pnyx and the Nymphs are too low or too merged for a 30 m surface model. **For Thessaloniki it finds none**, correctly: the city climbs one continuous slope to Chortiatis, with no closed hill inside the extent. `hills` is therefore empty there and the relief lives in `terrain`. Named hills should be treated as an optional layer and the terrain grid as the real thing.
- **Building kinds.** 25,242 of 26,374 are `res` because Overture has no class for 76 % of footprints. The Athens pipeline had the same default but more tags to work with (shops, offices, amenities on the building).
- **Stations.** Positions and names are right (10 metro, 1 railway) but `lines` is only `M` or `R`: Overture has no route relations.
- **Rail.** The port yard and sidings are included as `train` lines; the Thessaloniki metro is correctly absent (all underground).
- **English names.** Taken from Overture's `en` variant when present, otherwise transliterated ("Plateia Dimokratias"), so the result is mixed.

### 4.3 What did not work or was not done

- **DuckDB**, as suggested in the brief, cannot run here (extension host blocked). pyarrow does the same job with fewer dependencies, so this turned into the better default.
- **Tiling**: not implemented. The prototype is the single-file profile only.
- **Districts are not snapped to roads** and are not a full partition (the Athens ones are both). One odd polygon came through from the source data ("Mitropolitiki Periochi Thessalonikis" tagged as a small neighbourhood).
- **Building parts** (`building_part`, 399 rows; towers, domes) are fetched and ignored.
- **Only three extents were run**: Thessaloniki, Athens and Rodos (4.5). Patras, a mountain village and a non-Greek city are untested. Places with poor OSM coverage will depend much more on ML footprints, which have no names, classes or heights.
- **Heights are still mostly guesses** (90 % in Thessaloniki, 99 % country-wide). Nothing available here fixes that. Candidates to test: Overture's ML height fields where present, the GLO-30 surface model minus a ground estimate (too coarse for single buildings, usable per block), or Greek cadastre data if open.
- The DEM is a surface model with roof noise in dense areas; only a 3x3 median is applied.

### 4.4 The honest summary on Overture versus raw OSM

Overture is the right **bulk geometry** source: fast, global, one schema, cloud-queryable, no
rate limits. It is the wrong source for **semantics** on buildings, because it drops the tags
that make a landmark a landmark. The generalised tool should use Overture for geometry and
either a Geofabrik PBF or Overture's `sources[].record_id` (which holds the OSM way id and
version; the Parthenon row says `w910010406@...`) to join the tags back.

### 4.5 Second slice: Rodos (island test)

```bash
python3 pipeline/openslice/build.py --name rodos \
  --bbox 28.195,36.415,28.245,36.462 --origin 36.4456,28.2242 --out public/data/slices/rodos
```

Output in `public/data/slices/rodos/`. Extent 23.4 km², of which 11.8 km² is land; origin at the
Palace of the Grand Master. **8,316 buildings, 2,194 road polylines, 976 trees, 55 landmarks,
1 hill, 2 districts; 0.53 MB (178 KB gzipped); passes the validator.** 71 s including download.
No code changes were needed, which is the point of the test.

- **Coast**: the island tip, Mandraki harbour, the commercial port moles and the marina come out correctly with sea on three sides. This was the untested case in 4.3.
- **Landmarks** are better here than in the two big cities: Acropolis of Rhodes first, Palace of the Grand Master second, then Diagoras Stadium, the Archaeological Museum, the medieval moat, Mandraki, the Aquarium, d'Amboise Gate, St Athanasios Gate, the bastions, Murat Reis mosque, the Jewish Museum, Fort St Nicholas, the clock tower. Noise at the bottom of the list: two rental apartments, a resort, a school and the traffic police.
- **Hill**: Monte Smith is detected from the DEM (104 m, base 80 m) but comes out unnamed ("Hill 1") because OSM has no peak node there, and its rings are visibly stair-stepped at 30 m cells.
- **Heights**: 4 measured, 315 from floors, 5,228 from neighbours, 2,355 fallback. 96 % estimated, worse than Thessaloniki. The Old Town gets ordinary neighbour-based heights; nothing knows it is a low medieval quarter.
- **Districts**: only 2 (Neochori, Agios Nikolaos), both Voronoi cells. The source has no neighbourhood polygons for Rhodes and the Old Town is not a district. Small towns will need another approach, for example walls, land use or major roads as boundaries.
- No rail and no stations, correctly.

### 4.6 Landmark ranking fix (added later the same day)

The weak ranking described in 4.2 is addressed in `pipeline/openslice/osmtags.py` and
`build_landmarks`. Measured with `pipeline/openslice/bench_landmarks.py` on the Athens extent
against the 37 hand-picked landmarks:

| | In top 60 | In top 100 | Found at all | Parthenon |
|---|---|---|---|---|
| Before | 12 | 22 | 31 of 271 candidates | 67th |
| After | **28** | **33** | 35 of 364 candidates | **1st** |

The target set in section 5 was 30 in the top 60; this reaches 28. The benchmark's matching rule
is now written down in the script (name match within 150 m or position within 40 m), so the
"before" row, measured by hand earlier, is not exactly like for like.

What changed:

- **Wikipedia is the main signal.** One call to the English Wikipedia API returns every article
  located in the bbox with its Wikidata id and number of language editions (306 for Athens, 129
  for Thessaloniki, 28 for Rodos). The edition count is weighted `3 * ln(1 + n)`, more than all
  tag signals together, so how well known a place is decides the order. This replaced the plan
  to count Wikidata sitelinks, because `en.wikipedia.org` is reachable from this environment and
  Wikidata is not; it is the same number.
- An article is attached to an Overture feature by Wikidata id, else by name within 80 m (a
  stricter word test than before), else to the named building it stands in. An article that
  matches nothing becomes a landmark of its own and takes the footprint of the building under it.
- **Articles without coordinates.** Some famous ones have none on English Wikipedia (Erechtheion,
  Temple of Hephaestus, Arch of Galerius and Rotunda). Named features still without an article
  are looked up by exact title, and the strongest 25 of the rest by full-text search
  ("Palace of the Grand Master" finds "Palace of the Grand Master of the Knights of Rhodes"). A hit
  counts only if its title is made of the same words and its introduction mentions the city.
- **Names in several languages.** Overture keeps OSM's translated names; a building named in 3 or
  more languages gets up to 5 points. This works offline and is what first lifted the Parthenon.
- Hospitals, schools, hotels and shops are marked down. Articles about areas, events, stations,
  streets and organisations are skipped by type and title.
- Of several Overture place categories only the strongest counts, a whole site no longer merges
  into a small building that shares a word with it, and a large site or park no longer hides
  the monuments inside it when near-duplicates are removed.
- The OSM tag join by `sources[].record_id` (Overpass) and Wikidata sitelinks are implemented as
  further optional sources. **They have not run**: both hosts are blocked here. Their failure path
  (build continues without them) is exercised on every run.

Results after the change:

- **Athens top 20**: Parthenon, National Archaeological Museum, Acropolis Museum, Panathenaic
  Stadium, Odeon of Herodes Atticus, Kerameikos, Ancient Agora, Temple of Hephaestus, Benaki
  Museum, Tower of the Winds, Syntagma Square, Kerameikos Museum, Old Acropolis Museum,
  Parliament, National Historical Museum, Platonic Academy, Museum of Cycladic Art, Arch of
  Hadrian, Erechtheion, National Gallery.
- **Thessaloniki top 10**: Archaeological Museum, Museum of Byzantine Culture, White Tower,
  Aristotelous Square, Arch of Galerius and Rotunda, Hagios Demetrios, Jewish Museum, MOMus,
  Church of the Holy Apostles, Aristotle University. The hospitals, school and "Plateia" are out
  of the top 60 (best-placed hospital: 117th).
- **Rodos top 5**: Palace of the Grand Master, Acropolis of Rhodes, Colossus of Rhodes,
  Archaeological Museum, Hafiz Ahmed Agha Library. Both slices were rebuilt and pass the validator.

Still wrong or weak:

- Two Athens hand landmarks are not found (Prison of Socrates, the University building) and
  seven sit outside the top 60: Pnyx 63rd, Lycabettus 66th, Hadrian's Library 79th, the
  funicular 83rd, Monastiraki Square 91st, Technopolis 128th, National Library 146th.
- Mid-list noise remains: Athens has minor museums and foreign institutes in the 40s to 60s;
  Thessaloniki has a suburb ("Menemeni", 44th) and Hagia Sophia appears as its square (18th);
  Rodos lists the Colossus, which no longer exists, and has only 28 articles, so below about 25th
  the order falls back to tag signals and transliterated names.
- **English Wikipedia only.** Places with an article only in the local language get nothing.
  Wikidata sitelinks would fix that where the host is reachable.
- **Rate limiting.** From this network the Wikipedia API answered 429 for most calls. The code
  backs off and caches, and `city.meta.json` records `names_not_checked` when a lookup was cut
  short. The committed Thessaloniki slice has 41 names not checked; running the same command again
  from a normal network finishes it and may move a few entries up. Athens and Rodos are complete.
- Article titles, ids and counts are facts taken from Wikipedia and Wikidata; no article text is
  stored. Not checked with anyone whether that needs a credit line; adding "landmark notability
  from Wikipedia" to the attribution would cost nothing.

## 5. Conclusions

**Reusable today**

- The output contract and compact encoding (already consumed by two games).
- The layer logic for buildings, roads, rail, green areas, trees, the validator and the preview.
- `pipeline/openslice/`: any bbox in Greece to a valid `city.json` in about a minute, with real terrain and sea, no hand input.

**What covering Greece takes**

1. Tiled output in a national grid (3.2). The largest piece of new work; nothing in it is hard.
2. Tag enrichment from an OSM extract, for landmark ranking, building kinds and station lines.
3. A batch run (under an hour by estimate) and a place to put about 0.2 GB compressed.
4. Country-wide QA: spot previews for 20 or so towns, islands and mountain areas, because OSM coverage outside the big cities is uneven and this session only looked at two city centres.

Covering other countries is mostly the same code: the sources are global. What changes per
country is the metric CRS, transliteration, floor-height and typical-floor-count priors, and
how good OSM is there.

**Who would use it**

- Indie and hobby game developers who want a real city as a level (Three.js, Godot, Unity): the direct audience, and the two existing games are the proof.
- Game jams and teaching (a real place in 1 to 3 MB with no GIS stack at runtime).
- Civic-tech and tourism visualisations for Greek municipalities that have no 3D city model.
- Researchers needing light 3D urban context.

Adjacent tools exist (OSM2World, blosm for Blender, osm2city for FlightGear, streets.gl, Cesium
OSM Buildings). They produce meshes or need a heavy runtime. The gap this fills is a small,
documented, integer-metre **data** format with semantic kinds, deterministic height estimates,
landmarks and terrain, that a web game can fetch and extrude itself. It is a real niche and a
small one; the realistic goal is a useful open tool with a good demo, not a large community.

**Recommended next three steps**

1. *(Largely done, see 4.6: 28 of 37 in the top 60 using Wikipedia edition counts. What is left of this step is running the Overpass tag join and Wikidata counts from a network that reaches them.)* **Join OSM tags back onto Overture buildings** (via `record_id`, from a Geofabrik Greece extract or Overpass, run somewhere those hosts are reachable) and add Wikidata sitelink counts to the landmark score. Re-measure against the 37 Athens landmarks; target 30 or more in the top 60. This is the one quality gap a user would notice immediately.
2. **Implement the tiled profile and manifest** (3.2), run it for the Thessaloniki urban area and for Attica, and load both in the gta-athens renderer. That turns "a second city file" into "an open world".
3. *(Done on 2026-12-28: [open-cities](https://github.com/aristidesnakos/open-cities), with 12 cities rather than three.)* **Extract to a standalone repository** with the structure in 3.5, the Athens curation as an override file, ODbL data licence and attribution file, three sample cities (Athens, Thessaloniki, Patras) and a 100-line Three.js viewer. Publish only after step 1, so the first impression includes good landmarks.
