"""Score an automatic landmark list against the hand-picked Athens landmarks.

    python3 pipeline/openslice/bench_landmarks.py pipeline/openslice/cache/athens   # cache dir of a build.py run on the Athens extent

Both files use the same origin. A hand landmark is matched to the best-ranked candidate within 150 m
whose name shares a word with the hand id (parthenon -> Parthenon) or to the best-ranked candidate
within 40 m, whichever ranks higher. Prints each one's rank and how many of the 37 are in the top 60 / top 100.
"""
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, "..", "..", "public", "data", "city.json")


def main(cache_dir):
    ref = json.load(open(REF))["landmarks"]
    ranked = json.load(open(os.path.join(cache_dir, "landmarks.ranked.json")))
    rows = []
    for lid, lm in ref.items():
        words = [w[:5] for w in lid.split("_") if len(w) >= 4]
        byname = near = None
        for i, c in enumerate(ranked):
            d = math.hypot(c["p"][0] - lm["p"][0], c["p"][1] - lm["p"][1])
            name = c["en"].lower().replace("'", "")
            if byname is None and d <= 150 and any(w in name for w in words):
                byname = (i + 1, c["en"], c["score"])
            if near is None and d <= 40:
                near = (i + 1, c["en"], c["score"])
        best = min((b for b in (byname, near) if b), default=None)
        rows.append((best[0] if best else 10 ** 6, lid, best))
    rows.sort()
    for rank, lid, best in rows:
        print("%5s  %-28s %s" % (best[0] if best else "-", lid, "%s (%.1f)" % best[1:] if best else "not found"))
    n = lambda k: sum(1 for r in rows if r[0] <= k)
    print("\n%d hand landmarks: %d in top 60, %d in top 100, %d among all %d candidates" % (len(rows), n(60), n(100), n(10 ** 5), len(ranked)))


if __name__ == "__main__":
    main(sys.argv[1])
