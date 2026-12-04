"""One-command pipeline: cached OSM XML -> public/data/city.json (+ city.meta.json provenance).

    python3 pipeline/build.py            # uses pipeline/cache/, fetching any missing tiles
"""
import datetime, json, os, re, sys
from collections import Counter

import shapely
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fetch, osm, geo, features, districts, hills as hillmod, landmarks, terrain
from geo import proj, q, polys_of, clip_polys, poly_out
from translit import en_name

OUT = os.path.join(HERE, "..", "public", "data")

# ---- hills: peak refs, elevations (sourced from OSM `ele` unless noted), derivation mode
HILLS = [
    dict(id="acropolis", en="Acropolis", el="Ακρόπολη", peak=("rel_ele", 4423249), base=75, n=5,
         mode="outward", summit=[("r", 4423249)], foot=105, base_note="estimated"),
    dict(id="lycabettus", en="Lycabettus Hill", el="Λυκαβηττός", peak=("n", 835178426), base=125, n=6,
         mode="inward", outline=[("r", 1928453)], district=[("r", 1928453)], base_note="estimated"),
    dict(id="philopappos", en="Philopappos Hill (Hill of the Muses)", el="Λόφος Φιλοπάππου (Λόφος των Μουσών)", peak=("n", 2119688714),
         base=72, n=5, mode="outward", summit=[("w", 442128059), ("pk", 40)], foot=230, district=[("w", 31621183)], base_note="estimated"),
    dict(id="areopagus", en="Areopagus", el="Άρειος Πάγος", peak=("n", 3242492950), base=70, n=3,
         mode="outward", summit=[("w", 317915131), ("pk", 14)], foot=55, base_note="estimated"),
    dict(id="pnyx", en="Pnyx", el="Πνύκα", peak=("n", 4763895701), base=68, n=3,
         mode="outward", summit=[("w", 317915132)], foot=75, base_note="estimated"),
    dict(id="nymphs", en="Hill of the Nymphs", el="Λόφος Νυμφών", peak=("n", 4763812123), base=64, n=3,
         mode="outward", summit=[("pk", 28)], foot=120, base_note="estimated"),
    dict(id="strefi", en="Strefi Hill", el="Λόφος Στρέφη", peak=("n", 13521404738), base=105, n=4,
         mode="inward", outline=[("w", 26976357)], district=[("w", 26976357)], base_note="estimated"),
    dict(id="ardittos", en="Ardittos Hill", el="Λόφος Αρδηττού", peak=("n", 8729317295), base=82, n=4,
         mode="inward", outline=[("w", 25111600)], base_note="estimated"),
]
HILL_DISTRICTS = {  # hills that are also property districts, using their derived foot ring
    "acropolis": ("Acropolis", "Ακρόπολη"), "lycabettus": ("Lycabettus", "Λυκαβηττός"),
    "philopappos": ("Philopappos", "Φιλοπάππου"), "strefi": ("Strefi", "Στρέφη"),
}


WIKI = "https://en.wikipedia.org/wiki/"
# Elevation cross-check against en.wikipedia.org (fetched 2026-12-04, rate-limited, so some pages could not give a figure)
ELEV_CHECK = {
    "acropolis": dict(status="conflict, kept OSM", value=None, note="Wikipedia (Acropolis of Athens) says the rock 'rises 150 m above sea level'; OSM relation says 156. Kept OSM 156 (highest point vs rock top)", url=WIKI + "Acropolis_of_Athens"),
    "lycabettus": dict(status="verified", value=277, note="Wikipedia (Lycabettus): 277 m (908 ft) above sea level; matches OSM", url=WIKI + "Lycabettus"),
    "philopappos": dict(status="unverified, kept OSM", value=None, note="Wikipedia (Philopappos Hill / Monument) article gives no elevation; OSM 147 kept", url=WIKI + "Philopappos_Hill"),
    "areopagus": dict(status="unverified, kept OSM", value=None, note="Wikipedia (Areopagus) gives no elevation; OSM 102 kept", url=WIKI + "Areopagus"),
    "pnyx": dict(status="unverified, kept OSM", value=None, note="Wikipedia (Pnyx) article text has no elevation; OSM 94 kept", url=WIKI + "Pnyx"),
    "nymphs": dict(status="unverified, kept OSM", value=None, note="Wikipedia 'Hill of the Nymphs' redirects to the Philopappos Hill article, which gives no elevation; OSM 85 kept", url=WIKI + "Philopappos_Hill"),
    "strefi": dict(status="corrected from Wikipedia", value=150, note="Wikipedia (Strefi Hill): 'approximately 150 meters above sea level'; OSM said 159, replaced by 150", url=WIKI + "Strefi_Hill"),
    "ardittos": dict(status="verified", value=133, note="Wikipedia (Ardittos Hill): 'height of 133 meters'; matches OSM", url=WIKI + "Ardittos_Hill"),
}


