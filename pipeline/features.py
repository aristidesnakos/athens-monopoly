"""Layer extraction: buildings, roads, rail, green, water, trees, stations."""
import re, random
from collections import defaultdict
from shapely.geometry import LineString, Polygon
from shapely.ops import linemerge, unary_union
import shapely

import geo
from geo import proj, way_pts, way_polygon, rel_polygon, clip_polys, polys_of, lines_of, ring_q, ring_area, q
from translit import en_name, translit, is_greek

# ---------------------------------------------------------------- buildings
CHURCH_B = {"church", "chapel", "cathedral", "monastery", "temple", "synagogue", "mosque", "shrine"}
OTHER_B = {"shed", "roof", "hut", "cabin", "carport", "container", "greenhouse", "construction", "barn", "toilets", "tent", "storage_tank", "silo", "bunker", "ruins_minor"}
RES_B = {"residential", "apartments", "house", "detached", "terrace", "semidetached_house", "dormitory", "bungalow", "semi"}
COM_B = {"commercial", "retail", "office", "hotel", "supermarket", "industrial", "warehouse", "kiosk", "service", "parking", "garage", "garages"}
OTHER_B |= set()
CIVIC_B = {"civic", "government", "public", "university", "school", "college", "kindergarten", "hospital", "fire_station", "train_station", "transportation", "stadium", "sports_hall", "theatre"}
CIVIC_AM = {"townhall", "courthouse", "university", "college", "school", "library", "police", "fire_station", "post_office",
            "hospital", "embassy", "community_centre", "theatre", "arts_centre", "kindergarten", "parliament", "cinema", "bank"}
DEFAULT_H = {"res": 16.0, "com": 14.0, "civic": 14.0, "church": 12.0, "ancient": 5.0, "museum": 14.0, "other": 9.0}


def building_kind(t):
    b = t.get("building", "")
    am = t.get("amenity", "")
    hist = t.get("historic", "")
    if hist in ("ruins", "archaeological_site", "temple", "monument", "ancient", "city_gate", "tomb", "memorial") \
            or b == "ruins" or t.get("ruins") == "yes" or t.get("heritage:operator") == "ΥΠΠΟ" and hist:
        return "ancient"
    if b in CHURCH_B or am == "place_of_worship" or t.get("religion"):
        return "church"
    if t.get("tourism") in ("museum", "gallery") or am in ("museum",):
        return "museum"
    if b in CIVIC_B or am in CIVIC_AM or t.get("office") == "government" or t.get("government"):
        return "civic"
    if b in COM_B or t.get("shop") or t.get("office") or t.get("tourism") in ("hotel", "hostel", "guest_house", "apartment") \
            or am in ("restaurant", "cafe", "bar", "pub", "fast_food", "marketplace", "pharmacy"):
        return "com"
    if b in OTHER_B:
        return "other"
    return "res"   # untagged building=yes in central Athens is overwhelmingly apartment blocks (assumption, see README)


def _num(s):
    if s is None:
        return None
    m = re.match(r"\s*([0-9]+(?:[.,][0-9]+)?)", str(s))
    return float(m.group(1).replace(",", ".")) if m else None


def building_height(t, kind):
    h = _num(t.get("height"))
    if h and 0 < h < 400:
        return h, "height"
    lv = _num(t.get("building:levels"))
    if lv and 0 < lv < 100:
        return lv * 3.2, "levels"
    return DEFAULT_H[kind], "default"


BK = ["res", "com", "civic", "church", "ancient", "museum", "other"]
LOW = {"plaka", "anafiotika", "thiseio", "psyrri"}
BLOCK = {"kolonaki", "omonia", "syntagma", "exarcheia", "pangrati", "koukaki"}


