"""Validate an openslice city.json with the existing contract validator (pipeline/validate.py),
minus the Athens-only required landmark ids, plus checks for the optional keys.

    python3 pipeline/openslice/validate.py public/data/slices/thessaloniki/city.json
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import validate as base


def main(path):
    d = json.load(open(path))
    base.REQUIRED_LANDMARKS = list(d.get("landmarks", {}))        # every landmark present must be well formed
    t = d.get("terrain")
    if t:
        if len(t["z"]) != t["w"] * t["h"]:
            base.err("terrain grid size mismatch")
        if not all(isinstance(v, int) for v in t["z"]):
            base.err("terrain z must be integers")
    for i, poly in enumerate(d.get("sea", [])):
        base.check_poly(poly, d["bb"], "sea[%d]" % i)
    return base.main(path)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
