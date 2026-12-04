"""District polygons: real OSM polygons where they exist, otherwise Voronoi cells of place nodes.

Every district is flagged 'osm' (polygon straight from OSM, clipped), or 'voronoi' (derived).
"""
import shapely
from shapely.geometry import Point, MultiPoint, Polygon, LineString
from shapely.ops import unary_union, voronoi_diagram, polylabel, polygonize

import geo
from geo import proj, polys_of, clip_polys, q

# id: (en, el, [name regexes of OSM place nodes/polygons], fallback (lat, lon))
TARGETS = {
    "syntagma":    ("Syntagma", "Σύνταγμα", [], (37.9755, 23.7348)),
    "plaka":       ("Plaka", "Πλάκα", [r"^Πλάκα$"], (37.9729, 23.7302)),
    "anafiotika":  ("Anafiotika", "Αναφιώτικα", [r"^Αναφιώτικα$"], (37.9725, 23.7283)),
    "monastiraki": ("Monastiraki", "Μοναστηράκι", [r"^Μοναστηράκι$"], (37.9763, 23.7255)),
    "psyrri":      ("Psyrri", "Ψυρρή", [r"^Ψυρρ"], (37.9786, 23.7253)),
    "thiseio":     ("Thiseio", "Θησείο", [r"^Θησείο$"], (37.9755, 23.7187)),
    "kerameikos":  ("Kerameikos", "Κεραμεικός", [r"^Κεραμεικός$"], (37.9786, 23.7167)),
    "gazi":        ("Gazi", "Γκάζι", [r"^Γκάζι$"], (37.9777, 23.7110)),
    "omonia":      ("Omonia", "Ομόνοια", [r"^Ομόνοια$"], (37.9841, 23.7280)),
    "exarcheia":   ("Exarcheia", "Εξάρχεια", [r"^Εξάρχεια$"], (37.9870, 23.7330)),
    "kolonaki":    ("Kolonaki", "Κολωνάκι", [r"^Κολωνάκι$"], (37.9790, 23.7425)),
    "mets":        ("Mets", "Μετς", [r"^Μετς$"], (37.9655, 23.7385)),
    "pangrati":    ("Pangrati", "Παγκράτι", [r"^Παγκράτι$"], (37.9685, 23.7445)),
    "koukaki":     ("Koukaki", "Κουκάκι", [r"^Κουκάκι$"], (37.9610, 23.7235)),
    "makrygianni": ("Makrygianni", "Μακρυγιάννη", [r"^Μακρυγιάννη$"], (37.9690, 23.7305)),
}
RADIUS = {"pangrati": 800, "koukaki": 750, "syntagma": 520, "kolonaki": 560, "omonia": 520, "psyrri": 420, "gazi": 600,
          "anafiotika": 220, "monastiraki": 330, "plaka": 420, "thiseio": 420, "kerameikos": 450, "makrygianni": 350}
# neighbouring areas used only to stop the named cells from spreading: not emitted
FILLERS = {
    "petralona": (37.9650, 23.7090), "neos_kosmos": (37.9575, 23.7295), "metaxourgeio": (37.9855, 23.7200),
    "kypseli": (37.9905, 23.7390), "ampelokipoi": (37.9870, 23.7570), "ilisia": (37.9765, 23.7545),
    "votanikos": (37.9830, 23.7050), "neapoli": (37.9905, 23.7330), "gyzi": (37.9825, 23.7480),
    "vyronas": (37.9560, 23.7520), "zografou": (37.9640, 23.7620), "profitis_daniil": (37.9550, 23.7120),
    "patissia": (37.9930, 23.7280), "kolonos": (37.9930, 23.7150), "lycabettus_n": (37.9880, 23.7440),
}


def _find_osm_polygon(o, rxs):
    import re
    for rx in rxs:
        pat = re.compile(rx)
        for wid, (refs, t) in o.ways.items():
            if pat.search(t.get("name", "")) and t.get("place") in ("neighbourhood", "suburb", "quarter") and refs and refs[0] == refs[-1]:
                g = geo.way_polygon(o, wid)
                if g is not None and g.area > 5000:
                    return g, "w%d" % wid
        for rid, (mem, t) in o.rels.items():
            if pat.search(t.get("name", "")) and (t.get("place") in ("neighbourhood", "suburb", "quarter") or t.get("boundary") in ("place", "neighbourhood")):
                g = geo.rel_polygon(o, rid)
                if g is not None and g.area > 5000:
                    return g, "r%d" % rid
    return None, None


def _find_osm_node(o, rxs):
    import re
    for rx in rxs:
        pat = re.compile(rx)
        for nid, t in o.ntags.items():
            if t.get("place") in ("neighbourhood", "suburb", "quarter", "locality") and pat.search(t.get("name", "")):
                return proj(*o.nodes[nid]), "n%d" % nid
    return None, None


def label_of(geom):
    ps = polys_of(geom)
    p = max(ps, key=lambda g: g.area)
    pt = polylabel(p, tolerance=5)
    return [q(pt.x), q(pt.y)]


SNAP_D = 120.0          # a boundary is moved onto a road when the road is within this distance
FAR_AREA = 1500.0
FIXED_ORDER = ["acropolis", "philopappos", "lycabettus", "strefi", "exarcheia", "mets", "makrygianni"]
SRC_OSM = {"exarcheia", "mets", "makrygianni", "philopappos", "lycabettus", "strefi"}