def log(*a):
    print(*a, flush=True)


def get_geom(o, ref):
    t, i = ref
    return geo.way_polygon(o, i) if t == "w" else geo.rel_polygon(o, i)


def build_hills(o):
    res, meta, hd = [], {}, []
    for h in HILLS:
        kind, ref = h["peak"]
        if kind == "n":
            t = o.ntags[ref]
            peak = proj(*o.nodes[ref])
            ele = float(t["ele"])
            esrc = "OSM natural=peak node %d ele=%s" % (ref, t["ele"])
        else:  # relation with ele tag; peak = Parthenon/centroid of relation polygon
            t = o.rels[ref][1]
            g = geo.rel_polygon(o, ref)
            c = g.centroid
            peak = (c.x, c.y)
            ele = float(t["ele"])
            esrc = "OSM relation %d ele=%s (peak placed at polygon centroid)" % (ref, t["ele"])
        chk = ELEV_CHECK[h["id"]]
        osm_ele = ele
        if chk["status"].startswith("corrected"):
            ele = float(chk["value"])
            esrc += "; replaced by Wikipedia value %d" % chk["value"]
        pk = Point(peak)
        if h["mode"] == "outward":
            parts = []
            for s in h["summit"]:
                if s[0] == "pk":
                    parts.append(pk.buffer(s[1]))
                else:
                    g = get_geom(o, s)
                    if g is not None:
                        parts.append(g.buffer(0))
            summit = unary_union(parts)
            if summit.geom_type != "Polygon":
                summit = summit.convex_hull
            contours = hillmod.contours_outward(summit, h["base"], ele, h["n"], h["foot"])
            outline_src = "outward from " + ", ".join("%s%s" % s for s in h["summit"])
        else:
            og = unary_union([get_geom(o, s).buffer(0) for s in h["outline"]])
            og = max(polys_of(og), key=lambda p: p.area)
            contours = hillmod.contours_inward(og, peak, h["base"], ele, h["n"])
            outline_src = "inward from OSM polygon " + ", ".join("%s%s" % s for s in h["outline"])
        rings = []
        for c in contours:
            rings.append((c["z"], Polygon(c["ring"]).buffer(0)))
        hd.append({"peak": peak, "h": ele, "rings": rings})
        entry = {"id": h["id"], "en": h["en"], "el": h["el"], "peak": [q(peak[0]), q(peak[1])], "h": int(ele),
                 "base": h["base"], "contours": contours, "src": "derived"}
        res.append(entry)
        meta[h["id"]] = {"peak_elevation": "sourced: " + esrc, "osm_ele": osm_ele, "elevation_check": chk, "final_h": int(ele), "base": "estimated (street level at foot)",
                         "contours": "derived/approximate: " + outline_src, "n_rings": len(contours)}
    return res, meta, hd


def build_stations(o, st):
    refs = {}
    for rid, (mem, t) in o.rels.items():
        if t.get("type") == "route" and t.get("route") in ("subway", "tram", "light_rail") and t.get("ref"):
            ref = t["ref"].replace("Μ", "M").replace("Τ", "T")
            for typ, mid, role in mem:
                if typ == "node" and mid in o.ntags and role.startswith(("stop", "platform")):
                    refs.setdefault(o.ntags[mid].get("name"), set()).add(ref)
    out = []
    for s in st:
        t = s.pop("_t"); s.pop("_id")
        ls = sorted(refs.get(s["el"], []))
        if t.get("station") == "funicular":
            ls = ["F"]
        if not ls and t.get("station") not in ("subway", "funicular"):
            continue   # surface rail stations without a route in the data
        s["lines"] = ls
        out.append(s)
    return out


