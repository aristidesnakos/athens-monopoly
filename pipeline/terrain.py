"""Ground-elevation estimate used for landmark z (hill contours + a few street-level spot heights)."""
import math
from shapely.geometry import Point, Polygon, LinearRing

# Street-level spot heights (m ASL). ESTIMATES from general knowledge of Athens topography, not surveyed.
SPOTS = [
    ("syntagma", 37.9755, 23.7348, 95), ("omonia", 37.9841, 23.7278, 90), ("monastiraki", 37.9763, 23.7255, 70),
    ("thiseio", 37.9755, 23.7187, 68), ("kerameikos", 37.9786, 23.7167, 60), ("gazi", 37.9777, 23.7110, 55),
    ("plaka", 37.9729, 23.7302, 78), ("makrygianni", 37.9690, 23.7305, 80), ("koukaki", 37.9610, 23.7235, 85),
    ("stadium", 37.9684, 23.7412, 75), ("olympieion", 37.9693, 23.7330, 72), ("zappeion", 37.9714, 23.7366, 80),
    ("kolonaki", 37.9790, 23.7425, 125), ("exarcheia", 37.9870, 23.7330, 100), ("pangrati", 37.9685, 23.7445, 100),
    ("mets", 37.9655, 23.7385, 85), ("polytechnic", 37.9945, 23.7315, 95), ("lycabettus_foot", 37.9810, 23.7430, 135),
    ("psyrri", 37.9786, 23.7253, 72), ("neos_kosmos", 37.9575, 23.7295, 90), ("agora", 37.9745, 23.7220, 65),
]


def make(hills_data, proj):
    """hills_data: list of dict(peak, h, contours=[(z, Polygon)]). Returns ground_z(x, y) -> int."""
    spots = [(proj(la, lo), z) for _, la, lo, z in SPOTS]

    def hill_z(x, y):
        p = Point(x, y)
        best = None
        for hd in hills_data:
            rings = hd["rings"]
            k = -1
            for j, (z, poly) in enumerate(rings):
                if poly.contains(p):
                    k = j
            if k < 0:
                continue
            z_k, poly_k = rings[k]
            b = poly_k.exterior.distance(p)
            if k == len(rings) - 1:
                d = p.distance(Point(hd["peak"]))
                t = d / (d + b) if d + b > 0 else 0
                z = hd["h"] - t * (hd["h"] - z_k)
            else:
                z_n, poly_n = rings[k + 1]
                a = poly_n.exterior.distance(p)
                t = b / (a + b) if a + b > 0 else 0
                z = z_k + t * (z_n - z_k)
            if best is None or z > best:
                best = z
        return best

    def ground_z(x, y):
        hz = hill_z(x, y)
        if hz is not None:
            return int(round(hz))
        num = den = 0.0
        for (sx, sy), z in spots:
            d2 = (x - sx) ** 2 + (y - sy) ** 2 + 2500
            w = 1.0 / d2 ** 1.5
            num += w * z
            den += w
        return int(round(num / den))
    return ground_z
