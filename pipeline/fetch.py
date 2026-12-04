"""Fetch OSM XML for the extent via the OSM API map call, tiled, cached under pipeline/cache/."""
import os, sys, time, hashlib
import requests

SW = (37.9520, 23.7020)   # lat, lon
NE = (37.9960, 23.7640)
CELL = 0.005
UA = "athens-map-pipeline/1.0 (open-source hobby project; generic client)"
CACHE = os.path.join(os.path.dirname(__file__), "cache")
MIN_CELL = 0.0006
_last = [0.0]


def _path(b):
    return os.path.join(CACHE, "bbox_%.5f_%.5f_%.5f_%.5f.osm" % b)


def fetch_cell(b, depth=0):
    """b = (minlon,minlat,maxlon,maxlat). Returns list of cache paths covering the cell."""
    p = _path(b)
    if os.path.exists(p):
        return [p]
    if os.path.exists(p + ".split"):
        return _split(b, depth)
    for attempt in range(30):
        dt = time.time() - _last[0]
        if dt < 1.2:
            time.sleep(1.2 - dt)
        try:
            r = requests.get("https://api.openstreetmap.org/api/0.6/map",
                             params={"bbox": "%.5f,%.5f,%.5f,%.5f" % b},
                             headers={"User-Agent": UA}, timeout=120)
        except requests.RequestException as e:
            print("  net error", e, file=sys.stderr); time.sleep(5 * (attempt + 1)); continue
        _last[0] = time.time()
        if r.status_code == 200:
            with open(p, "wb") as f:
                f.write(r.content)
            print("fetched", b, len(r.content) // 1024, "KB", flush=True)
            return [p]
        if r.status_code == 400:
            open(p + ".split", "w").close()
            return _split(b, depth)
        import re
        m = re.search(r"in (\d+) seconds", r.text)
        wait = int(m.group(1)) + 1 if (r.status_code == 429 and m) else 10 * (attempt + 1)
        print("  HTTP", r.status_code, "wait", wait, file=sys.stderr, flush=True)
        time.sleep(wait)
    raise RuntimeError("failed cell %s" % (b,))


def _split(b, depth):
    x0, y0, x1, y1 = b
    if (x1 - x0) < MIN_CELL:
        raise RuntimeError("cell too small %s" % (b,))
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    out = []
    for q in ((x0, y0, mx, my), (mx, y0, x1, my), (x0, my, mx, y1), (mx, my, x1, y1)):
        out += fetch_cell(q, depth + 1)
    return out


def cells():
    x = SW[1]
    while x < NE[1] - 1e-9:
        y = SW[0]
        while y < NE[0] - 1e-9:
            yield (round(x, 5), round(y, 5), round(min(x + CELL, NE[1]), 5), round(min(y + CELL, NE[0]), 5))
            y += CELL
        x += CELL


def fetch_all():
    os.makedirs(CACHE, exist_ok=True)
    paths = []
    for c in cells():
        paths += fetch_cell(c)
    return paths


def cached_files():
    return sorted(os.path.join(CACHE, f) for f in os.listdir(CACHE) if f.endswith(".osm"))


if __name__ == "__main__":
    ps = fetch_all()
    print("done", len(ps), "files")
