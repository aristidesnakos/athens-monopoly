# openslice (prototype)

**Superseded.** This pipeline now lives, and is developed further, in
https://github.com/aristidesnakos/open-cities (`cityslice/`), with 12 built cities. Build new slices there.
This copy is the prototype that produced `public/data/slices/` and is not kept in step with it.

City-agnostic version of the Athens pipeline: any lon/lat bbox in, a `city.json`-compatible slice out.
Sources: Overture Maps GeoParquet (S3, anonymous) and Copernicus DEM GLO-30 (S3, anonymous).
Background, results and limits: `docs/OPEN_PIPELINE.md`.

```bash
pip install -r pipeline/openslice/requirements.txt
python3 pipeline/openslice/build.py --name thessaloniki \
    --bbox 22.915,40.605,22.985,40.650 --origin 40.6325,22.9409 \
    --out public/data/slices/thessaloniki          # about 1 min download first time, 4 s after
python3 pipeline/openslice/validate.py public/data/slices/thessaloniki/city.json
python3 pipeline/openslice/preview.py  public/data/slices/thessaloniki/city.json
```

`--bbox` is west,south,east,north. `--origin` is lat,lon of the local (0,0); default is the bbox centre.
Downloads are cached in `pipeline/openslice/cache/<name>/` (git-ignored). Behind a proxy set `HTTPS_PROXY`
and, for the DEM, `GDAL_HTTP_PROXY`.

Files: `overture.py` (bbox fetch with parquet predicate pushdown) / `dem.py` (windowed COG read) /
`build.py` (all layers) / `osmtags.py` (landmark enrichment) / `validate.py` (wraps `pipeline/validate.py`) /
`preview.py` / `bench_landmarks.py` (scores a run on the Athens extent against the 37 hand-picked landmarks).

Landmarks are ranked mainly by how many Wikipedia language editions cover them. `osmtags.py` fetches, and caches
in the cache folder, (1) English Wikipedia articles located in the bbox, (2) articles found by exact name for
named features the location search missed, and where the hosts are reachable (3) OSM tags from Overpass and
(4) Wikidata sitelink counts. Hosts: `en.wikipedia.org`, `overpass-api.de`, `www.wikidata.org`; override with
`WIKIPEDIA_API`, `OVERPASS_URL`, `WIKIDATA_API`. Any of them may be unreachable: the build still finishes and
`city.meta.json` -> `landmark_enrichment` says what was used (`names_not_checked` above 0 means the Wikipedia
name lookup was cut short by rate limiting; run the same command again to finish it). `--no-enrich` skips all of it.
`--lang` sets the Wikipedia language used for local names (default `el`).
Data © OpenStreetMap contributors (ODbL), Overture Maps Foundation, Copernicus DEM (see the doc for the notices).
