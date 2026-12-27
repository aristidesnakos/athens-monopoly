# `city.json` format (cityslice/0.2)

One file per city extent. Everything is JSON, all coordinates are **integer metres** in a local
frame, so a consumer needs no GIS library.

## Frame

- `proj = [lat0, lon0, mPerLon, mPerLat]`. The origin (0,0) is at `lat0, lon0`.
- `x = (lon - lon0) * mPerLon` (east positive), `y = (lat0 - lat) * mPerLat` (**south positive**), `z` = metres above sea level.
- `bb = [minX, minY, maxX, maxY]` is the extent.
- A point is `[x, y]`. A ring is `[[x, y], ...]`, not closed. A polygon is `[outer, hole, ...]`.
- For three.js style engines (Y up): `X = x, Y = z, Z = y`.

The frame is a flat approximation around the origin. It is accurate to a few metres across a
city centre and should not be stretched beyond about 10 km.

## Keys

```jsonc
{
  "schema": "cityslice/0.2", "name": "gr-rhodes",
  "proj": [lat0, lon0, mPerLon, mPerLat], "bb": [minX, minY, maxX, maxY],
  "generated_at": "ISO-8601", "licence": "ODbL-1.0", "attribution": "…",
  "sources": { "overture_release": "2026-12-16.0", "dem": "Copernicus DEM GLO-30 (DSM)" },

  "land": [polygon],                     // extent minus sea
  "sea": [polygon],                      // empty for inland cities
  "water": [polygon],                    // sea polygons first (sea.length of them), then lakes, rivers, basins
  "green": { "park": [polygon], "cem": [polygon], "arch": [polygon] },   // arch = archaeological sites

  "roads": [[cls, polyline, name?]],     // cls 0 motorway/trunk, 1 primary, 2 secondary/tertiary,
                                         //     3 residential/local, 4 pedestrian/footway/steps
                                         // name "English|local", only on classes 0 to 2
  "rail": [[kind, polyline]],            // "metro" (surface only) | "tram" | "train"
  "stations": [{ "en": "", "el": "", "p": [x, y], "lines": ["M"], "kind": "subway_station" }],

  "bk": ["res", "com", "civic", "church", "ancient", "museum", "other"],
  "buildings": [[kIdx, h, x0, y0, dx1, dy1, dx2, dy2, ...]],
                                         // kIdx indexes bk. h = height in whole metres above the ground.
                                         // Footprint ring is delta-encoded: first vertex absolute,
                                         // each later vertex is an offset from the previous one.
  "trees": [[x, y]],

  "terrain": { "x0": 0, "y0": 0, "step": 30, "w": 0, "h": 0, "z": [int] },
                                         // elevation grid, row-major from (x0, y0), rows go south.
                                         // z[j * w + i] is the height at (x0 + i*step, y0 + j*step). Sea is 0.
  "hills": [{ "id": "", "en": "", "el": "", "peak": [x, y], "h": 156, "base": 70,
              "contours": [{ "z": 90, "ring": ring }] }],     // optional convenience layer, may be empty

  "districts": { "plaka": { "en": "", "el": "", "poly": [polygon], "label": [x, y], "src": "osm" | "derived" } },
  "landmarks": { "white_tower": { "p": [x, y], "z": 3, "rot": 0, "fp": ring, "en": "", "el": "", "wikidata": "Q…" } }
                                         // p = anchor, rot = degrees clockwise from north of the long axis,
                                         // fp = footprint when there is one (may be a large area such as a square)
}
```

`el` holds the local-language name whatever the language (the key name is historical).

## Decoding a building

```js
function footprint(row) {            // -> [[x, y], ...]
  let x = row[2], y = row[3];
  const ring = [[x, y]];
  for (let j = 4; j < row.length; j += 2) { x += row[j]; y += row[j + 1]; ring.push([x, y]); }
  return ring;
}
const kind = city.bk[row[0]], height = row[1];
```

## Where the numbers come from

- **Building height `h`**: the source's measured height; else its floor count x 3.2 m; else an **estimate**. The estimate for homes and commercial buildings is the median floor count of the 8 nearest buildings that do have data within 400 m, moved up or down one floor by a fixed hash of the building id, so it is the same on every build. Other kinds get a kind-specific range. `city.meta.json` gives the share of each per city; in some cities almost every height is an estimate.
- **Building kind**: from the source's class. Most footprints have none and default to `res`.
- **Terrain**: Copernicus GLO-30, a 30 m *surface* model. Roofs and tree canopy leak into it in dense areas, and sharp summits are flattened by several metres.
- **Landmarks**: named features ranked by notability signals, with a reviewer's pins on top in reviewed cities. `city.meta.json` says which are pinned.
- **Districts**: neighbourhood polygons where the source has them (`src: "osm"`), otherwise cells derived from neighbourhood centre points (`src: "derived"`). They do not always cover the whole extent.

## `city.meta.json`

Not needed to render. Holds counts, byte sizes per key, the `quality` block (height and
footprint source shares), landmark scores and signals, provenance of districts and hills, the
build id and the validator result.

## Compatibility

Additive keys may appear in minor versions. Consumers should ignore keys they do not know.
