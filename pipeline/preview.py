"""Plain top-down matplotlib render of public/data/city.json -> public/data/preview.png (sanity check only)."""
import json, os, sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon as MPoly
from matplotlib.collections import PatchCollection, LineCollection

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "public", "data")
KCOL = {"res": "#d9d2c3", "com": "#c9b99a", "civic": "#9db4c9", "church": "#e0a96d", "ancient": "#c46b5a",
        "museum": "#b58fc4", "other": "#cfcfcf"}
PAL = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#46f0f0", "#f032e6", "#bcf60c", "#008080", "#9a6324", "#800000", "#808000", "#000075", "#fabed4", "#ffd8b1", "#aaffc3", "#dcbeff", "#e6beff", "#a9a9a9"]
RCOL = {0: ("#d9602f", 2.2), 1: ("#e49a3b", 1.7), 2: ("#f1d27a", 1.2), 3: ("#ffffff", 0.5), 4: ("#b9a98a", 0.35)}


def polys(ax, plist, fc, ec="none", lw=0, alpha=1, z=1):
    patches = [MPoly(p[0], closed=True) for p in plist]
    ax.add_collection(PatchCollection(patches, fc=fc, ec=ec, lw=lw, alpha=alpha, zorder=z))


def main():
    d = json.load(open(os.path.join(DATA, "city.json")))
    bb = d["bb"]
    fig, ax = plt.subplots(figsize=(16, 14.5), dpi=110)
    ax.set_facecolor("#efe9dc")
    polys(ax, d["green"]["park"], "#c5dba8", z=1)
    polys(ax, d["green"]["cem"], "#b7c9b0", z=1)
    polys(ax, d["green"]["arch"], "#e8c9a0", alpha=0.55, z=1.1)
    polys(ax, d["water"], "#a9cde6", z=1)
    for did, dd in d["districts"].items():
        polys(ax, dd["poly"], PAL[sorted(d["districts"]).index(did) % len(PAL)], ec="#4a2f7a", lw=1.2, alpha=0.22, z=4.5)
        ax.text(dd["label"][0], dd["label"][1], dd["en"], fontsize=8, color="#5a3f86", ha="center", va="center", zorder=9, style="italic", weight="bold")
    for h in d["hills"]:
        for c in h["contours"]:
            r = c["ring"] + [c["ring"][0]]
            ax.plot([p[0] for p in r], [p[1] for p in r], color="#8a5a2b", lw=0.7, zorder=2)
    for cls in (4, 3, 2, 1, 0):
        col, lw = RCOL[cls]
        segs = [r[1] for r in d["roads"] if r[0] == cls]
        ax.add_collection(LineCollection(segs, colors=col, linewidths=lw, zorder=2 + (5 - cls) * 0.1))
    ax.add_collection(LineCollection([r[1] for r in d["rail"]], colors="#444", linewidths=1.0, linestyles="--", zorder=3))
    bks = d["bk"]
    byk = {k: [] for k in bks}
    hmax = max(r[1] for r in d["buildings"])
    for r in d["buildings"]:
        x, y = r[2], r[3]
        pts = [(x, y)]
        for j in range(4, len(r), 2):
            x += r[j]; y += r[j + 1]; pts.append((x, y))
        byk[bks[r[0]]].append((pts, r[1]))
    import matplotlib.colors as mc
    for k, items in byk.items():
        base = mc.to_rgb(KCOL[k])
        cols = []
        for pts, h in items:   # darker = taller, so height variation is visible
            f = 1.08 - 0.5 * min(1.0, h / 30.0)
            cols.append(tuple(min(1, c * f) for c in base))
        ax.add_collection(PatchCollection([MPoly(p, closed=True) for p, _ in items], fc=cols, ec="#8d8472", lw=0.1, zorder=4))
    ax.scatter([t[0] for t in d["trees"]], [t[1] for t in d["trees"]], s=2, c="#3f8a3f", zorder=5)
    for s in d["stations"]:
        ax.plot(*s["p"], marker="s", ms=4, color="#1a5fb4", zorder=6)
    for h in d["hills"]:
        ax.plot(*h["peak"], marker="^", ms=8, color="#7a3b00", zorder=7)
        ax.text(h["peak"][0] + 12, h["peak"][1] - 14, "%s %dm" % (h["en"].split(" (")[0], h["h"]), fontsize=8, color="#7a3b00", zorder=9, weight="bold")
    for lid, l in d["landmarks"].items():
        if l.get("fp"):
            ax.add_patch(MPoly(l["fp"], closed=True, fc="none", ec="#d00000", lw=0.9, zorder=8))
        ax.plot(*l["p"], marker="o", ms=4, color="#d00000", mec="white", mew=0.5, zorder=8)
        ax.text(l["p"][0] + 8, l["p"][1] - 8, lid, fontsize=6.2, color="#800000", zorder=9,
                bbox=dict(boxstyle="round,pad=0.1", fc="white", ec="none", alpha=0.6))
    ax.set_xlim(bb[0], bb[2]); ax.set_ylim(bb[3], bb[1]); ax.set_aspect("equal")
    ax.set_title("city.json preview (x east, y south, metres) - © OpenStreetMap contributors", fontsize=10)
    fig.tight_layout()
    fig.savefig(os.path.join(DATA, "preview.png"))
    print("wrote preview.png")


if __name__ == "__main__":
    main()
