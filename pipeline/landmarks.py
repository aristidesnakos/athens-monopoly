"""Landmarks: every required id resolved to an OSM element (anchor, footprint, rotation)."""
import shapely
from shapely.geometry import Point
from shapely.ops import unary_union

import geo
from geo import proj, polys_of, ring_q, long_axis_bearing, q

# id -> dict(refs=[("w"|"r"|"n", id), ...], fp=bool, note=str)
# refs[0] gives the footprint polygon/anchor; "anchor" overrides the anchor with another ref (node).
SPEC = {
    "parthenon":           dict(refs=[("w", 910010406)]),
    "erechtheion":         dict(refs=[("w", 910010334)]),
    "propylaea":           dict(refs=[("r", 12352555)]),
    "athena_nike":         dict(refs=[("r", 12352554)]),
    "herodes_atticus":     dict(refs=[("r", 13249184)]),
    "theatre_dionysus":    dict(refs=[("w", 10973697)]),
    "acropolis_museum":    dict(refs=[("w", 983921252)]),
    "hephaestus":          dict(refs=[("w", 27917370)]),
    "stoa_attalos":        dict(refs=[("w", 975219800)]),
    "areopagus":           dict(refs=[("w", 317915131)], anchor=("n", 3242492950)),
    "pnyx":                dict(refs=[("w", 317915132)]),
    "philopappos_monument": dict(refs=[("w", 442128059)]),
    "socrates_prison":     dict(refs=[("w", 1567821501)], anchor=("n", 778533784)),
    "tower_of_winds":      dict(refs=[("r", 11199493)]),
    "roman_agora":         dict(refs=[("r", 11197557)]),
    "hadrians_library":    dict(refs=[("w", 729674865)]),
    "monastiraki_sq":      dict(refs=[("r", 6354054)]),
    "kerameikos":          dict(refs=[("r", 2903266)]),
    "technopolis":         dict(refs=[("w", 215710614)]),
    "omonia_sq":           dict(refs=[("r", 12317186)]),
    "polytechnic":         dict(refs=[("r", 21301931)]),
    "national_arch_museum": dict(refs=[("r", 2828)]),
    "academy":             dict(refs=[("r", 11640079)]),
    "university":          dict(refs=[("w", 846736983)]),
    "national_library":    dict(refs=[("r", 11628142)]),
    "syntagma_sq":         dict(refs=[("r", 16363966)]),
    "parliament":          dict(refs=[("r", 2150086)]),
    "national_garden":     dict(refs=[("r", 11505137)]),
    "zappeion":            dict(refs=[("r", 9919585)]),
    "hadrians_arch":       dict(refs=[("w", 175107932)]),
    "olympieion":          dict(refs=[("w", 63765671)]),
    "panathenaic_stadium": dict(refs=[("r", 19023844)]),
    "lycabettus_chapel":   dict(refs=[("w", 391814751)], anchor=("n", 778661727)),
    "lycabettus_funicular": dict(refs=[("w", 421626322)]),
    "mitropoli":           dict(refs=[("w", 713354220)]),
    "kapnikarea":          dict(refs=[("w", 771404754)]),
    "lysicrates":          dict(refs=[("w", 157180174)]),
}


def _geom(o, ref):
    typ, i = ref
    if typ == "w":
        return geo.way_polygon(o, i) if i in o.ways else None
    if typ == "r":
        return geo.rel_polygon(o, i) if i in o.rels else None
    return None


def _node_xy(o, i):
    return proj(*o.nodes[i]) if i in o.nodes else None


def resolve(o, ground_z):
    """Returns (landmarks dict for JSON, provenance dict for meta)."""
    out, prov = {}, {}
    for lid, s in SPEC.items():
        g = None
        used = None
        for ref in s["refs"]:
            g = _geom(o, ref)
            if g is not None and not g.is_empty:
                used = ref
                break
        anchor = None
        if s.get("anchor"):
            a = _node_xy(o, s["anchor"][1])
            if a:
                anchor = a
        if g is None and anchor is None:
            raise RuntimeError("landmark %s unresolved" % lid)
        fp = None
        rot = 0
        if g is not None:
            g = g.buffer(0)
            polys = polys_of(g)
            big = max(polys, key=lambda p: p.area)
            gg = unary_union(polys) if len(polys) > 1 and big.area < 0.6 * g.area else big
            if anchor is None:
                c = gg.centroid
                anchor = (c.x, c.y) if gg.contains(c) else (gg.representative_point().x, gg.representative_point().y)
            simp = big.simplify(0.8, preserve_topology=True)
            r = ring_q(simp.exterior.coords)
            if len(r) >= 3 and geo.ring_area(r) >= 4:
                fp = r
            rot = long_axis_bearing(big)
        x, y = anchor
        entry = {"p": [q(x), q(y)], "z": ground_z(x, y), "rot": rot}
        if fp:
            entry["fp"] = fp
        out[lid] = entry
        prov[lid] = {"source": "osm", "geometry": "%s%d" % used if used else None,
                     "anchor": "%s%d" % tuple(s["anchor"]) if s.get("anchor") else "footprint centroid",
                     "footprint": bool(fp)}
    return out, prov
