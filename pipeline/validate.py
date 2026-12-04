"""Validate public/data/city.json against docs/DATA_CONTRACT.md."""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "..", "public", "data", "city.json")
BUDGET = 4.5 * 1024 * 1024
REQUIRED_LANDMARKS = """parthenon erechtheion propylaea athena_nike herodes_atticus theatre_dionysus acropolis_museum
hephaestus stoa_attalos areopagus pnyx philopappos_monument socrates_prison tower_of_winds roman_agora hadrians_library
monastiraki_sq kerameikos technopolis omonia_sq polytechnic national_arch_museum academy university national_library
syntagma_sq parliament national_garden zappeion hadrians_arch olympieion panathenaic_stadium lycabettus_chapel
lycabettus_funicular mitropoli kapnikarea lysicrates""".split()
KINDS = {"res", "com", "civic", "church", "ancient", "museum", "other"}
errors = []


def err(m):
    if len(errors) < 60:
        errors.append(m)


def is_pt(p):
    return isinstance(p, list) and len(p) == 2 and all(isinstance(v, int) and not isinstance(v, bool) for v in p)


def check_ring(r, bb, where, minlen=3):
    if not isinstance(r, list) or len(r) < minlen:
        return err("%s: ring too short" % where)
    for p in r:
        if not is_pt(p):
            return err("%s: bad point %r" % (where, p))
        if not (bb[0] <= p[0] <= bb[2] and bb[1] <= p[1] <= bb[3]):
            return err("%s: point %r outside bb" % (where, p))
    if r[0] == r[-1] and minlen == 3:
        err("%s: ring is closed (first point repeated)" % where)


def check_poly(poly, bb, where):
    if not isinstance(poly, list) or not poly:
        return err("%s: bad polygon" % where)
    for i, r in enumerate(poly):
        check_ring(r, bb, "%s[%d]" % (where, i))


