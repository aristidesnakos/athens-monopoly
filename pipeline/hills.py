"""Hill entries: peak, elevations and nested contour rings derived from real OSM outlines.

Two derivation modes (see README):
  inward  - OSM polygon wrapping the whole hill is the foot ring; inner rings are that polygon
            scaled toward the peak.
  outward - OSM polygon of the summit plateau / site is the top ring; outer rings are that polygon
            buffered outward to an estimated foot distance.
No DEM is available, so contour z values are linear interpolations between `base` and the peak
elevation: they are approximations of the shape, not surveyed contours.
"""
import math
import shapely
from shapely import affinity
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

import geo
from geo import proj, poly_out, polys_of, ring_q, ring_area


def _largest(g):
    ps = polys_of(g)
    return max(ps, key=lambda p: p.area) if ps else None


def _ring_from(g, tol):
    p = _largest(g.intersection(geo.BBOX))
    if p is None:
        return None
    out = poly_out(p, tol, min_area=30)
    return out[0] if out else None


def contours_inward(outline, peak_xy, base, h, n, tol=2.5, min_scale=0.22):
    """outline: shapely polygon (foot). Rings scaled about the peak, forced nested."""
    pk = Point(peak_xy)
    outline = outline.buffer(0)
    prev = outline
    rings = []
    for j in range(n):
        s = 1.0 - (1.0 - min_scale) * j / (n - 1)
        g = affinity.scale(outline, s, s, origin=peak_xy) if j else outline
        g = g.intersection(prev) if j else g
        g = _largest(g)
        if g is None or g.is_empty:
            continue
        z = round(base + (h - base) * (0.08 + 0.80 * j / (n - 1)))
        r = _ring_from(g, tol)
        if r:
            rings.append({"z": z, "ring": r})
            prev = g.buffer(0)
    return rings


def contours_outward(summit, base, h, n, foot_d, tol=2.5):
    """summit: shapely polygon (top ring). Rings = summit buffered by decreasing distance."""
    summit = summit.buffer(0)
    rings = []
    fr = [0.10, 0.38, 0.62, 0.78, 0.88, 0.95][:n] if n > 4 else [0.12, 0.42, 0.72, 0.94][:n]
    for j in range(n):
        d = foot_d * (n - 1 - j) / (n - 1)
        g = summit.buffer(d, quad_segs=6) if d > 0 else summit
        r = _ring_from(g, tol)
        if r:
            rings.append({"z": round(base + (h - base) * fr[j]), "ring": r})
    return rings


def fake_outline(peak_xy, rx, ry, rot_deg):
    """Ellipse fallback when OSM has no outline (flagged as derived in the report)."""
    e = affinity.scale(Point(peak_xy).buffer(1, quad_segs=12), rx, ry)
    return affinity.rotate(e, -rot_deg, origin=peak_xy)  # rot: degrees clockwise from north of long axis (y axis)