def estimate_height(osm_id, kind, area, district):
    """Deterministic per-building estimate seeded from the OSM id (see DATA_CONTRACT)."""
    import random
    r = random.Random(osm_id)
    if kind == "church":
        return 8 + int(r.random() * 3) + min(4, int(area / 250))
    if kind == "ancient":
        return 3 + int(r.random() * 5)
    if kind == "museum":
        return 10 + int(r.random() * 4) + min(3, int(area / 600))
    if kind == "other":
        return 3 + int(r.random() * 3)
    if kind == "civic":
        floors = 3 + int(r.random() * 3) + min(2, int(area / 500))
        return round(floors * 3.4)
    if district in LOW:
        floors = 2 + int(r.random() * 3)                      # 2 to 4
        floors = min(4, floors + (1 if area > 280 and r.random() < 0.5 else 0))
    elif district in BLOCK:
        floors = 5 + int(r.random() * 3)                      # 5 to 7
        floors += min(1, int(area / 260))                     # larger footprints taller, max 8
        floors = min(8, floors)
    else:
        floors = 3 + int(r.random() * 4)                      # 3 to 6
        floors = min(7, floors + (1 if area > 300 else 0))    # max 7
    h = floors * 3.2 + (r.random() - 0.5) * 1.2
    return max(4, int(round(h)))


AREA_LANDMARKS = {"national_garden", "kerameikos", "syntagma_sq", "omonia_sq", "monastiraki_sq", "polytechnic",
                  "technopolis", "roman_agora", "pnyx", "panathenaic_stadium", "areopagus"}   # area-type fp: not dropped from buildings


def buildings(o, district_of, zones=None, lm_fps=None, tol=1.5, min_area=12):
    """zones: dict(arch=, hill=, park=) prepared shapely geometries. lm_fps: [(id, Polygon)] building-sized landmark footprints
    (the renderer draws those itself, so buildings overlapping them by more than 50% are dropped)."""
    zones = zones or {}
    """One entry per OSM footprint, compact delta form [kIdx, h, x0, y0, dx1, dy1, ...]."""
    out, stats = [], defaultdict(int)
    items = []     # (osm_id, polygon, tags)
    seen_rel_ways = set()
    for rid, (mem, t) in o.rels.items():
        if "building" in t and t.get("type") == "multipolygon":
            g = rel_polygon(o, rid)
            if g is not None:
                items.append((rid + (1 << 40), g, t))
                for typ, ref, role in mem:
                    if typ == "way" and role == "outer":
                        seen_rel_ways.add(ref)
    for wid, (refs, t) in o.ways.items():
        if "building" not in t or t.get("building") == "no" or wid in seen_rel_ways:
            continue
        g = way_polygon(o, wid)
        if g is not None:
            items.append((wid, g, t))
    items.sort(key=lambda it: it[0])
    lm_tree = None
    if lm_fps:
        from shapely.strtree import STRtree
        lm_geoms = [g for _, g in lm_fps]
        lm_tree = STRtree(lm_geoms)
    for oid, g, t in items:
        kind = building_kind(t)
        explicit, src = building_height(t, kind)
        for n, p in enumerate(clip_polys(g, tol, min_area=min_area, hole_min=1e12)):
            ring = p[0]
            poly = Polygon(ring)
            if not poly.is_valid:
                poly = poly.buffer(0)
            if lm_tree is not None:
                dropped = False
                for i in lm_tree.query(poly):
                    if poly.intersection(lm_geoms[i]).area > 0.5 * poly.area:
                        dropped = True
                        break
                if dropped:
                    stats["dropped_landmark_overlap"] += 1
                    continue
            rp = poly.representative_point()
            k = kind
            if src == "default" and zones:
                rng = random.Random(oid * 8 + n)
                in_arch = zones["arch"].contains(rp)
                if in_arch or t.get("historic") in ("ruins", "archaeological_site") or t.get("building") == "ruins":
                    k, h = "ancient", 2 + int(rng.random() * 4)
                    stats["zone_ancient"] += 1
                elif k in ("res", "com", "other") and (zones["hill"].contains(rp) or zones["park"].contains(rp)):
                    k, h = "other", 2 + int(rng.random() * 4)
                    stats["zone_other"] += 1
                else:
                    h = None
            else:
                h = None
            if h is not None:
                pass
            elif src == "default":
                h = estimate_height(oid * 8 + n, k, geo.ring_area(ring), district_of(rp.x, rp.y))
                stats["h_estimated"] += 1
            else:
                h = max(2, int(round(explicit)))
                stats["h_" + src] += 1
            row = [BK.index(k), h, ring[0][0], ring[0][1]]
            for i in range(1, len(ring)):
                row += [ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]]
            out.append(row)
            stats[k] += 1
    return out, dict(stats)