def _largest_poly_union(g, min_area):
    ps = [p for p in polys_of(g) if p.area >= min_area]
    return unary_union(ps) if ps else None


def build(o, extra_polys=None, roads=None, tol=2.0):
    """Non-overlapping partition. extra_polys: {id: (en, el, polygon)} real hill polygons.
    roads: city roads list ([cls, polyline, name?]); class 0-2 and named pedestrian streets are snap lines."""
    real, seeds, src = {}, {}, {}
    names = {did: (v[0], v[1]) for did, v in TARGETS.items()}
    for did, (en, el, rxs, fb) in TARGETS.items():
        g, ref = _find_osm_polygon(o, rxs) if rxs else (None, None)
        if g is not None:
            real[did] = g.buffer(0).intersection(geo.BBOX)
            src[did] = "osm polygon " + ref
            continue
        p, ref = _find_osm_node(o, rxs) if rxs else (None, None)
        if p is None:
            p, ref = proj(*fb), "fallback coordinate"
        seeds[did] = p
        src[did] = ("voronoi of place node " + ref if ref.startswith("n") else "voronoi of " + ref) + ", snapped to roads"
    for did, (en, el, g) in (extra_polys or {}).items():
        real[did] = g.buffer(0)
        names[did] = (en, el)
        src[did] = "osm polygon" if did in SRC_OSM else "derived from hill contours"
    # fixed polygons: priority order, each minus the union of those before it
    fixed, acc = {}, None
    for did in FIXED_ORDER + [k for k in real if k not in FIXED_ORDER]:
        if did not in real:
            continue
        g = real[did] if acc is None else real[did].difference(acc)
        g = _largest_poly_union(g, 500)
        if g is None:
            continue
        fixed[did] = g
        acc = g if acc is None else unary_union([acc, g])
    fixed_union = acc if acc is not None else Point(0, 0).buffer(0)
    allpts = dict(seeds)
    for k, v in FILLERS.items():
        allpts[k] = proj(*v)
    for did, g in real.items():
        c = g.representative_point()
        allpts["_real_" + did] = (c.x, c.y)
    keys = list(allpts)
    vd = voronoi_diagram(MultiPoint([allpts[n] for n in keys]), envelope=geo.BBOX.buffer(5000))
    cells = {}
    for cell in vd.geoms:
        for n in keys:
            if cell.contains(Point(allpts[n])):
                cells[n] = cell.intersection(geo.BBOX)
                break
    vor = {}
    for did in seeds:
        g = cells[did].intersection(Point(allpts[did]).buffer(RADIUS.get(did, 650))).difference(fixed_union)
        g = _largest_poly_union(g, 2000)
        if g is not None:
            vor[did] = g
    # ---- snap Voronoi edges to the road network
    lines = []
    for r in roads or []:
        if r[0] <= 2 or (r[0] == 4 and len(r) == 3):
            lines.append(LineString(r[1]))
    stats = {"snap_distance_m": SNAP_D}
    snapped = dict(vor)
    if lines and vor:
        region = unary_union(list(vor.values()))
        net = unary_union(lines + [region.boundary, fixed_union.boundary])
        faces = [f for f in polygonize(net) if region.contains(f.representative_point())]
        pieces = {d: [] for d in vor}
        for f in faces:
            shares = {d: f.intersection(g).area for d, g in vor.items()}
            dom = max(shares, key=shares.get)
            if shares[dom] <= 0:
                continue
            ring = f.exterior.buffer(SNAP_D)
            keep = f.intersection(vor[dom])
            for d, g in vor.items():
                if d == dom or shares[d] <= 0:
                    continue
                piece = f.intersection(g)
                far = piece.difference(ring)
                if far.area > FAR_AREA:
                    pieces[d].append(piece)          # large interior share: keep the Voronoi cut
                else:
                    keep = unary_union([keep, piece])  # thin strip along the face edge: snap to the road
            pieces[dom].append(keep)
        for d in vor:
            u = unary_union(pieces[d]) if pieces[d] else None
            if u is not None:
                u = _largest_poly_union(u, 2000)
            if u is not None:
                snapped[d] = u
        # share of district-district boundary lying on a road
        rl = unary_union(lines).buffer(8)
        tot = on = 0.0
        ds = list(snapped)
        for i in range(len(ds)):
            for j in range(i + 1, len(ds)):
                b = snapped[ds[i]].boundary.intersection(snapped[ds[j]].boundary.buffer(1.5))
                tot += b.length
                on += b.intersection(rl).length
        stats["shared_boundary_m"] = round(tot)
        stats["shared_boundary_on_road_pct"] = round(100 * on / tot) if tot else None
    # ---- enforce a strict partition (priority: fixed, then snapped in a stable order)
    geoms = dict(fixed)
    acc = fixed_union
    for did in snapped:
        g = snapped[did].difference(acc)
        g = _largest_poly_union(g, 1500)
        if g is None:
            continue
        geoms[did] = g
        acc = unary_union([acc, g])
    res = {}
    for did, g in geoms.items():
        polys = clip_polys(g.buffer(0), tol, min_area=500, hole_min=500)
        if not polys:
            continue
        en, el = names[did]
        res[did] = {"en": en, "el": el, "poly": polys, "label": label_of(g),
                    "src": "osm" if did in SRC_OSM else "derived"}
    return res, src, stats