def main(path=PATH):
    size = os.path.getsize(path)
    d = json.load(open(path))
    for k in "proj bb generated_at attribution land districts water green roads rail stations bk buildings trees hills landmarks".split():
        if k not in d:
            err("missing key %s" % k)
    if errors:
        return finish(d, size)
    p = d["proj"]
    if not (isinstance(p, list) and len(p) == 4 and all(isinstance(v, (int, float)) for v in p)):
        err("proj must be 4 numbers")
    bb = d["bb"]
    if not (len(bb) == 4 and bb[0] < bb[2] and bb[1] < bb[3] and all(isinstance(v, int) for v in bb)):
        err("bb invalid")
    if "OpenStreetMap" not in d["attribution"]:
        err("attribution missing")
    for i, poly in enumerate(d["land"]):
        check_poly(poly, bb, "land[%d]" % i)
    for i, poly in enumerate(d["water"]):
        check_poly(poly, bb, "water[%d]" % i)
    for k in ("park", "cem", "arch"):
        if k not in d["green"]:
            err("green.%s missing" % k)
        for i, poly in enumerate(d["green"].get(k, [])):
            check_poly(poly, bb, "green.%s[%d]" % (k, i))
    for did, dd in d["districts"].items():
        for f in ("en", "el", "poly", "label"):
            if f not in dd:
                err("district %s missing %s" % (did, f))
        for i, poly in enumerate(dd.get("poly", [])):
            check_poly(poly, bb, "district %s[%d]" % (did, i))
        if not is_pt(dd.get("label")):
            err("district %s label bad" % did)
        if dd.get("src") not in (None, "osm", "derived"):
            err("district %s bad src" % did)
    try:
        from shapely.geometry import Polygon
        from shapely.ops import unary_union
        geoms = {k: unary_union([Polygon(p[0], p[1:]).buffer(0) for p in v["poly"]]) for k, v in d["districts"].items()}
        ks = list(geoms)
        worst = 0
        for i in range(len(ks)):
            for j in range(i + 1, len(ks)):
                a = geoms[ks[i]].intersection(geoms[ks[j]]).area
                if a > 400:
                    err("districts %s and %s overlap by %d m2" % (ks[i], ks[j], a))
                worst = max(worst, a)
        print("district overlap: worst pair %d m2 (tolerance 400)" % worst)
    except ImportError:
        print("shapely missing: district overlap check skipped")
    for i, r in enumerate(d["roads"]):
        if not (isinstance(r, list) and len(r) in (2, 3) and r[0] in (0, 1, 2, 3, 4)):
            err("road %d malformed" % i); continue
        check_ring(r[1], bb, "road %d" % i, minlen=2)
        if len(r) == 3 and not (isinstance(r[2], str) and r[2].count("|") == 1 and r[2] != "|"):
            err("road %d name must be 'English|Greek' (one pipe): %r" % (i, r[2]))
    for i, r in enumerate(d["rail"]):
        if r[0] not in ("metro", "tram", "train"):
            err("rail %d kind" % i)
        check_ring(r[1], bb, "rail %d" % i, minlen=2)
    for i, s in enumerate(d["stations"]):
        if not (is_pt(s.get("p")) and isinstance(s.get("lines"), list) and "en" in s and "el" in s):
            err("station %d malformed" % i)
    if d["bk"] != ["res", "com", "civic", "church", "ancient", "museum", "other"]:
        err("bk table differs from contract: %r" % d["bk"])
    hs = {}
    for i, row in enumerate(d["buildings"]):
        if not (isinstance(row, list) and len(row) >= 8 and len(row) % 2 == 0 and all(isinstance(v, int) and not isinstance(v, bool) for v in row)):
            err("building %d malformed (need even-length int row, >= 3 vertices)" % i); continue
        if not 0 <= row[0] < len(d["bk"]):
            err("building %d bad kIdx" % i); continue
        if row[1] < 1:
            err("building %d bad h" % i)
        hs[row[1]] = hs.get(row[1], 0) + 1
        x, y = row[2], row[3]
        pts = [(x, y)]
        for j in range(4, len(row), 2):
            x += row[j]; y += row[j + 1]; pts.append((x, y))
        for px, py in pts:
            if not (bb[0] <= px <= bb[2] and bb[1] <= py <= bb[3]):
                err("building %d point (%d,%d) outside bb" % (i, px, py)); break
        if pts[0] == pts[-1]:
            err("building %d ring is closed" % i)
    if hs:
        top = max(hs.values()) / len(d["buildings"])
        if top > 0.2:
            err("height distribution too flat: %.0f%% of buildings share one height" % (100 * top))
        print("heights: %d distinct values, most common share %.1f%%" % (len(hs), 100 * top))
    try:
        from shapely.geometry import Polygon, Point
        from shapely.ops import unary_union
        import shapely
        arch = unary_union([Polygon(p[0], p[1:]).buffer(0) for p in d["green"]["arch"]])
        shapely.prepare(arch)
        bad = 0
        for row in d["buildings"]:
            if d["bk"][row[0]] in ("res", "com") and row[1] > 8:
                x, y = row[2], row[3]; pts = [(x, y)]
                for j in range(4, len(row), 2):
                    x += row[j]; y += row[j + 1]; pts.append((x, y))
                if arch.contains(Polygon(pts).representative_point()):
                    bad += 1
        if bad:
            err("%d res/com buildings taller than 8 m inside archaeological polygons" % bad)
        print("res/com > 8 m inside arch polygons: %d" % bad)
    except ImportError:
        pass
    for i, t in enumerate(d["trees"]):
        if not is_pt(t) or not (bb[0] <= t[0] <= bb[2] and bb[1] <= t[1] <= bb[3]):
            err("tree %d bad" % i)
    for h in d["hills"]:
        if h.get("src") not in (None, "osm", "derived"):
            err("hill %s bad src" % h.get("id"))
        for f in ("id", "en", "el", "peak", "h", "base", "contours"):
            if f not in h:
                err("hill %s missing %s" % (h.get("id"), f))
        if not (3 <= len(h.get("contours", [])) <= 6):
            err("hill %s needs 3-6 contours, has %d" % (h.get("id"), len(h.get("contours", []))))
        if not is_pt(h.get("peak")):
            err("hill %s peak bad" % h.get("id"))
        for c in h.get("contours", []):
            check_ring(c["ring"], bb, "hill %s z=%s" % (h["id"], c["z"]))
        zs = [c["z"] for c in h.get("contours", [])]
        if zs != sorted(zs):
            err("hill %s contours not ascending" % h["id"])
    for lid in REQUIRED_LANDMARKS:
        l = d["landmarks"].get(lid)
        if not l:
            err("landmark %s missing" % lid); continue
        if not is_pt(l.get("p")) or not isinstance(l.get("z"), (int, float)) or not isinstance(l.get("rot"), (int, float)):
            err("landmark %s malformed" % lid)
        elif not (bb[0] <= l["p"][0] <= bb[2] and bb[1] <= l["p"][1] <= bb[3]):
            err("landmark %s anchor outside bb" % lid)
        if l.get("fp") is not None:
            check_ring(l["fp"], bb, "landmark %s fp" % lid)
    return finish(d, size)


def finish(d, size):
    if size > BUDGET:
        err("size %d exceeds budget %d" % (size, BUDGET))
    print("file size: %.2f MB (%d bytes), budget %.2f MB" % (size / 1048576, size, BUDGET / 1048576))
    if "bb" in d:
        print("counts:", {k: (len(v) if hasattr(v, "__len__") else v) for k, v in d.items() if k in
              ("land", "districts", "water", "roads", "rail", "stations", "buildings", "trees", "hills", "landmarks")},
              {k: len(v) for k, v in d.get("green", {}).items()})
    if errors:
        print("FAIL: %d error(s)" % len(errors))
        for e in errors:
            print("  -", e)
        return 1
    print("OK: city.json matches the contract")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else PATH))
