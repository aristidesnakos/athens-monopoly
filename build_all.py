"""Build every city recipe under cities/ into data/, then regenerate catalog.json.

    python3 build_all.py                 # all cities
    python3 build_all.py gr/rhodes       # one or more paths
"""
import glob, gzip, json, os, sys, tomllib

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "cityslice"))
import build as B, preview, overture
import validate as V

BUILD = overture.RELEASE + "-p1"


def build_city(path):
    rec = tomllib.load(open(os.path.join(ROOT, "cities", path, "city.toml"), "rb"))
    lm = rec.get("landmarks", {})
    for ext, e in rec["extents"].items():
        out = os.path.join(ROOT, "data", path, ext)
        city, meta, ranked = B.build(path.replace("/", "-"), tuple(e["bbox"]), out, origin=tuple(e["origin"]),
                                     cache=os.path.join(ROOT, "cache", path.replace("/", "-") + "-" + ext),
                                     landmarks=lm.get("limit", 40), pin=lm.get("pin", ()), drop=lm.get("drop", ()))
        ov = e.get("overlay")
        if ov:                                              # hand-curated layers replace the automatic ones (same frame required)
            o = json.load(open(os.path.join(ROOT, "cities", path, ov)))
            assert o["proj"][:2] == city["proj"][:2] and o["bb"] == city["bb"], "overlay frame differs"
            for k in o["layers"]:
                city[k] = o["layers"][k]
            city["name"] = path.replace("/", "-")
            with open(os.path.join(out, "city.json"), "w") as f:
                json.dump(city, f, ensure_ascii=False, separators=(",", ":"))
            meta["overlay"] = {"file": ov, "layers": list(o["layers"]), "note": o.get("note", "")}
            meta["bytes"] = os.path.getsize(os.path.join(out, "city.json"))
            meta["counts"] = {k: len(v) for k, v in city.items() if isinstance(v, (list, dict))}
            meta["quality"]["landmarks_pinned"], meta["quality"]["landmarks_auto"] = len(city["landmarks"]), 0
        V.base.errors.clear()
        meta["validator"] = "pass" if V.main(os.path.join(out, "city.json")) == 0 else "FAIL"
        meta["bytes_gzip"] = len(gzip.compress(open(os.path.join(out, "city.json"), "rb").read(), 9))
        meta["build"] = BUILD
        with open(os.path.join(out, "city.meta.json"), "w") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        with open(os.path.join(ROOT, "cache", path.replace("/", "-") + "-" + ext, "candidates.json"), "w") as f:
            json.dump(ranked, f, ensure_ascii=False, indent=0)
        preview.main(os.path.join(out, "city.json"))


def catalog():
    cities = []
    for toml in sorted(glob.glob(os.path.join(ROOT, "cities", "*", "*", "city.toml"))):
        path = "/".join(toml.split(os.sep)[-3:-1])
        rec = tomllib.load(open(toml, "rb"))
        entry = {"id": rec["id"], "path": path, "names": {"en": rec["name"], rec["local_lang"]: rec["local_name"]},
                 "alt_names": rec.get("alt_names", []), "country": rec["country"], "continent": rec["continent"],
                 "tier": rec["tier"], "tags": rec.get("tags", []), "extents": {}}
        for ext, e in rec["extents"].items():
            mp = os.path.join(ROOT, "data", path, ext, "city.meta.json")
            if not os.path.exists(mp):
                continue
            m = json.load(open(mp))
            entry["centre"] = e["origin"]
            c = m["counts"]
            entry["extents"][ext] = {
                "profile": "single", "file": "data/%s/%s/city.json" % (path, ext), "preview": "data/%s/%s/preview.jpg" % (path, ext),
                "bbox": e["bbox"], "origin": e["origin"], "origin_name": e.get("origin_name", ""), "frame": "local-equirectangular",
                "km2": m["extent_km2"], "land_km2": m["land_km2"], "bytes": m["bytes"], "bytes_gzip": m["bytes_gzip"],
                "buildings": c["buildings"], "roads": c["roads"], "landmarks": c["landmarks"], "districts": c["districts"],
                "hills": c["hills"], "stations": c["stations"], "trees": c["trees"],
                "quality": dict(m["quality"], validator=m["validator"], issues=rec.get("issues", [])),
                "sources": {"overture": overture.RELEASE, "dem": "Copernicus GLO-30"}, "build": m["build"], "built": m["generated_at"][:10]}
        if entry["extents"]:
            cities.append(entry)
    cat = {"schema": "citycatalog/1", "build": BUILD, "licence": "ODbL-1.0", "attribution": B.ATTRIBUTION, "cities": cities}
    with open(os.path.join(ROOT, "catalog.json"), "w") as f:
        json.dump(cat, f, ensure_ascii=False, indent=1)
    alias = {}
    for c in cities:
        alias[c["id"]] = c["path"]
        for n in list(c["names"].values()) + c["alt_names"]:
            alias[n.lower()] = c["path"]
    with open(os.path.join(ROOT, "aliases.json"), "w") as f:
        json.dump(dict(sorted(alias.items())), f, ensure_ascii=False, indent=1)
    print("catalog:", len(cities), "cities")


if __name__ == "__main__":
    paths = sys.argv[1:] or ["/".join(t.split(os.sep)[-3:-1]) for t in sorted(glob.glob(os.path.join(ROOT, "cities", "*", "*", "city.toml")))]
    for p in paths:
        print("==", p, flush=True)
        build_city(p)
    catalog()
