# Open Cities

Real city centres as ready-to-use 3D game data. One JSON file per city: buildings with heights,
streets, rail, parks, water, coastline, terrain, districts and named landmarks, in plain metres.
No GIS tools needed.

**Free to use, including commercially. Keep the credit line. If you republish the data, keep it open.**
Details in [LICENSE-DATA.md](LICENSE-DATA.md) and [ATTRIBUTION.md](ATTRIBUTION.md).

Open `index.html` through any static web server (or GitHub Pages) to look at every city in 3D.

## Cities

| City | Path | Tier | Buildings | Heights that are real | Footprints from OSM | Landmarks | File |
|---|---|---|---|---|---|---|---|
| Athens | `gr/athens` | curated | 54,428 | 6 % | 99 % | 37 | 2.8 MB |
| Thessaloniki | `gr/thessaloniki` | reviewed | 26,374 | 10 % | 98 % | 40 | 1.4 MB |
| Rhodes | `gr/rhodes` | reviewed | 8,316 | 4 % | 79 % | 36 | 0.6 MB |
| New York | `us/new-york` | reviewed | 29,239 | 99 % | 100 % | 44 | 2.1 MB |
| San Francisco | `us/san-francisco` | reviewed | 17,211 | 95 % | 100 % | 42 | 1.1 MB |
| São Paulo | `br/sao-paulo` | reviewed | 59,625 | 93 % | 95 % | 40 | 2.9 MB |
| Amsterdam | `nl/amsterdam` | reviewed | 38,891 | 88 % | 100 % | 44 | 2.0 MB |
| Berlin | `de/berlin` | reviewed | 14,433 | 80 % | 97 % | 44 | 1.7 MB |
| Barcelona | `es/barcelona` | reviewed | 26,520 | 73 % | 98 % | 44 | 2.0 MB |
| Paris | `fr/paris` | reviewed | 50,701 | 69 % | 99 % | 50 | 4.3 MB |
| London | `gb/london` | reviewed | 31,823 | 54 % | 99 % | 50 | 2.4 MB |
| Tokyo | `jp/tokyo` | reviewed | 44,692 | 16 % | 99 % | 40 | 2.4 MB |

Each is the city centre, roughly 5 x 5 km. Files are about a third of this size gzipped.
`catalog.json` has the same numbers in machine-readable form.

**Read the "heights that are real" column.** Where it is low, the skyline is an estimate from
neighbouring buildings: plausible, not measured. Every city has a `REVIEW.md` next to its recipe
listing what was checked and what is known to be wrong.

### Tiers

- **reviewed**: the automatic output, plus a landmark list chosen by a reviewer, a visual check and a passing validator. In this first set the reviewer was an AI model (Claude), not a person with local knowledge. See each `REVIEW.md`.
- **curated**: as above, with hand-made districts, hills and landmarks. Athens only.
- **auto**: untouched pipeline output. None published yet.

## Use a city

```js
const city = await (await fetch('data/gr/athens/centre/city.json')).json();

// x east, y south, z up, all in metres from the city's origin
for (const row of city.buildings) {
  const kind = city.bk[row[0]], height = row[1];
  let x = row[2], y = row[3];
  const shape = new THREE.Shape().moveTo(x, -y);
  for (let j = 4; j < row.length; j += 2) { x += row[j]; y += row[j + 1]; shape.lineTo(x, -y); }
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }), material[kind]);
  mesh.rotation.x = -Math.PI / 2;                    // shape plane -> ground plane
  mesh.position.y = groundHeight(city.terrain, row[2], row[3]);
  scene.add(mesh);
}

function groundHeight(t, x, y) {                     // nearest sample of the 30 m elevation grid
  const i = Math.max(0, Math.min(t.w - 1, Math.round((x - t.x0) / t.step)));
  const j = Math.max(0, Math.min(t.h - 1, Math.round((y - t.y0) / t.step)));
  return t.z[j * t.w + i];
}
```

The full format is in [docs/FORMAT.md](docs/FORMAT.md). `index.html` is a complete working example
(about 200 lines, three.js only).

Stable URLs once the repository is public:
`https://raw.githubusercontent.com/<owner>/open-cities/main/data/<cc>/<city>/centre/city.json`

## Ask for a city

[Open a city request](../../issues/new?template=request-a-city.yml) and say what you are building.
Requests with a concrete project are done first.

## Build a city yourself

```bash
pip install -r cityslice/requirements.txt
# add cities/<cc>/<slug>/city.toml (copy an existing one), then:
python3 build_all.py <cc>/<slug>
```

A build reads Overture Maps and the Copernicus elevation model straight from their public
buckets. It takes one to two minutes per city and needs no account or key. Paths and names
follow [NAMING.md](NAMING.md).

## Layout

```
catalog.json            every city, with sizes and quality numbers
aliases.json            Wikidata id and alternate names -> path
cities/<cc>/<slug>/     city.toml (recipe), REVIEW.md, optional overlay.json
data/<cc>/<slug>/centre/  city.json, city.meta.json, preview.jpg
cityslice/              the generator (Python)
index.html, viewer/     3D viewer
```

## Limits

- Not for navigation, surveying or anything safety-related.
- Heights are often estimates. Most buildings have no known use and default to residential.
- Tunnels and underground metro lines are left out. Bridges are drawn on the ground.
- Landmarks are whatever the open sources name. Some famous places are missing because they are not a separately named feature in the source; each `REVIEW.md` lists them.
- Terrain is a 30 m surface model: roofs and tree canopy leak into it in dense areas.
- The Wikidata ids of the non-Greek cities and the project name were not checked against external sources when this set was built.

## Licence

Code: MIT ([LICENSE](LICENSE)). Data: ODbL 1.0 ([LICENSE-DATA.md](LICENSE-DATA.md)).
