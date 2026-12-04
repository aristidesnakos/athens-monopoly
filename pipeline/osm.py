"""Parse and merge cached OSM XML files into one in-memory dataset (deduped by id)."""
import os, pickle
import xml.etree.ElementTree as ET

import fetch

PKL = os.path.join(fetch.CACHE, "merged.pkl")


class OSM:
    def __init__(self):
        self.nodes = {}       # id -> (lat, lon)
        self.ntags = {}       # id -> tags (only tagged nodes)
        self.ways = {}        # id -> (refs, tags)
        self.rels = {}        # id -> (members[(type, ref, role)], tags)

    def add_file(self, path):
        for _, el in ET.iterparse(path):
            t = el.tag
            if t == "node":
                i = int(el.get("id"))
                if i not in self.nodes:
                    self.nodes[i] = (float(el.get("lat")), float(el.get("lon")))
                    tags = {c.get("k"): c.get("v") for c in el if c.tag == "tag"}
                    if tags:
                        self.ntags[i] = tags
                el.clear()
            elif t == "way":
                i = int(el.get("id"))
                if i not in self.ways:
                    refs = [int(c.get("ref")) for c in el if c.tag == "nd"]
                    tags = {c.get("k"): c.get("v") for c in el if c.tag == "tag"}
                    self.ways[i] = (refs, tags)
                el.clear()
            elif t == "relation":
                i = int(el.get("id"))
                if i not in self.rels:
                    mem = [(c.get("type"), int(c.get("ref")), c.get("role")) for c in el if c.tag == "member"]
                    tags = {c.get("k"): c.get("v") for c in el if c.tag == "tag"}
                    self.rels[i] = (mem, tags)
                el.clear()


def load(force=False):
    files = fetch.cached_files()
    if not force and os.path.exists(PKL) and os.path.getmtime(PKL) >= max(os.path.getmtime(f) for f in files):
        with open(PKL, "rb") as f:
            return pickle.load(f)
    o = OSM()
    for f in files:
        o.add_file(f)
    with open(PKL, "wb") as f:
        pickle.dump(o, f, protocol=4)
    return o


if __name__ == "__main__":
    o = load(True)
    print(len(o.nodes), len(o.ways), len(o.rels))