def main():
    t0 = datetime.datetime.now()
    fetch.fetch_all()                       # no-op when cache is complete
    o = osm.load()
    log("osm:", len(o.nodes), "nodes", len(o.ways), "ways", len(o.rels), "relations")
    meta = {}
    city = {
        "proj": [geo.LAT0, geo.LON0, round(geo.M_PER_LON, 3), round(geo.M_PER_LAT, 3)],
        "bb": list(geo.BB),
        "generated_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "attribution": "© OpenStreetMap contributors",
        "land": [[[[geo.BB[0], geo.BB[1]], [geo.BB[2], geo.BB[1]], [geo.BB[2], geo.BB[3]], [geo.BB[0], geo.BB[3]]]]],
    }
    log("hills ...")
    hills_out, hmeta, hd = build_hills(o)
    ground_z = terrain.make(hd, proj)
    log("roads ...")
    rd = features.roads(o)
    log("areas ...")
    ar = features.areas(o)
    log("districts ...")
    extra = {}
    for h in hills_out:
        if h["id"] in HILL_DISTRICTS:
            en, el = HILL_DISTRICTS[h["id"]]
            spec = next(x for x in HILLS if x["id"] == h["id"])
            if spec.get("district"):
                g = unary_union([get_geom(o, r).buffer(0) for r in spec["district"]])
            else:
                g = Polygon(h["contours"][0]["ring"]).buffer(0)
            extra[h["id"]] = (en, el, g)
    dist, dsrc, dstats = districts.build(o, extra, rd)
    from shapely.strtree import STRtree
    dgeoms, dids = [], []
    for did, dd in dist.items():
        for poly in dd["poly"]:
            dgeoms.append(Polygon(poly[0], poly[1:])); dids.append(did)
    tree = STRtree(dgeoms)

    def district_of(x, y):
        pt = Point(x, y)
        for i in tree.query(pt):
            if dgeoms[i].contains(pt):
                return dids[i]
        return None
    log("buildings ...")
    import shapely
    log("landmarks ...")
    lms, lprov = landmarks.resolve(o, ground_z)
    arch = [Polygon(p[0], p[1:]).buffer(0) for p in ar["arch"]]
    acro = geo.rel_polygon(o, 4423249)
    if acro is not None:
        arch.append(acro.buffer(0))
    zones = {
        "arch": unary_union(arch),
        "hill": unary_union([Polygon(h["contours"][0]["ring"]).buffer(0) for h in hills_out]),
        "park": unary_union([Polygon(p[0], p[1:]).buffer(0) for p in ar["park"] if Polygon(p[0]).area >= 2000]),
    }
    for z in zones.values():
        shapely.prepare(z)
    lm_fps = [(k, Polygon(v["fp"]).buffer(0)) for k, v in lms.items() if v.get("fp") and k not in features.AREA_LANDMARKS]
    bl, bstats = features.buildings(o, district_of, zones, lm_fps)
    st = build_stations(o, features.stations(o))
    city.update({
        "districts": dist,
        "water": ar["water"],
        "green": {"park": ar["park"], "cem": ar["cem"], "arch": ar["arch"]},
        "roads": rd,
        "rail": features.rail(o),
        "stations": st,
        "bk": features.BK,
        "buildings": bl,
        "trees": features.trees(o),
        "hills": hills_out,
        "landmarks": lms,
    })
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "city.json")
    with open(path, "w") as f:
        json.dump(city, f, ensure_ascii=False, separators=(",", ":"))
    sizes = {k: len(json.dumps(v, ensure_ascii=False, separators=(",", ":"))) for k, v in city.items()}
    meta = {
        "generated_at": city["generated_at"],
        "bytes": os.path.getsize(path),
        "bytes_per_key": sizes,
        "counts": {k: (len(v) if hasattr(v, "__len__") else None) for k, v in city.items()},
        "building_stats": bstats,
        "districts": dsrc,
        "district_snap": dstats,
        "hills": hmeta,
        "landmarks": lprov,
        "road_class_counts": dict(Counter(r[0] for r in rd)),
    }
    with open(os.path.join(OUT, "city.meta.json"), "w") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    log("wrote", path, meta["bytes"] // 1024, "KB")
    log({k: round(v / 1024) for k, v in sizes.items()}, "KB per key")
    log("elapsed", datetime.datetime.now() - t0)


if __name__ == "__main__":
    main()