# ---------------------------------------------------------------- roads
CLS = {"motorway": 0, "motorway_link": 0, "trunk": 0, "trunk_link": 0,
       "primary": 1, "primary_link": 1,
       "secondary": 2, "secondary_link": 2, "tertiary": 2, "tertiary_link": 2,
       "residential": 3, "unclassified": 3, "living_street": 3, "service": 3, "road": 3,
       "pedestrian": 4, "footway": 4, "steps": 4, "path": 4, "cycleway": 4, "track": 4, "bridleway": 4}
KEEP_PED = re.compile(r"ermou|ερμού|dionysiou|διονυσίου αρεοπαγίτου|apostolou pavlou|απόστολου παύλου|adrianou|αδριανού", re.I)


def bilingual(t):
    """'English|Ελληνικά'; either side may be empty. English: name:en, int_name, else transliterated name."""
    en = t.get("name:en") or t.get("int_name") or ""
    nm = t.get("name", "")
    if not en and nm:
        en = translit(nm) if is_greek(nm) else nm
    el = t.get("name:el") or nm
    return "%s|%s" % (en, el)


def roads(o, tol=3.0):
    groups = defaultdict(list)   # (cls, name) -> [LineString]
    for wid, (refs, t) in o.ways.items():
        hw = t.get("highway")
        if hw not in CLS:
            continue
        if t.get("tunnel") in ("yes", "building_passage", "culvert") or t.get("area") == "yes":
            continue
        if hw == "service" and t.get("service") in ("parking_aisle", "driveway", "drive-through"):
            continue
        if hw == "footway" and t.get("footway") in ("sidewalk", "crossing", "traffic_island"):
            continue
        if hw in ("footway", "path", "track", "cycleway", "bridleway") and t.get("access") in ("private", "no"):
            continue
        cls = CLS[hw]
        pts = way_pts(o, wid)
        if len(pts) < 2:
            continue
        name = en_name(t)
        keep_name = bilingual(t) if (cls <= 2 or (cls == 4 and KEEP_PED.search((t.get("name", "") + " " + (name or ""))))) else None
        if keep_name == "|":
            keep_name = None
        if cls == 3 and name is None:
            pass
        groups[(cls, keep_name)].append(LineString(pts))
    out = []
    for (cls, name), lines in groups.items():
        merged = linemerge(shapely.union_all(lines)) if len(lines) > 1 else lines[0]
        for ln in lines_of(merged.intersection(geo.BBOX)):
            ln = ln.simplify(tol, preserve_topology=False)
            for seg in lines_of(ln):
                pts = ring_pts(seg)
                minlen = {3: 12, 4: 35}.get(cls, 4) if not name else 4
                if len(pts) >= 2 and seg.length >= minlen:
                    out.append([cls, pts] + ([name] if name else []))
    out.sort(key=lambda r: (r[0], -len(r[1])))
    return out


def ring_pts(line):
    pts = []
    for x, y in line.coords:
        p = [q(x), q(y)]
        if not pts or pts[-1] != p:
            pts.append(p)
    return pts


