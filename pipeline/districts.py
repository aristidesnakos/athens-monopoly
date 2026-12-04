"""District polygons: real OSM polygons where they exist, otherwise Voronoi cells of place nodes.

Every district is flagged 'osm' (polygon straight from OSM, clipped), or 'voronoi' (derived).
"""
import shapely
from shapely.geometry import Point, MultiPoint, Polygon
from shapely.ops import unary_union, voronoi_diagram, polylabel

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


def build(o, extra_polys=None, tol=3.0):
    """extra_polys: {id: shapely polygon} real polygons from elsewhere (hills/sites)."""
    real, seeds, src = {}, {}, {}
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
        src[did] = "voronoi of place node " + ref if ref.startswith("n") else "voronoi of " + ref
    extra_names = {}
    for did, (en, el, g) in (extra_polys or {}).items():
        real[did] = g
        extra_names[did] = (en, el)
        src[did] = "osm-derived polygon (hill/site outline)"
    # real polygon centroids also act as seeds so neighbouring cells meet them sensibly
    allpts = dict(seeds)
    for k, v in FILLERS.items():
        allpts[k] = proj(*v)
    for did, g in real.items():
        c = g.representative_point()
        allpts["_real_" + did] = (c.x, c.y)
    names = list(allpts)
    mp = MultiPoint([allpts[n] for n in names])
    vd = voronoi_diagram(mp, envelope=geo.BBOX.buffer(5000))
    cells = {}
    for cell in vd.geoms:
        for n in names:
            if cell.contains(Point(allpts[n])):
                cells[n] = cell.intersection(geo.BBOX)
                break
    real_union = unary_union(list(real.values()))
    out = {}
    for did, (en, el, rxs, fb) in TARGETS.items():
        if did in real:
            geom = real[did]
        else:
            geom = cells[did].intersection(Point(allpts[did]).buffer(RADIUS.get(did, 650))).difference(real_union)
            polys = [p for p in polys_of(geom) if p.area > 2000]
            if polys:
                geom = unary_union(polys)
        out[did] = (en, el, geom)
    res = {}
    for did, (en, el, geom) in out.items():
        polys = clip_polys(geom.buffer(0), tol, min_area=500, hole_min=500)
        if not polys:
            continue
        res[did] = {"en": en, "el": el, "poly": polys, "label": label_of(geom)}
    for did, (en, el, g) in (extra_polys or {}).items():
        polys = clip_polys(g.buffer(0), tol, min_area=500, hole_min=500)
        if polys:
            res[did] = {"en": en, "el": el, "poly": polys, "label": label_of(g)}
    return res, src
