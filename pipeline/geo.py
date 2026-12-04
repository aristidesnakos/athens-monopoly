"""Projection, geometry assembly and quantisation helpers."""
import math
import shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString, box, Point
from shapely.ops import linemerge, polygonize, unary_union

LAT0, LON0 = 37.9755, 23.7348
SW = (37.9520, 23.7020)
NE = (37.9960, 23.7640)


def _m_per_deg(lat):
    p = math.radians(lat)
    mlat = 111132.92 - 559.82 * math.cos(2 * p) + 1.175 * math.cos(4 * p) - 0.0023 * math.cos(6 * p)
    mlon = 111412.84 * math.cos(p) - 93.5 * math.cos(3 * p) + 0.118 * math.cos(5 * p)
    return mlon, mlat


M_PER_LON, M_PER_LAT = _m_per_deg(LAT0)


def proj(lat, lon):
    return ((lon - LON0) * M_PER_LON, (LAT0 - lat) * M_PER_LAT)


def unproj(x, y):
    return (LAT0 - y / M_PER_LAT, LON0 + x / M_PER_LON)


X0, Y1 = proj(SW[0], SW[1])     # west, south
X1, Y0 = proj(NE[0], NE[1])     # east, north
BB = (round(X0), round(Y0), round(X1), round(Y1))   # minX, minY, maxX, maxY
BBOX = box(*BB)


def way_pts(osm, wid):
    refs = osm.ways[wid][0]
    return [proj(*osm.nodes[r]) for r in refs if r in osm.nodes]


def way_closed(osm, wid):
    refs = osm.ways[wid][0]
    return len(refs) >= 4 and refs[0] == refs[-1]


def polys_of(geom):
    if geom is None or geom.is_empty:
        return []
    if geom.geom_type == "Polygon":
        return [geom]
    if geom.geom_type in ("MultiPolygon", "GeometryCollection"):
        out = []
        for g in geom.geoms:
            out += polys_of(g)
        return out
    return []


def lines_of(geom):
    if geom is None or geom.is_empty:
        return []
    if geom.geom_type == "LineString":
        return [geom]
    if geom.geom_type in ("MultiLineString", "GeometryCollection"):
        out = []
        for g in geom.geoms:
            out += lines_of(g)
        return out
    return []


def way_polygon(osm, wid):
    if not way_closed(osm, wid):
        return None
    pts = way_pts(osm, wid)
    if len(pts) < 4:
        return None
    p = Polygon(pts)
    if not p.is_valid:
        p = shapely.make_valid(p)
    ps = polys_of(p)
    return unary_union(ps) if ps else None


def rel_polygon(osm, rid):
    """Assemble a multipolygon relation from whichever member ways are present."""
    mem, _ = osm.rels[rid]
    outers, inners = [], []
    for typ, ref, role in mem:
        if typ != "way" or ref not in osm.ways:
            continue
        pts = way_pts(osm, ref)
        if len(pts) < 2:
            continue
        (inners if role == "inner" else outers).append(LineString(pts))
    if not outers:
        return None
    def build(lines):
        if not lines:
            return None
        u = unary_union(lines)
        merged = linemerge(u) if u.geom_type == "MultiLineString" else u
        ps = list(polygonize(merged))
        return unary_union(ps) if ps else None
    o = build(outers)
    if o is None:
        return None
    i = build(inners)
    if i is not None:
        o = o.difference(i)
    return o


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


def poly_out(poly, tol, min_area=4, hole_min=40):
    """shapely Polygon -> contract polygon [outer, hole...] with integer coords, or None."""
    if tol:
        poly = poly.simplify(tol, preserve_topology=True)
    if poly.is_empty:
        return None
    outer = ring_q(poly.exterior.coords)
    if len(outer) < 3 or ring_area(outer) < min_area:
        return None
    res = [outer]
    for h in poly.interiors:
        r = ring_q(h.coords)
        if len(r) >= 3 and ring_area(r) >= hole_min:
            res.append(r)
    return res


def clip_polys(geom, tol, min_area=4, hole_min=40):
    out = []
    if geom is None or geom.is_empty:
        return out
    if not geom.is_valid:
        geom = shapely.make_valid(geom)
    g = geom.intersection(BBOX)
    for p in polys_of(g):
        r = poly_out(p, tol, min_area, hole_min)
        if r:
            out.append(r)
    return out


def long_axis_bearing(geom):
    """Degrees clockwise from north (0..180) of the long axis of the min rotated rectangle.
    x east, y south => north vector is (0,-1)."""
    mrr = geom.minimum_rotated_rectangle
    if mrr.geom_type != "Polygon":
        return 0
    c = list(mrr.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1])
    e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    e = e1 if math.hypot(*e1) >= math.hypot(*e2) else e2
    b = math.degrees(math.atan2(e[0], -e[1])) % 180
    return int(round(b)) % 180
