"""Top-down sanity render of an openslice city.json (works for the Athens city.json too).

    python3 cityslice/preview.py data/gr/thessaloniki/centre/city.json
"""
import json, os, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.colors as mc
from matplotlib.patches import PathPatch
from matplotlib.path import Path
from matplotlib.collections import PatchCollection, LineCollection, PolyCollection

KCOL = {"res": "#d9d2c3", "com": "#c9b99a", "civic": "#9db4c9", "church": "#e0a96d", "ancient": "#c46b5a", "museum": "#b58fc4", "other": "#cfcfcf"}
RCOL = {0: ("#d9602f", 2.2), 1: ("#e49a3b", 1.7), 2: ("#f1d27a", 1.2), 3: ("#ffffff", 0.5), 4: ("#b9a98a", 0.35)}


def patch(poly):
    verts, codes = [], []
    for ring in poly:
        verts += ring + [ring[0]]
        codes += [Path.MOVETO] + [Path.LINETO] * (len(ring) - 1) + [Path.CLOSEPOLY]
    return PathPatch(Path(verts, codes))


def polys(ax, plist, fc, ec="none", lw=0, alpha=1, z=1):
    if plist:
        ax.add_collection(PatchCollection([patch(p) for p in plist], fc=fc, ec=ec, lw=lw, alpha=alpha, zorder=z))


def main(path):
    d = json.load(open(path))
    bb = d["bb"]
    wkm, hkm = (bb[2] - bb[0]) / 1000, (bb[3] - bb[1]) / 1000
    fig, ax = plt.subplots(figsize=(16, 16 * hkm / wkm + 0.5), dpi=120)
    ax.set_facecolor("#a9cde6" if d.get("sea") else "#efe9dc")
    polys(ax, d["land"], "#efe9dc", z=0.5)
    t = d.get("terrain")
    if t:
        z = np.array(t["z"], float).reshape(t["h"], t["w"])
        xs = t["x0"] + np.arange(t["w"]) * t["step"]
        ys = t["y0"] + np.arange(t["h"]) * t["step"]
        gy, gx = np.gradient(z, t["step"])
        shade = np.clip(0.5 + (gx - gy) * 1.2, 0, 1)                  # light from the north-west
        ax.imshow(np.ma.masked_where(z <= 0, shade), extent=(xs[0], xs[-1], ys[-1], ys[0]), cmap="gray", alpha=0.28, zorder=0.8, vmin=0, vmax=1)
        cs = ax.contour(xs, ys, z, levels=np.arange(20, z.max(), 20), colors="#8a5a2b", linewidths=0.45, alpha=0.7, zorder=2)
        ax.clabel(cs, fontsize=5.5, fmt="%d")
    polys(ax, d["green"]["park"], "#c5dba8", z=1)
    polys(ax, d["green"]["cem"], "#b7c9b0", z=1)
    polys(ax, d["green"]["arch"], "#e8c9a0", alpha=0.7, z=1.1)
    polys(ax, d["water"], "#a9cde6", z=1.2)
    cmap = plt.get_cmap("tab20")
    for n, (did, dd) in enumerate(sorted(d["districts"].items())):
        dd = dict(dd, en=dd.get("en") or did)
        polys(ax, dd["poly"], cmap(n % 20), ec="#4a2f7a", lw=1.0, alpha=0.16 if dd.get("src") != "derived" else 0.08, z=4.5)
        ax.text(dd["label"][0], dd["label"][1], dd["en"], fontsize=7, color="#5a3f86", ha="center", va="center", zorder=9, style="italic", weight="bold")
    for h in d["hills"]:
        for c in h["contours"]:
            r = c["ring"] + [c["ring"][0]]
            ax.plot([p[0] for p in r], [p[1] for p in r], color="#7a3b00", lw=1.1, zorder=2.5)
        ax.plot(*h["peak"], marker="^", ms=8, color="#7a3b00", zorder=7)
        ax.text(h["peak"][0] + 14, h["peak"][1] - 14, "%s %dm" % (h["en"], h["h"]), fontsize=8, color="#7a3b00", zorder=9, weight="bold")
    for cls in (4, 3, 2, 1, 0):
        col, lw = RCOL[cls]
        ax.add_collection(LineCollection([r[1] for r in d["roads"] if r[0] == cls], colors=col, linewidths=lw, zorder=2 + (5 - cls) * 0.1))
    ax.add_collection(LineCollection([r[1] for r in d["rail"]], colors="#444", linewidths=1.0, linestyles="--", zorder=3))
    bks = d["bk"]
    byk = {k: ([], []) for k in bks}
    for r in d["buildings"]:
        x, y = r[2], r[3]
        pts = [(x, y)]
        for j in range(4, len(r), 2):
            x += r[j]; y += r[j + 1]; pts.append((x, y))
        f = 1.08 - 0.5 * min(1.0, r[1] / 30.0)                         # darker = taller
        byk[bks[r[0]]][0].append(pts)
        byk[bks[r[0]]][1].append(tuple(min(1, c * f) for c in mc.to_rgb(KCOL[bks[r[0]]])))
    for k, (pp, cols) in byk.items():
        if pp:
            ax.add_collection(PolyCollection(pp, facecolors=cols, edgecolors="#8d8472", linewidths=0.1, zorder=4))
    if d["trees"]:
        ax.scatter([p[0] for p in d["trees"]], [p[1] for p in d["trees"]], s=2, c="#3f8a3f", zorder=5)
    for s in d["stations"]:
        ax.plot(*s["p"], marker="s", ms=5, color="#1a5fb4", mec="white", mew=0.5, zorder=6)
    for lid, l in d["landmarks"].items():
        if l.get("fp"):
            r = l["fp"] + [l["fp"][0]]
            ax.plot([p[0] for p in r], [p[1] for p in r], color="#d00000", lw=0.9, zorder=8)
        ax.plot(*l["p"], marker="o", ms=4, color="#d00000", mec="white", mew=0.5, zorder=8)
        ax.text(l["p"][0] + 8, l["p"][1] - 8, lid, fontsize=6, color="#800000", zorder=9, bbox=dict(boxstyle="round,pad=0.1", fc="white", ec="none", alpha=0.65))
    ax.set_xlim(bb[0], bb[2]); ax.set_ylim(bb[3], bb[1]); ax.set_aspect("equal")
    ax.set_title("%s - city.json preview (x east, y south, metres) - © OpenStreetMap contributors, Overture Maps Foundation; Copernicus DEM" % d.get("name", ""), fontsize=9)
    fig.tight_layout()
    out = os.path.join(os.path.dirname(path), "preview.jpg")
    fig.savefig(out, dpi=75, pil_kwargs={"quality": 82})
    plt.close(fig)
    print("wrote", out)


if __name__ == "__main__":
    main(sys.argv[1])
