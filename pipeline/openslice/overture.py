"""Bulk fetch from Overture Maps GeoParquet on S3 (anonymous) for a lon/lat bbox, cached as local parquet.

No duckdb needed: pyarrow pushes the bbox filter down to parquet row-group statistics, so only
the row groups that touch the bbox are downloaded.
"""
import os, time
import pyarrow.dataset as ds
import pyarrow.compute as pc
import pyarrow.fs as pafs
import pyarrow.parquet as pq

BUCKET = "overturemaps-us-west-2"
RELEASE = "2026-12-16.0"
# (theme, type, columns). Columns are intersected with the schema, so a renamed column never breaks a fetch.
LAYERS = [
    ("buildings", "building", ["id", "names", "sources", "height", "num_floors", "subtype", "class", "is_underground", "geometry"]),
    ("buildings", "building_part", ["id", "names", "height", "num_floors", "min_height", "building_id", "geometry"]),
    ("transportation", "segment", ["id", "names", "subtype", "class", "subclass", "road_flags", "rail_flags", "road_surface", "geometry"]),
    ("base", "land", ["id", "names", "subtype", "class", "elevation", "wikidata", "source_tags", "sources", "geometry"]),
    ("base", "land_use", ["id", "names", "subtype", "class", "wikidata", "source_tags", "sources", "geometry"]),
    ("base", "land_cover", ["id", "subtype", "cartography", "geometry"]),
    ("base", "water", ["id", "names", "subtype", "class", "wikidata", "source_tags", "sources", "geometry"]),
    ("base", "infrastructure", ["id", "names", "subtype", "class", "wikidata", "source_tags", "sources", "geometry"]),
    ("places", "place", ["id", "names", "categories", "basic_category", "confidence", "geometry"]),
    ("divisions", "division", ["id", "names", "subtype", "class", "country", "wikidata", "population", "geometry"]),
    ("divisions", "division_area", ["id", "names", "subtype", "class", "country", "division_id", "geometry"]),
]


def _fs():
    kw = dict(anonymous=True, region="us-west-2")
    px = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    if px:
        kw["proxy_options"] = px
    return pafs.S3FileSystem(**kw)


def fetch(bbox, cache_dir, release=RELEASE, layers=LAYERS, log=print):
    """bbox = (west, south, east, north) in degrees. Returns {type: local parquet path}."""
    os.makedirs(cache_dir, exist_ok=True)
    w, s, e, n = bbox
    fs = None
    out = {}
    for theme, typ, cols in layers:
        path = os.path.join(cache_dir, "%s.parquet" % typ)
        out[typ] = path
        if os.path.exists(path):
            continue
        fs = fs or _fs()
        t0 = time.time()
        files = fs.get_file_info(pafs.FileSelector("%s/release/%s/theme=%s/type=%s/" % (BUCKET, release, theme, typ)))
        d = ds.dataset([f.path for f in files if f.path.endswith(".parquet")], filesystem=fs, format="parquet")
        keep = [c for c in cols if c in d.schema.names]
        flt = (pc.field("bbox", "xmin") < e) & (pc.field("bbox", "xmax") > w) & \
              (pc.field("bbox", "ymin") < n) & (pc.field("bbox", "ymax") > s)
        tb = d.to_table(filter=flt, columns=keep)
        pq.write_table(tb, path, compression="zstd")
        log("  %-16s %7d rows  %5.1f MB  %4.0f s  (source: %d files, %.1f GB)" % (
            typ, tb.num_rows, os.path.getsize(path) / 1e6, time.time() - t0, len(files), sum(f.size for f in files) / 1e9))
    return out