# ---------------------------------------------------------------- rail
def rail(o, tol=3.0):
    groups = defaultdict(list)
    for wid, (refs, t) in o.ways.items():
        r = t.get("railway")
        if r not in ("subway", "tram", "rail", "light_rail"):
            continue
        if t.get("tunnel") in ("yes", "culvert") or t.get("service") in ("siding", "yard", "spur") or t.get("disused"):
            continue
        kind = {"subway": "metro", "light_rail": "metro", "tram": "tram", "rail": "train"}[r]
        pts = way_pts(o, wid)
        if len(pts) >= 2:
            groups[kind].append(LineString(pts))
    out = []
    for kind, lines in groups.items():
        merged = linemerge(shapely.union_all(lines)) if len(lines) > 1 else lines[0]
        for ln in lines_of(merged.intersection(geo.BBOX)):
            for seg in lines_of(ln.simplify(tol, preserve_topology=False)):
                pts = ring_pts(seg)
                if len(pts) >= 2 and seg.length >= 10:
                    out.append([kind, pts])
    return out


# ---------------------------------------------------------------- areas
def _is_park(t):
    return (t.get("leisure") in ("park", "garden", "playground", "nature_reserve", "recreation_ground", "common", "pitch") and t.get("leisure") != "pitch") \
        or t.get("landuse") in ("grass", "forest", "meadow", "recreation_ground", "village_green", "orchard", "greenfield") \
        or t.get("natural") in ("wood", "scrub", "grassland", "heath", "fell") \
        or t.get("boundary") == "national_park"


def _is_cem(t):
    return t.get("landuse") == "cemetery" or t.get("amenity") == "grave_yard"


def _is_arch(t):
    return t.get("historic") == "archaeological_site" or (t.get("historic") in ("ruins",) and t.get("area") == "yes" and False)


def _is_water(t):
    return t.get("natural") == "water" or t.get("waterway") == "riverbank" or t.get("landuse") == "reservoir"


def areas(o, tol=2.5):
    buckets = {"park": [], "cem": [], "arch": [], "water": []}
    def handle(g, t):
        for key, fn in (("cem", _is_cem), ("arch", _is_arch), ("water", _is_water), ("park", _is_park)):
            if fn(t):
                buckets[key].append(g)
                break
    used = set()
    for rid, (mem, t) in o.rels.items():
        if t.get("type") in ("multipolygon", "site") or "boundary" in t:
            if not any(f(t) for f in (_is_cem, _is_arch, _is_water, _is_park)):
                continue
            if t.get("type") == "multipolygon" or t.get("type") == "site":
                g = rel_polygon(o, rid)
                if g is not None:
                    handle(g, t)
                    for typ, ref, role in mem:
                        if typ == "way":
                            used.add(ref)
    for wid, (refs, t) in o.ways.items():
        if wid in used or "building" in t:
            continue
        if not any(f(t) for f in (_is_cem, _is_arch, _is_water, _is_park)):
            continue
        g = way_polygon(o, wid)
        if g is not None:
            handle(g, t)
    out = {}
    for k, gs in buckets.items():
        if not gs:
            out[k] = []
            continue
        u = unary_union([g.buffer(0) for g in gs]) if k != "arch" else unary_union([g.buffer(0) for g in gs])
        out[k] = clip_polys(u, tol, min_area=60, hole_min=300)
    return out


def trees(o):
    pts = []
    for nid, t in o.ntags.items():
        if t.get("natural") == "tree":
            x, y = proj(*o.nodes[nid])
            if geo.BB[0] <= x <= geo.BB[2] and geo.BB[1] <= y <= geo.BB[3]:
                pts.append([q(x), q(y)])
    return pts


def stations(o):
    out = []
    for nid, t in o.ntags.items():
        if t.get("railway") == "station" or (t.get("public_transport") == "station" and t.get("station") in ("subway", "light_rail")):
            if t.get("station") not in (None, "subway", "light_rail", "train") and t.get("railway") != "station":
                continue
            x, y = proj(*o.nodes[nid])
            if not (geo.BB[0] <= x <= geo.BB[2] and geo.BB[1] <= y <= geo.BB[3]):
                continue
            out.append({"en": en_name(t) or "", "el": t.get("name", ""), "p": [q(x), q(y)], "lines": [], "_id": nid, "_t": t})
    return out
