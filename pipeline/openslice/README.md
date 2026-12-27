# openslice (prototype)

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
`build.py` (all layers) / `validate.py` (wraps `pipeline/validate.py`) / `preview.py`.
Data © OpenStreetMap contributors (ODbL), Overture Maps Foundation, Copernicus DEM (see the doc for the notices).
