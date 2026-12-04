# Data contracts

Two files connect the three parallel workstreams. Producers must emit exactly this;
consumers may rely on it.

## Coordinate system (shared)

- Origin `lat0 = 37.9755`, `lon0 = 23.7348` (Syntagma Square).
- World coordinates are **integer metres**: `x = round((lon - lon0) * mPerLon)` (east
  positive), `y = round((lat0 - lat) * mPerLat)` (**south positive**), `z` = metres up.
- `mPerLat`, `mPerLon` are computed by the pipeline for latitude 37.9755 and written into the
  file; consumers read them from `proj`, never hard-code them.
- A point is `[x, y]`. A polyline or ring is `[[x, y], ...]`. Rings are not closed (first
  point is not repeated). A polygon is `[outerRing, hole1, ...]`.

## `public/data/city.json` (producer 1A, consumer 1C)

```jsonc
{
  "proj": [lat0, lon0, mPerLon, mPerLat],
  "bb": [minX, minY, maxX, maxY],
  "generated_at": "ISO-8601",
  "attribution": "© OpenStreetMap contributors",

  "land": [polygon, ...],              // map extent ground
  "districts": {                       // neighbourhoods used as property groups
    "plaka": { "en": "Plaka", "el": "Πλάκα", "poly": [polygon, ...], "label": [x, y] }
  },
  "water": [polygon, ...],             // may be near-empty for central Athens
  "green": { "park": [polygon, ...], "cem": [polygon, ...], "arch": [polygon, ...] },
                                        // arch = archaeological sites
  "roads": [[cls, polyline, name?], ...],
                                        // cls 0 motorway/trunk, 1 primary, 2 secondary/tertiary,
                                        //     3 residential/local, 4 pedestrian/footway/steps
  "rail": [[kind, polyline], ...],     // kind "metro" (surface sections) | "tram" | "train"
  "stations": [{ "en": "", "el": "", "p": [x, y], "lines": ["M1"] }],
  "buildings": [{ "p": ring, "h": 12, "k": "res" }],
                                        // h metres (from height / building:levels*3.2 / default by k)
                                        // k: res | com | civic | church | ancient | museum | other
  "trees": [[x, y], ...],
  "hills": [{ "id": "acropolis", "en": "", "el": "", "peak": [x, y], "h": 156,
              "base": 70, "contours": [{ "z": 90, "ring": ring }] }],
                                        // z and h are metres above sea level; base is the
                                        // surrounding street level. Contours are simplified
                                        // nested rings, 3 to 6 per hill.
  "landmarks": { "parthenon": { "p": [x, y], "z": 156, "rot": 0, "fp": ring } }
                                        // p = anchor, rot = degrees clockwise from north of the
                                        // long axis, fp = real footprint ring when OSM has one
}
```

Target size under 2.5 MB uncompressed. Simplify geometry (about 1.5 m tolerance for
buildings, 3 m for roads) rather than dropping features.

Landmark ids the pipeline must provide, at minimum: `parthenon`, `erechtheion`,
`propylaea`, `athena_nike`, `herodes_atticus`, `theatre_dionysus`, `acropolis_museum`,
`hephaestus`, `stoa_attalos`, `areopagus`, `pnyx`, `philopappos_monument`,
`socrates_prison`, `tower_of_winds`, `roman_agora`, `hadrians_library`, `monastiraki_sq`,
`kerameikos`, `technopolis`, `omonia_sq`, `polytechnic`, `national_arch_museum`,
`academy`, `university`, `national_library`, `syntagma_sq`, `parliament`,
`national_garden`, `zappeion`, `hadrians_arch`, `olympieion`, `panathenaic_stadium`,
`lycabettus_chapel`, `lycabettus_funicular`, `mitropoli`, `kapnikarea`, `lysicrates`.

## `content/board.json` (producer 1B, consumers 1C for pins, stage 2 for rules)

```jsonc
{
  "version": 1,
  "start": "syntagma",
  "currency": { "en": "drachma", "el": "δραχμή", "symbol": "₯" },
  "groups": [{ "id": "plaka", "en": "", "el": "", "color": "#rrggbb" }],
  "spaces": [
    {
      "id": "socrates_prison",
      "order": 17,                      // position along the circuit, 0 = start
      "kind": "event",                  // start | property | transit | event | card | tax | rest
      "en": "Prison of Socrates", "el": "Φυλακή του Σωκράτη",
      "lat": 37.9689, "lon": 23.7206,
      "landmark": "socrates_prison",    // id from city.json landmarks, when one exists
      "group": null,
      "price": null, "rent": null,      // properties: price, rent ladder
      "effect": { "type": "hold", "turns": 2 },
      "lore": { "en": "", "el": "" },   // 1 to 3 sentences shown on arrival
      "sources": ["https://en.wikipedia.org/wiki/..."]
    }
  ]
}
```

Effects are a closed set so the engine can implement them: `hold` (skip N turns), `pay`,
`collect`, `move_to`, `draw` (deck id), `toll` (pay owner), `choice`. New effect types go in
`docs/game/RULES.md` with exact semantics.

Other content files 1B owns: `content/cards.json` (decks), `docs/game/RULES.md`,
`docs/game/DESIGN.md`.
