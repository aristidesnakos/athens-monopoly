"""City-agnostic slice builder: Overture Maps + Copernicus DEM -> city.json-compatible file.

    python3 pipeline/openslice/build.py --name thessaloniki --bbox 22.915,40.605,22.985,40.650 \
        --origin 40.6325,22.9409 --out public/data/slices/thessaloniki

Nothing in here is specific to one city: no OSM ids, no hand-placed coordinates, no
per-neighbourhood tables. See docs/OPEN_PIPELINE.md for what this does and does not solve.
Output follows docs/DATA_CONTRACT.md plus the optional keys `schema`, `sea`, `terrain`, `sources`.
"""
import argparse, datetime, hashlib, json, math, os, re, sys
from collections import Counter, defaultdict

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.geometry import Point, Polygon, box, LineString
from shapely.ops import linemerge, substring, unary_union
from shapely.strtree import STRtree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import overture, osmtags, dem as demmod
from translit import translit, is_greek

SCHEMA = "openslice/0.1 (city.json v2 compatible)"
BK = ["res", "com", "civic", "church", "ancient", "museum", "other"]


def log(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------ frame
class Frame:
    """Local metric frame: x east, y SOUTH, integer metres, origin at (lat0, lon0)."""

    def __init__(self, bbox, origin=None):
        self.w, self.s, self.e, self.n = bbox
        self.lat0, self.lon0 = origin or ((self.s + self.n) / 2, (self.w + self.e) / 2)
        p = math.radians(self.lat0)
        self.mlat = 111132.92 - 559.82 * math.cos(2 * p) + 1.175 * math.cos(4 * p) - 0.0023 * math.cos(6 * p)
        self.mlon = 111412.84 * math.cos(p) - 93.5 * math.cos(3 * p) + 0.118 * math.cos(5 * p)
        x0, y1 = self.xy(self.w, self.s)
        x1, y0 = self.xy(self.e, self.n)
        self.bb = (round(x0), round(y0), round(x1), round(y1))
        self.box = box(*self.bb)

    def xy(self, lon, lat):
        return (lon - self.lon0) * self.mlon, (self.lat0 - lat) * self.mlat

    def _tr(self, c):
        out = np.empty_like(c[:, :2])
        out[:, 0] = (c[:, 0] - self.lon0) * self.mlon
        out[:, 1] = (self.lat0 - c[:, 1]) * self.mlat
        return out

    def project(self, geoms):
        return shapely.transform(geoms, self._tr)


def load(path, fr):
    """parquet -> (list of row dicts without geometry, projected shapely array)."""
    tb = pq.read_table(path)
    g = shapely.from_wkb(tb["geometry"].to_numpy(zero_copy_only=False))
    rows = tb.drop(["geometry"]).to_pylist()
    return rows, fr.project(g)


# ------------------------------------------------------------------ small helpers
def q(v):
    return int(round(v))


def ring_q(coords):
    out = []
    for x, y in coords:
        p = [q(x), q(y)]
        if not out or out[-1] != p:
            out.append(p)
    if len(out) > 1 and out[0] == out[-1]:
        out.pop()
    return out


def ring_area(r):
    s = 0
    for i in range(len(r)):
        x1, y1 = r[i]
        x2, y2 = r[(i + 1) % len(r)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def polys_of(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    if hasattr(g, "geoms"):
        return [p for x in g.geoms for p in polys_of(x)]
    return []


def lines_of(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == "LineString":
        return [g]
    if hasattr(g, "geoms"):
        return [p for x in g.geoms for p in lines_of(x)]
    return []


def poly_out(p, tol, min_area=4, hole_min=40):
    if tol:
        p = p.simplify(tol, preserve_topology=True)
    if p.is_empty or p.geom_type != "Polygon":
        return None
    outer = ring_q(p.exterior.coords)
    if len(outer) < 3 or ring_area(outer) < min_area:
        return None
    res = [outer]
    for h in p.interiors:
        r = ring_q(h.coords)
        if len(r) >= 3 and ring_area(r) >= hole_min:
            res.append(r)
    return res


def clip_polys(g, fr, tol, min_area=4, hole_min=40):
    if g is None or g.is_empty:
        return []
    if not g.is_valid:
        g = shapely.make_valid(g)
    out = []
    for p in polys_of(g.intersection(fr.box)):
        r = poly_out(p, tol, min_area, hole_min)
        if r:
            out.append(r)
    return out


def line_pts(ln):
    pts = []
    for x, y in ln.coords:
        p = [q(x), q(y)]
        if not pts or pts[-1] != p:
            pts.append(p)
    return pts


def long_axis_bearing(g):
    mrr = g.minimum_rotated_rectangle
    if mrr.geom_type != "Polygon":
        return 0
    c = list(mrr.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1])
    e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    e = e1 if math.hypot(*e1) >= math.hypot(*e2) else e2
    return int(round(math.degrees(math.atan2(e[0], -e[1])) % 180)) % 180


def names_of(r):
    """(english, local) from an Overture `names` struct. English falls back to transliteration."""
    n = r.get("names")
    if not n or not n.get("primary"):
        return "", ""
    local = n["primary"]
    common = dict(n.get("common") or [])
    en = common.get("en") or ""
    local = common.get("el") or local
    if not en:
        en = translit(local) if is_greek(local) else local
    return en, local


def slug(s):
    s = translit(s) if is_greek(s) else s
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")[:40]


def seed(s):
    return int(hashlib.md5(str(s).encode()).hexdigest()[:8], 16)


def tags(r):
    return dict(r.get("source_tags") or [])


# ------------------------------------------------------------------ terrain (real DEM)
class Terrain:
    def __init__(self, fr, cache, step=30):
        from scipy import ndimage
        z, west, north, dlon, dlat = demmod.fetch((fr.w, fr.s, fr.e, fr.n), cache, log=log)
        self.step = step
        self.x0, self.y0 = fr.bb[0], fr.bb[1]
        self.nx = int(math.ceil((fr.bb[2] - fr.bb[0]) / step)) + 1
        self.ny = int(math.ceil((fr.bb[3] - fr.bb[1]) / step)) + 1
        xs = self.x0 + np.arange(self.nx) * step
        ys = self.y0 + np.arange(self.ny) * step
        lon = fr.lon0 + xs / fr.mlon
        lat = fr.lat0 - ys / fr.mlat
        col = (lon - west) / dlon - 0.5
        row = (north - lat) / dlat - 0.5
        rr, cc = np.meshgrid(row, col, indexing="ij")
        z = ndimage.median_filter(np.maximum(z, 0), size=3)       # knock out single-cell roof spikes
        self.z = ndimage.map_coordinates(z, [rr, cc], order=1, mode="nearest").astype("float32")

    def mask_sea(self, sea_geom):
        if sea_geom is None or sea_geom.is_empty:
            return
        xs = self.x0 + np.arange(self.nx) * self.step
        ys = self.y0 + np.arange(self.ny) * self.step
        X, Y = np.meshgrid(xs, ys)
        inside = shapely.contains_xy(sea_geom, X.ravel(), Y.ravel()).reshape(self.z.shape)
        self.z[inside] = 0

    def at(self, x, y):
        fx = min(max((x - self.x0) / self.step, 0), self.nx - 1.001)
        fy = min(max((y - self.y0) / self.step, 0), self.ny - 1.001)
        i, j = int(fx), int(fy)
        a, b = fx - i, fy - j
        z = self.z
        return float(z[j, i] * (1 - a) * (1 - b) + z[j, i + 1] * a * (1 - b) + z[j + 1, i] * (1 - a) * b + z[j + 1, i + 1] * a * b)

    def out(self):
        return {"x0": self.x0, "y0": self.y0, "step": self.step, "w": self.nx, "h": self.ny,
                "z": [int(round(v)) for v in self.z.ravel()],
                "note": "row-major from (x0,y0), y south; metres above sea level; Copernicus GLO-30 surface model, median filtered"}


def find_hills(ter, fr, peaks, named_areas, level_step=10, min_levels=3, max_area=4e6):
    """Prominence-style hill detection on the DEM grid.

    For each local maximum (highest first) walk down in `level_step` slices; keep the slice
    while the region z >= level around the peak is closed inside the extent, holds no higher
    peak and stays under `max_area`. A hill needs `min_levels` such nested rings.
    """
    from scipy import ndimage
    from rasterio import features
    from rasterio.transform import Affine
    z = ndimage.gaussian_filter(ter.z, 1.0)
    mx = ndimage.maximum_filter(z, size=9)
    cand = [(z[j, i], j, i) for j, i in zip(*np.where((z == mx) & (z > 25)))]
    cand.sort(reverse=True)
    tr = Affine(ter.step, 0, ter.x0 - ter.step / 2, 0, ter.step, ter.y0 - ter.step / 2)
    hills, taken = [], np.zeros(z.shape, bool)
    for zp, j, i in cand:
        if taken[j, i]:
            continue
        rings = []
        lvl = math.floor(zp / level_step) * level_step
        if zp - lvl < 2:
            lvl -= level_step
        while lvl > 0:
            lab, _ = ndimage.label(z >= lvl)
            comp = lab == lab[j, i]
            if comp[0, :].any() or comp[-1, :].any() or comp[:, 0].any() or comp[:, -1].any():
                break
            if comp.sum() * ter.step ** 2 > max_area or z[comp].max() > zp + 0.01 or (taken & comp).any():
                break
            if any(comp[j2, i2] and z2 >= lvl + 2 * level_step and math.hypot(j2 - j, i2 - i) * ter.step > 350 for z2, j2, i2 in cand):
                break                                         # another real summit joins here: this is the saddle
            shp = [Polygon(s["coordinates"][0]) for s, v in features.shapes(comp.astype("uint8"), mask=comp, transform=tr)]
            poly = max(shp, key=lambda p: p.area).buffer(ter.step * 0.6).buffer(-ter.step * 0.6).simplify(ter.step * 0.4)
            if poly.geom_type == "Polygon" and not poly.is_empty:
                rings.append((lvl, comp, poly))
            lvl -= level_step
        if len(rings) < min_levels:
            continue
        taken |= rings[-1][1]
        if len(rings) > 6:                                         # contract: 3 to 6 rings per hill
            idx = sorted({round(k * (len(rings) - 1) / 5) for k in range(6)})
            rings = [rings[k] for k in idx]
        px, py = ter.x0 + i * ter.step, ter.y0 + j * ter.step
        en, el, src = "", "", "unnamed (DEM local maximum)"
        best = None
        for pe, pl, pt, pele in peaks:                          # OSM natural=peak close by, with an agreeing elevation
            d = math.hypot(pt.x - px, pt.y - py)
            if d < 450 and (pele is None or abs(pele - zp) <= 20) and (best is None or d < best[0]):
                best = (d, pe, pl, pele)
        if best:
            en, el = best[1], best[2]
            src = "name from OSM natural=peak %d m away (OSM ele=%s, DEM=%d)" % (best[0], best[3], round(zp))
        else:                                                   # else the smallest named park / forest / site polygon around the summit
            inside = [(g.area, ne, nl) for ne, nl, g in named_areas if g.contains(Point(px, py))]
            if inside:
                _, en, el = min(inside)
                src = "name from the smallest named park/forest/archaeological polygon containing the DEM summit"
        hills.append({"id": slug(en) or "hill_%d" % (len(hills) + 1), "en": en or "Hill %d" % (len(hills) + 1), "el": el,
                      "peak": [q(px), q(py)], "h": int(round(float(ter.z[j, i]))), "base": int(rings[-1][0]),
                      "contours": [{"z": int(l), "ring": ring_q(p.exterior.coords)} for l, _, p in reversed(rings)],
                      "src": "derived", "_src": src})
    return hills


# ------------------------------------------------------------------ layers
def build_water(rows, geoms, fr):
    sea, other = [], []
    for r, g in zip(rows, geoms):
        if g is None or g.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        if r["subtype"] == "ocean" or r["class"] in ("ocean", "sea", "bay", "strait"):
            sea.append(g)
        elif r["class"] != "swimming_pool":
            other.append(g)
    fix = lambda gs: unary_union([shapely.make_valid(g).intersection(fr.box.buffer(50)) for g in gs]) if gs else None
    return fix(sea), fix(other)


PARK_LU = {"park", "village_green", "garden", "playground", "recreation_ground", "grass", "dog_park", "meadow", "orchard", "nature_reserve"}
PARK_LAND = {"forest", "wood", "scrub", "grass", "grassland", "heath", "shrub"}


def build_green(lu, lug, land, landg, fr):
    b = {"park": [], "cem": [], "arch": []}
    for r, g in zip(lu, lug):
        if g.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        t = tags(r)
        if r["subtype"] == "cemetery":
            b["cem"].append(g)
        elif t.get("historic") == "archaeological_site":
            b["arch"].append(g)
        elif r["class"] in PARK_LU:
            b["park"].append(g)
    for r, g in zip(land, landg):
        if g.geom_type in ("Polygon", "MultiPolygon"):
            if tags(r).get("historic") == "archaeological_site":
                b["arch"].append(g)
            elif r["class"] in PARK_LAND:
                b["park"].append(g)
    out = {}
    for k, gs in b.items():
        out[k] = clip_polys(unary_union([shapely.make_valid(g) for g in gs]), fr, 2.5, min_area=60, hole_min=300) if gs else []
    return out


CLS = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 2, "tertiary": 2,
       "residential": 3, "unclassified": 3, "living_street": 3, "service": 3, "unknown": 3,
       "pedestrian": 4, "footway": 4, "steps": 4, "path": 4, "cycleway": 4, "track": 4, "bridleway": 4}
SKIP_SUBCLASS = {"parking_aisle", "driveway", "sidewalk", "crosswalk"}


def cut_flag(geom, flags, name):
    """Remove the parts of a segment that carry `name` (Overture flags use linear referencing)."""
    spans = []
    for f in flags or []:
        if name in (f.get("values") or []):
            b = f.get("between") or [0.0, 1.0]
            spans.append((b[0], b[1]))
    if not spans:
        return [geom]
    spans.sort()
    keep, pos = [], 0.0
    for a, b in spans:
        if a - pos > 1e-6:
            keep.append((pos, a))
        pos = max(pos, b)
    if 1 - pos > 1e-6:
        keep.append((pos, 1.0))
    return [g for g in (substring(geom, a, b, normalized=True) for a, b in keep) if g.geom_type == "LineString" and g.length > 1]


def build_roads_rail(rows, geoms, fr, tol=3.0):
    groups, rail = defaultdict(list), defaultdict(list)
    for r, g in zip(rows, geoms):
        if g.geom_type != "LineString":
            continue
        if r["subtype"] == "road":
            cls = CLS.get(r["class"])
            if cls is None or r.get("subclass") in SKIP_SUBCLASS:
                continue
            en, el = names_of(r)
            name = "%s|%s" % (en, el) if (en or el) and cls <= 2 else None
            for part in cut_flag(g, r.get("road_flags"), "is_tunnel"):
                groups[(cls, name)].append(part)
        elif r["subtype"] == "rail":
            kind = {"subway": "metro", "light_rail": "metro", "tram": "tram", "standard_gauge": "train", "narrow_gauge": "train"}.get(r["class"])
            if kind:
                for part in cut_flag(g, r.get("rail_flags"), "is_tunnel"):
                    rail[kind].append(part)
    roads = []
    for (cls, name), lines in groups.items():
        merged = linemerge(shapely.union_all(lines)) if len(lines) > 1 else lines[0]
        for ln in lines_of(merged.intersection(fr.box)):
            for seg in lines_of(ln.simplify(tol, preserve_topology=False)):
                pts = line_pts(seg)
                minlen = 4 if name else {3: 12, 4: 35}.get(cls, 4)
                if len(pts) >= 2 and seg.length >= minlen:
                    roads.append([cls, pts] + ([name] if name else []))
    roads.sort(key=lambda r: (r[0], -len(r[1])))
    rails = []
    for kind, lines in rail.items():
        merged = linemerge(shapely.union_all(lines)) if len(lines) > 1 else lines[0]
        for ln in lines_of(merged.intersection(fr.box)):
            for seg in lines_of(ln.simplify(tol, preserve_topology=False)):
                pts = line_pts(seg)
                if len(pts) >= 2 and seg.length >= 10:
                    rails.append([kind, pts])
    return roads, rails


def build_points(infra, infrag, land, landg, fr):
    stations, seen = [], set()
    for r, g in zip(infra, infrag):
        if r["class"] in ("subway_station", "railway_station", "railway_halt", "tram_stop") and r.get("names"):
            c = g.centroid
            if not fr.box.contains(c):
                continue
            en, el = names_of(r)
            if (el, r["class"]) in seen:
                continue
            seen.add((el, r["class"]))
            code = {"subway_station": "M", "tram_stop": "T"}.get(r["class"], "R")
            ref = tags(r).get("line") or tags(r).get("ref")
            stations.append({"en": en, "el": el, "p": [q(c.x), q(c.y)], "lines": [code], "kind": r["class"]})
    trees = []
    for r, g in zip(land, landg):
        if r["class"] == "tree" and g.geom_type == "Point" and fr.box.contains(g):
            trees.append([q(g.x), q(g.y)])
    return stations, trees


def build_districts(areas, areag, divs, divg, fr, land_geom, min_area=40000):
    """Real neighbourhood polygons where the data has them (smaller wins overlaps), then a
    radius-capped Voronoi of the remaining neighbourhood points over what is left."""
    cand = []
    for r, g in zip(areas, areag):
        if r["subtype"] not in ("neighborhood", "macrohood") or r.get("class") not in (None, "land"):
            continue
        gi = shapely.make_valid(g).intersection(land_geom)
        if gi.area < min_area or gi.area > 0.5 * land_geom.area or g.area > 12e6:   # skip metropolitan-area style polygons
            continue
        cand.append((gi.area, r, gi))
    cand.sort(key=lambda c: c[0])
    out, meta, used, taken_div = {}, {}, None, set()
    def add(en, el, g, src, note):
        did = slug(en)
        if not did or did in out:
            return
        polys = clip_polys(g, fr, 3.0, min_area=2000, hole_min=2000)
        if not polys:
            return
        big = max(polys_of(g), key=lambda p: p.area)
        lp = big.representative_point()
        out[did] = {"en": en, "el": el, "poly": polys, "label": [q(lp.x), q(lp.y)], "src": src}
        meta[did] = note
    for a, r, g in cand:
        gg = g if used is None else g.difference(used)
        gg = unary_union([p for p in polys_of(gg) if p.area > 5000]) if not gg.is_empty else gg
        if gg.is_empty or gg.area < min_area:
            continue
        en, el = names_of(r)
        add(en, el, gg, "osm", "polygon from Overture divisions (%s), %d m2" % (r["subtype"], gg.area))
        used = gg if used is None else used.union(gg)
        taken_div.add(r.get("division_id"))
    rest = land_geom if used is None else land_geom.difference(used)
    seeds = []
    for r, g in zip(divs, divg):
        if r["subtype"] in ("neighborhood", "macrohood") and r["id"] not in taken_div and g.geom_type == "Point" and rest.contains(g):
            seeds.append((r, g))
    if len(seeds) >= 2:
        vor = shapely.voronoi_polygons(shapely.MultiPoint([g for _, g in seeds]), extend_to=fr.box.buffer(2000))
        cells = list(vor.geoms)
        for r, g in seeds:
            cell = next((c for c in cells if c.contains(g)), None)
            if cell is None:
                continue
            piece = cell.intersection(g.buffer(700)).intersection(rest)
            piece = unary_union([p for p in polys_of(piece) if p.area > 5000]) if not piece.is_empty else piece
            if piece.is_empty or piece.area < min_area:
                continue
            en, el = names_of(r)
            add(en, el, piece, "derived", "Voronoi cell of the %s point, capped at 700 m, minus real polygons" % r["subtype"])
    return out, meta


def building_kind(r):
    c, st = r.get("class") or "", r.get("subtype") or ""
    if c in ("ruins",):
        return "ancient"
    if st == "religious" or c in ("church", "chapel", "cathedral", "mosque", "synagogue", "monastery", "temple", "shrine"):
        return "church"
    if c in ("museum",):
        return "museum"
    if st in ("education", "civic", "medical", "military", "transportation", "entertainment") or c in ("government", "public", "stadium"):
        return "civic"
    if st in ("commercial", "industrial", "service") or c in ("hotel", "retail", "office", "commercial", "warehouse", "parking", "garage", "garages", "kiosk"):
        return "com"
    if st in ("outbuilding", "agricultural") or c in ("shed", "roof", "hut", "carport", "greenhouse", "construction", "container"):
        return "other"
    return "res"


def build_buildings(rows, geoms, fr, zones, tol=1.5, min_area=12):
    """Heights: Overture height, else num_floors * 3.2, else an estimate. The estimate uses the
    median floor count of the 8 nearest buildings that do have floors or height (within 400 m),
    nudged by a deterministic +/-1 floor seeded from the Overture id; with no tagged neighbour
    it falls back to 3 to 6 floors. This replaces the hand-written per-neighbourhood table."""
    from scipy.spatial import cKDTree
    cent = shapely.centroid(geoms)
    cx, cy = shapely.get_x(cent), shapely.get_y(cent)
    known_i, known_f = [], []
    for i, r in enumerate(rows):
        f = r["num_floors"] if r.get("num_floors") else (r["height"] / 3.2 if r.get("height") else None)
        if f and 0 < f < 60 and building_kind(r) in ("res", "com"):
            known_i.append(i); known_f.append(f)
    tree = cKDTree(np.c_[cx[known_i], cy[known_i]]) if len(known_i) >= 8 else None
    known_f = np.array(known_f)
    out, stats, hsrc = [], Counter(), Counter()
    order = sorted(range(len(rows)), key=lambda i: rows[i]["id"])
    for i in order:
        r, g = rows[i], geoms[i]
        if r.get("is_underground") or g.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        kind = building_kind(r)
        for n, p in enumerate(clip_polys(g, fr, tol, min_area=min_area, hole_min=1e12)):
            ring = p[0]
            area = ring_area(ring)
            sd = seed("%s/%d" % (r["id"], n))
            u1, u2 = (sd % 1000) / 1000.0, ((sd // 1000) % 1000) / 1000.0
            k = kind
            if r.get("height") and 0 < r["height"] < 400:
                h, src = r["height"], "height"
            elif r.get("num_floors") and 0 < r["num_floors"] < 100:
                h, src = r["num_floors"] * 3.2, "floors"
            else:
                rp = Point(cx[i], cy[i])
                if zones["arch"] is not None and zones["arch"].contains(rp):
                    k, h, src = "ancient", 2 + int(u1 * 4), "zone_arch"
                elif k in ("res", "com") and zones["park"] is not None and zones["park"].contains(rp):
                    k, h, src = "other", 2 + int(u1 * 4), "zone_park"
                elif k == "church":
                    h, src = 8 + int(u1 * 3) + min(4, int(area / 250)), "est_kind"
                elif k == "museum":
                    h, src = 10 + int(u1 * 4) + min(3, int(area / 600)), "est_kind"
                elif k == "other":
                    h, src = 3 + int(u1 * 3), "est_kind"
                elif k == "ancient":
                    h, src = 3 + int(u1 * 5), "est_kind"
                elif k == "civic":
                    h, src = (3 + int(u1 * 3) + min(2, int(area / 500))) * 3.4, "est_kind"
                else:
                    floors = None
                    if tree is not None:
                        d, idx = tree.query([cx[i], cy[i]], k=8, distance_upper_bound=400)
                        ok = np.isfinite(d)
                        if ok.sum() >= 3:
                            floors = float(np.median(known_f[idx[ok]])) + (-1 if u1 < 0.25 else 1 if u1 > 0.75 else 0)
                            src = "est_neighbours"
                    if floors is None:
                        floors, src = 3 + int(u1 * 4), "est_default"
                    if area < 45:
                        floors = min(floors, 2)
                    h = max(1, floors) * 3.2 + (u2 - 0.5) * 1.2
            h = max(2, int(round(h)))
            row = [BK.index(k), h, ring[0][0], ring[0][1]]
            for j in range(1, len(ring)):
                row += [ring[j][0] - ring[j - 1][0], ring[j][1] - ring[j - 1][1]]
            out.append(row)
            stats[k] += 1
            hsrc[src] += 1
    return out, {"kinds": dict(stats), "height_source": dict(hsrc), "tagged_neighbours_used": len(known_i)}


# ------------------------------------------------------------------ landmarks (auto)
PLACE_CATS = {"historic_site": 3.0, "museum": 3.0, "monument": 3.0, "castle": 3.0, "christian_place_of_worship": 1.0,
              "muslim_place_of_worship": 1.0, "jewish_place_of_worship": 1.0, "theatre_venue": 1.0, "stadium_arena": 1.0, "art_gallery": 1.0}
MINOR_HISTORIC = {"memorial", "wayside_shrine", "wayside_cross", "boundary_stone", "milestone", "grave", "tomb", "drinking_fountain", "fountain", "yes"}
GENERIC = re.compile(r"^(parking|πάρκινγκ|playground|παιδική χαρά)$", re.I)
STOP = {"thessaloniki", "thessalonikis", "athens", "athinon", "church", "naos", "ieros", "agios", "agia", "agiou", "agias", "saint", "museum",
        "mouseio", "plateia", "square", "tower", "pyrgos", "statue", "agalma", "building", "ktirio"}


def tokens(*names):
    out = set()
    for n in names:
        n = translit(n) if is_greek(n) else n
        out |= {t for t in re.split(r"[^a-z0-9]+", n.lower()) if len(t) >= 4}
    return out


def same_thing(c, en, el):
    a, b = c["tok"], tokens(en, el)
    common = (a & b) | {x for x in a for y in b if len(x) >= 6 and len(y) >= 6 and x[:6] == y[:6]}   # Parthenon / Parthenonas
    return bool(common - STOP) or (bool(common) and len(a) <= 2 and len(b) <= 2)


MUNDANE_AMENITY = {"hospital", "clinic", "doctors", "school", "kindergarten", "college", "social_facility", "police", "fire_station",
                   "pharmacy", "bank", "restaurant", "cafe", "bar", "fast_food", "parking", "fuel", "nursing_home", "childcare"}
MUNDANE_TOURISM = {"hotel", "apartment", "guest_house", "hostel", "motel", "chalet"}
MUNDANE_CLASS = {"hospital", "school", "kindergarten", "college", "hotel", "apartments", "dormitory", "retail", "supermarket", "office",
                 "parking", "garage", "warehouse", "industrial", "commercial"}
NOT_A_SIGHT = ("highway", "railway", "public_transport", "place", "boundary", "route", "waterway", "admin_level", "aeroway", "power")


NAME_STOP = STOP | {"temple", "naos", "monument", "mnimeio", "national", "ethniko", "ethnikos", "ethniki", "archaeological", "archaiologiko",
                    "ancient", "archaia", "archaio", "holy", "city", "dimos", "dimou", "municipal", "dimotiko", "dimotiki"}


def name_words(s):
    s = translit(s) if is_greek(s) else s
    return {t for t in re.split(r"[^a-z0-9]+", re.sub(r"\([^)]*\)", "", s).lower()) if len(t) >= 4} - NAME_STOP


def same_name(c, en, el):
    """Stricter than same_thing, for attaching a Wikipedia article: every distinctive word of the
    shorter name must appear in the other (first four letters, so Roman / Romaiki, Parthenon / Parthenonas)."""
    for a, b in ((name_words(c["en"]), name_words(en)), (name_words(c["el"]), name_words(el))):
        if a and b:
            small, big = sorted((a, b), key=len)
            if all(any(x[:4] == y[:4] for y in big) for x in small):
                return True
    return False


def tag_signals(t, wikidata):
    s = {}
    if wikidata or t.get("wikidata"):
        s["wikidata"] = 1.5
    if t.get("wikipedia"):
        s["wikipedia"] = 2.0
    if t.get("historic"):
        s["historic=" + t["historic"]] = 0.5 if t["historic"] in MINOR_HISTORIC else 2.0
    if t.get("tourism") in ("attraction", "museum", "gallery"):
        s["tourism=" + t["tourism"]] = 2.5
    if t.get("heritage") or t.get("heritage:operator"):
        s["heritage"] = 1.0
    if t.get("name:en"):
        s["name:en"] = 0.5
    if t.get("amenity") in MUNDANE_AMENITY or t.get("tourism") in MUNDANE_TOURISM or t.get("shop") or t.get("healthcare"):
        s["mundane"] = -2.5                                   # hospitals, schools, hotels: named and often wikidata-tagged, rarely sights
    return s


WIKI_SKIP_TYPE = {"country", "railwaystation", "airport", "river", "waterbody", "event", "satellite"}
WIKI_AREA_TYPE = {"city", "adm1st", "adm2nd", "adm3rd"}          # often set on sights by mistake, so these may still join an existing feature
AREA_WORDS = {"classical", "ancient", "central", "centre", "center", "modern", "greater", "north", "south", "east", "west", "downtown", "history", "timeline"}
WIKI_SKIP_TITLE = re.compile(r"\b(station|metro|tram|railway|embassy|street|avenue|boulevard|F\.C\.|B\.C\.|A\.C\.|election|riots?|bombing|attack|protests?|"
                             r"uprising|massacre|siege|battle|sack|earthquake|vicariate|diocese|monuments of|olympics|games|festival|constituency|municipality|prefecture|school|lyceum|hospital|airlines?|"
                             r"company|bank|ministry|newspaper|records|contest|championships?|S\.A\.)\b|\b(1[5-9]|20)\d\d\b", re.I)


def wiki_name(title):
    return re.sub(r"\s*\([^)]*\)$", "", title).split(",")[0].strip()


def sitelink_weight(n):
    """Wikipedia language editions -> score: 1 edition 2.1, 3 editions 4.2, 10 editions 7.2, 50 editions 11.8, 130 editions 14.6.
    Deliberately larger than all tag signals together, so how well known a place is decides the order."""
    return round(3.0 * math.log1p(n), 2) if n else 0.0


def total(sig):
    """Sum of the signals; of several Overture place categories only the strongest counts."""
    return sum(v for k, v in sig.items() if not k.startswith("place:")) + max([v for k, v in sig.items() if k.startswith("place:")], default=0)


def build_landmarks(L, fr, ter, limit, osm=None, sitelinks=None, wiki=None, lookup=None):
    """Rank named features by notability signals instead of a hand-written id list.

    Signals (each counted once per landmark): wikidata / wikipedia / historic / tourism /
    heritage tags, the number of Wikipedia language editions of the Wikidata item, a notable
    Overture `places` category, building kind, having a footprint and its size; hospitals,
    schools, hotels and shops are marked down.

    Overture buildings do not carry OSM tags. With `osm` (see osmtags.py) the tags are joined back
    by OSM id from `sources[].record_id`; tagged OSM elements that match no Overture feature become
    point candidates. Without it, a tagged `base` feature or a place is merged into the named
    building it sits on only when the two names share a distinctive word.

    `wiki` (Wikipedia articles located in the extent) is attached to a candidate by Wikidata id,
    else by name within 80 m, else to the named building it stands in; an article that matches
    nothing becomes a candidate of its own, with the footprint of the building under it if any.
    `lookup` is a function [names] -> {name: article} that finds articles by exact name for the
    stronger candidates that are still without one (some famous articles have no coordinates).
    `sitelinks` is a function {qids} -> {qid: count} for ids no article covered."""
    osm = osm or {}
    used = set()
    cands = []
    brows, bgeoms = L["building"]
    for r, g in zip(brows, bgeoms):
        keys = osmtags.osm_keys(r)
        t = next((osm[k]["tags"] for k in keys if k in osm), {})
        used.update(keys)
        if not (r.get("names") and r["names"].get("primary")) or not fr.box.intersects(g):
            continue
        en, el = names_of(r)
        en = t.get("name:en") or en
        k = building_kind(r)
        if re.search(r"museum|μουσείο", en + " " + el, re.I):
            k = "museum"
        sig = {"footprint": 1.0, "size": round(min(1.5, g.area / 2000.0), 2)}
        if k in ("church", "museum", "civic", "ancient"):
            sig["kind=" + k] = {"church": 1.0, "museum": 2.0, "civic": 0.5, "ancient": 2.0}[k]
        if (r.get("class") in MUNDANE_CLASS or r.get("subtype") == "medical") and k != "museum":
            sig["mundane"] = -2.5
        sig.update(tag_signals(t, None))
        langs = len(r["names"].get("common") or [])
        if langs >= 3:
            sig["names in several languages"] = round(min(5.0, 0.5 * langs), 1)   # mappers translate the names of famous places
        cands.append({"en": en, "el": el, "geom": g, "sig": sig, "wikidata": t.get("wikidata"), "tok": tokens(en, el), "bld": True, "langs": langs})
    btree = STRtree([c["geom"] for c in cands]) if cands else None
    alltree = STRtree(bgeoms) if len(bgeoms) else None

    def snap(geom, en, el, dist=25, ok=lambda c: True, same=same_thing):
        if btree is None:
            return None
        best = None
        for j in btree.query(geom.buffer(dist)):
            d = cands[j]["geom"].distance(geom)
            if d <= dist and ok(cands[j]) and same(cands[j], en, el) and (best is None or d < best[0]):
                best = (d, j)
        return cands[best[1]] if best else None

    def merge(tgt, sig, wd):
        for k, v in sig.items():
            tgt["sig"][k] = min(v, tgt["sig"].get(k, 0)) if v < 0 else max(v, tgt["sig"].get(k, 0))
        tgt["wikidata"] = tgt["wikidata"] or wd

    for layer in ("land_use", "infrastructure", "land", "water"):
        rows, geoms = L[layer]
        for r, g in zip(rows, geoms):
            used.update(osmtags.osm_keys(r))
            if not (r.get("names") and r["names"].get("primary")) or not fr.box.intersects(g) or g.length > 6000:
                continue
            if layer == "water" and r.get("subtype") in ("ocean", "physical"):
                continue
            if r.get("subtype") in ("transit", "transportation", "residential", "developed", "barrier") and r.get("class") != "city_wall":
                continue                                      # stations, junctions, landuse zones: named and wikidata-tagged but not sights
            t = tags(r)
            sig = tag_signals(t, r.get("wikidata"))
            if r.get("class") in ("plaza", "stadium") and g.area > 3000:
                sig[r["class"]] = 1.5
            if r.get("class") in ("park", "garden") and g.area > 8000:
                sig["large park"] = 1.0
            if r.get("class") in ("defensive", "city_wall", "city_gate"):
                sig[r["class"]] = 1.0
            if g.geom_type in ("Polygon", "MultiPolygon"):
                sig["footprint"] = 1.0
                sig["size"] = round(min(1.5, g.area / 2000.0), 2)
            if sum(sig.values()) < 2:
                continue
            en, el = names_of(r)
            en = t.get("name:en") or en
            wd = r.get("wikidata") or t.get("wikidata")
            tgt = snap(g, en, el)
            if tgt is not None and g.area > 5000 and g.area > 4 * tgt["geom"].area:
                tgt = None                                    # a whole site or park is not the small building in it that shares a word
            if tgt is not None:
                merge(tgt, sig, wd)
            else:
                cands.append({"en": en, "el": el, "geom": g, "sig": dict(sig, layer=0.0), "wikidata": wd, "tok": tokens(en, el)})
        btree = STRtree([c["geom"] for c in cands])
    n_osm = 0
    for key, e in osm.items():                                # tagged OSM elements with no Overture feature: nodes, relations, non-building ways
        t = e["tags"]
        local = t.get("name") or t.get("name:en")
        if key in used or not local or any(k in t for k in NOT_A_SIGHT):
            continue
        g = Point(fr.xy(e["lon"], e["lat"]))
        if not fr.box.contains(g):
            continue
        sig = tag_signals(t, None)
        if sum(sig.values()) < 2:
            continue
        en = t.get("name:en") or (translit(local) if is_greek(local) else local)
        tgt = snap(g, en, local, 40)
        if tgt is not None:
            merge(tgt, sig, t.get("wikidata"))
        else:
            cands.append({"en": en, "el": local, "geom": g, "sig": dict(sig, osm=0.0), "wikidata": t.get("wikidata"), "tok": tokens(en, local)})
            n_osm += 1
    btree = STRtree([c["geom"] for c in cands]) if cands else None
    # Wikipedia articles: the strongest sign that something is a sight, and the only one that says how well known it is
    hoods = [tokens(*names_of(r)) for r in L["division"][0] if r.get("names")]
    by_qid = {c["wikidata"]: c for c in cands if c["wikidata"]}
    n_wiki = Counter()
    for a in sorted(wiki or [], key=lambda a: -a["editions"]):
        title = wiki_name(a["title"])
        if a.get("type") in WIKI_SKIP_TYPE or WIKI_SKIP_TITLE.search(a["title"]):
            continue
        core = tokens(title) - AREA_WORDS                     # "Plaka", "Central Athens": an area, not a sight, unless a feature carries the name
        area = a.get("type") != "landmark" and (not core or any(core <= h for h in hoods))
        areatype = a.get("type") in WIKI_AREA_TYPE
        g = Point(fr.xy(a["lon"], a["lat"]))
        if not fr.box.contains(g):
            continue
        sig = {"wikipedia": 2.0, "wikidata": 1.5}
        tgt, how = by_qid.get(a["qid"]), "id"
        if tgt is None:
            # an area article ("Omonoia", "Kerameikos") may name a square or a site, never a building that merely shares the word
            tgt, how = snap(g, title, a.get("local") or "", 80, (lambda c: not c.get("bld")) if area else (lambda c: True), same_name), "name"
        if tgt is None and not area:
            inside = [cands[j] for j in btree.query(g.buffer(5)) if cands[j].get("bld") and cands[j]["geom"].area < 20000 and cands[j]["geom"].distance(g) <= 5]
            tgt, how = (min(inside, key=lambda c: c["geom"].area) if inside else None), "inside"
        if tgt is not None and tgt.get("links") and how != "id":
            tgt = None                                        # that feature already has its (better known) article: this is something else nearby
            if how == "inside":
                continue
        if tgt is None and (area or areatype):
            continue
        if tgt is not None:
            merge(tgt, sig, a["qid"])
            tgt["en"], tgt["links"] = (tgt["en"] if area else title), max(tgt.get("links", 0), a["editions"])
        else:
            geom = g
            if alltree is not None:
                under = [bgeoms[j] for j in alltree.query(g) if bgeoms[j].contains(g) and bgeoms[j].area >= 150]
                if under:
                    geom = min(under, key=lambda b: b.area)
                    sig.update(footprint=1.0, size=round(min(1.5, geom.area / 2000.0), 2))
            el = a.get("local") or title
            cands.append({"en": title, "el": el, "geom": geom, "sig": sig, "wikidata": a["qid"], "tok": tokens(title, el), "links": a["editions"]})
            how = "new"
        n_wiki[how] += 1
    if lookup:
        seen = {c["wikidata"] for c in cands if c.get("links")}
        want = sorted((c for c in cands if not c.get("links") and c["en"] and (total(c["sig"]) >= 3.0 or c.get("langs", 0) >= 3) and not GENERIC.match(c["en"])),
                      key=lambda c: -total(c["sig"]))[:300]
        found = lookup([c["en"] for c in want])
        n_wiki["names_not_checked"] = sum(1 for c in want if c["en"] not in found)   # > 0 when the API cut the lookup short: rerun to finish
        for c in want:
            a = found.get(c["en"])
            if a and a["qid"] not in seen:
                seen.add(a["qid"])
                merge(c, {"wikipedia": 2.0, "wikidata": 1.5}, a["qid"])
                c["links"], c["en"] = a["editions"], wiki_name(a["title"])
                n_wiki["title"] += 1
    btree = STRtree([c["geom"] for c in cands]) if cands else None
    prows, pgeoms = L["place"]
    for r, g in zip(prows, pgeoms):
        w = PLACE_CATS.get(r.get("basic_category"))
        conf = r.get("confidence") or 0
        if not w or conf < 0.7 or not fr.box.contains(g):
            continue
        en, el = names_of(r)
        tgt = snap(g, en, el, 40)
        key = "place:" + r["basic_category"]
        if tgt is not None:
            tgt["sig"][key] = max(w, tgt["sig"].get(key, 0))
        elif w >= 3 and conf >= 0.9:
            cands.append({"en": en, "el": el, "geom": g, "sig": {key: w}, "wikidata": None, "tok": tokens(en, el)})
    counts = sitelinks({c["wikidata"] for c in cands if c["wikidata"] and not c.get("links")}) if sitelinks else {}
    for c in cands:
        c["links"] = c.get("links") or counts.get(c["wikidata"])
        if c["links"]:
            c["sig"]["sitelinks"] = sitelink_weight(c["links"])
        c["score"] = total(c["sig"])
    cands = [c for c in cands if c["score"] >= 3.0 and c["en"] and not GENERIC.match(c["en"])]
    cands.sort(key=lambda c: (-c["score"], c["en"]))
    out, meta, kept, ranked = {}, {}, [], []
    for c in cands:
        g = c["geom"]
        ctr = g.representative_point() if g.geom_type in ("Polygon", "MultiPolygon") else g.centroid
        if not fr.box.contains(ctr):
            continue
        lid = slug(c["en"])
        wide = g.area >= 10000                                # a site or park: its centre point says little, so it never shadows what stands in it
        if not lid or lid in meta or (not wide and any(ctr.distance(k) < 40 for k in kept)):
            continue
        if not wide:
            kept.append(ctr)
        meta[lid] = {"score": round(c["score"], 1), "signals": sorted(k for k, v in c["sig"].items() if v)}
        if c["links"] is not None:
            meta[lid]["wikipedias"] = c["links"]
        ranked.append({"id": lid, "en": c["en"], "p": [q(ctr.x), q(ctr.y)], "score": meta[lid]["score"], "signals": meta[lid]["signals"]})
        if len(out) >= limit:
            continue
        e = {"p": [q(ctr.x), q(ctr.y)], "z": int(round(ter.at(ctr.x, ctr.y))), "rot": 0, "en": c["en"], "el": c["el"]}
        if g.geom_type in ("Polygon", "MultiPolygon"):
            big = max(polys_of(shapely.make_valid(g).intersection(fr.box)), key=lambda p: p.area, default=None)
            if big is not None:
                fp = ring_q(big.simplify(1.0).exterior.coords)
                if len(fp) >= 3:
                    e["fp"] = fp
                    e["rot"] = long_axis_bearing(big)
        if c["wikidata"]:
            e["wikidata"] = c["wikidata"]
        out[lid] = e
    build_landmarks.ranked = ranked
    build_landmarks.enrichment = {"wikipedia_articles": len(wiki or []), "wikipedia_matched": dict(n_wiki), "osm_tagged_elements": len(osm),
                                  "osm_only_candidates": n_osm, "wikidata_items_counted": len(counts)}
    return out, {k: meta[k] for k in out}


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", required=True)
    ap.add_argument("--bbox", required=True, help="west,south,east,north in degrees")
    ap.add_argument("--origin", help="lat,lon of the local origin (default: bbox centre)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", help="default: pipeline/openslice/cache/<name>")
    ap.add_argument("--landmarks", type=int, default=60)
    ap.add_argument("--release", default=overture.RELEASE)
    ap.add_argument("--no-enrich", action="store_true", help="skip Wikipedia articles, the OSM tag join (Overpass) and Wikidata sitelink counts")
    ap.add_argument("--lang", default="el", help="Wikipedia language code for local landmark names (default el)")
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(","))
    origin = tuple(float(v) for v in a.origin.split(",")) if a.origin else None
    cache = a.cache or os.path.join(HERE, "cache", a.name)
    t0 = datetime.datetime.now()
    fr = Frame(bbox, origin)
    log("fetch overture", a.release, "...")
    paths = overture.fetch(bbox, cache, release=a.release, log=log)
    L = {k: load(p, fr) for k, p in paths.items()}
    log("water / sea ...")
    sea, inland = build_water(*L["water"], fr)
    land_geom = fr.box if sea is None else fr.box.difference(sea)
    log("terrain ...")
    ter = Terrain(fr, cache)
    ter.mask_sea(sea)
    peaks = []
    for r, g in zip(*L["land"]):
        if r["class"] == "peak" and g.geom_type == "Point":
            en, el = names_of(r)
            peaks.append((en, el, g, r.get("elevation")))
    named_areas = []
    for lay in ("land", "land_use"):
        for r, g in zip(*L[lay]):
            if g.geom_type in ("Polygon", "MultiPolygon") and r.get("names") and (r["class"] in PARK_LU | PARK_LAND or tags(r).get("historic") == "archaeological_site"):
                named_areas.append(names_of(r) + (shapely.make_valid(g),))
    hills = find_hills(ter, fr, peaks, named_areas)
    hmeta = {h["id"]: h.pop("_src") for h in hills}
    log("green, roads, rail ...")
    green = build_green(*L["land_use"], *L["land"], fr)
    roads, rails = build_roads_rail(*L["segment"], fr)
    stations, trees = build_points(*L["infrastructure"], *L["land"], fr)
    log("districts ...")
    dist, dmeta = build_districts(*L["division_area"], *L["division"], fr, land_geom)
    log("buildings ...")
    zp = lambda polys, amin=0: (unary_union([Polygon(p[0], p[1:]).buffer(0) for p in polys if ring_area(p[0]) >= amin]) if polys else None)
    zones = {"arch": zp(green["arch"]), "park": zp(green["park"], 2000)}
    for z in zones.values():
        if z is not None:
            shapely.prepare(z)
    bl, bstats = build_buildings(*L["building"], fr, zones)
    log("landmarks ...")
    osm = {} if a.no_enrich else osmtags.fetch_osm_tags(bbox, cache, log)
    links = None if a.no_enrich else (lambda qids: osmtags.fetch_sitelinks(qids, cache, log))
    wiki = [] if a.no_enrich else osmtags.fetch_wikipedia(bbox, cache, a.lang, log)
    towns = sorted((r for r in L["division"][0] if r.get("subtype") == "locality" and r.get("names")), key=lambda r: -(r.get("population") or 0))
    city_en = names_of(towns[0])[0] if towns else ""
    look = None if a.no_enrich or not wiki or not city_en else (lambda names: osmtags.lookup_titles(names, city_en, bbox, cache, log))
    lms, lmeta = build_landmarks(L, fr, ter, a.landmarks, osm, links, wiki, look)
    with open(os.path.join(cache, "landmarks.ranked.json"), "w") as f:      # every candidate in rank order, for bench_landmarks.py
        json.dump(build_landmarks.ranked, f, ensure_ascii=False)
    sea_polys = clip_polys(sea, fr, 3.0, min_area=200, hole_min=400) if sea is not None else []
    city = {
        "schema": SCHEMA, "name": a.name,
        "proj": [fr.lat0, fr.lon0, round(fr.mlon, 3), round(fr.mlat, 3)],
        "bb": list(fr.bb),
        "generated_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "attribution": "© OpenStreetMap contributors (ODbL), Overture Maps Foundation; building footprints partly Microsoft ML Buildings (ODbL); "
                       "elevation: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA",
        "sources": {"overture_release": a.release, "dem": "Copernicus DEM GLO-30 (DSM)"},
        "land": clip_polys(land_geom, fr, 3.0, min_area=200, hole_min=400),
        "sea": sea_polys,
        "districts": dist,
        "water": sea_polys + (clip_polys(inland, fr, 2.5, min_area=60, hole_min=300) if inland is not None else []),
        "green": green,
        "roads": roads, "rail": rails, "stations": stations,
        "bk": BK, "buildings": bl, "trees": trees,
        "hills": hills, "terrain": ter.out(), "landmarks": lms,
    }
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, "city.json")
    with open(path, "w") as f:
        json.dump(city, f, ensure_ascii=False, separators=(",", ":"))
    sizes = {k: len(json.dumps(v, ensure_ascii=False, separators=(",", ":"))) for k, v in city.items()}
    km2 = (fr.bb[2] - fr.bb[0]) * (fr.bb[3] - fr.bb[1]) / 1e6
    meta = {"generated_at": city["generated_at"], "bbox_deg": bbox, "extent_km2": round(km2, 2),
            "land_km2": round(land_geom.area / 1e6, 2), "bytes": os.path.getsize(path), "bytes_per_key": sizes,
            "counts": {k: len(v) for k, v in city.items() if isinstance(v, (list, dict))},
            "building_stats": bstats, "road_class_counts": dict(Counter(r[0] for r in roads)),
            "districts": dmeta, "hills": hmeta, "landmarks": lmeta, "landmark_candidates": len(build_landmarks.ranked),
            "landmark_enrichment": build_landmarks.enrichment,
            "elapsed_s": round((datetime.datetime.now() - t0).total_seconds(), 1)}
    with open(os.path.join(a.out, "city.meta.json"), "w") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    log("wrote", path, meta["bytes"] // 1024, "KB;", {k: round(v / 1024) for k, v in sizes.items() if v > 2048}, "KB per key")
    log("counts", meta["counts"])
    log("elapsed", meta["elapsed_s"], "s")


if __name__ == "__main__":
    main()
