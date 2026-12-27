"""Real elevation from Copernicus DEM GLO-30 (public COGs on AWS Open Data, no account needed).

Only the window covering the bbox is read (HTTP range requests), then cached as .npy.
GLO-30 is a *surface* model (roofs and tree tops leak into it in dense blocks) at about 30 m
posting; a light median/gaussian filter is applied before use.
"""
import json, math, os
import numpy as np

URL = "https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif"


def _tile(lat, lon):
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    return "Copernicus_DSM_COG_10_%s%02d_00_%s%03d_00_DEM" % (ns, abs(lat), ew, abs(lon))


def fetch(bbox, cache_dir, pad=0.003, log=print):
    """bbox = (w, s, e, n). Returns (z[rows, cols] float32 north-up, west, north, dlon, dlat)."""
    os.makedirs(cache_dir, exist_ok=True)
    npy, js = os.path.join(cache_dir, "dem.npy"), os.path.join(cache_dir, "dem.json")
    if os.path.exists(npy) and os.path.exists(js):
        m = json.load(open(js))
        return np.load(npy), m["west"], m["north"], m["dlon"], m["dlat"]
    import rasterio
    from rasterio.windows import from_bounds
    from rasterio.merge import merge
    w, s, e, n = bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad
    srcs = []
    for la in range(math.floor(s), math.floor(n) + 1):
        for lo in range(math.floor(w), math.floor(e) + 1):
            url = "/vsicurl/" + URL.format(n=_tile(la, lo))
            try:
                srcs.append(rasterio.open(url))
            except Exception as ex:        # all-sea tiles do not exist
                log("  dem tile missing (sea?):", _tile(la, lo), str(ex)[:60])
    if not srcs:
        raise RuntimeError("no DEM tile for bbox")
    arr, tr = merge(srcs, bounds=(w, s, e, n))
    z = arr[0].astype("float32")
    meta = {"west": tr.c, "north": tr.f, "dlon": tr.a, "dlat": -tr.e, "source": "Copernicus DEM GLO-30 (DSM), AWS Open Data"}
    np.save(npy, z)
    json.dump(meta, open(js, "w"))
    log("  dem %dx%d cells, z %.0f..%.0f m" % (z.shape[1], z.shape[0], z.min(), z.max()))
    return z, meta["west"], meta["north"], meta["dlon"], meta["dlat"]
