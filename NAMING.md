# Naming and addressing

- **Identity** of a city is its Wikidata item (for example `Q1524` for Athens). It never changes. `aliases.json` maps ids and alternate names to paths.
- **Path** is `cities/<cc>/<slug>/` for the recipe and `data/<cc>/<slug>/<extent>/` for built files.
  - `<cc>` is the ISO 3166-1 alpha-2 country code in lower case.
  - `<slug>` is the English name in lower-case ASCII with hyphens (`sao-paulo`, `new-york`). English is used only because a path needs one spelling. Local names are in `catalog.json`.
  - Two cities with the same name in one country both get the ISO 3166-2 subdivision appended (`us/springfield-il`).
  - `<extent>` is `centre` (about 6 x 5 km around a named origin, one file). `old-town` and `urban` are reserved.
- A published slug is never reused for another city. A renamed city gets a new slug and keeps the old one as an alias.
- **A path is an addressing convention, not a statement about sovereignty.** A slice contains whatever lies inside its box. For places where ISO gives no clear answer the path follows who administers the place in practice and the entry is marked `disputed`.
- **Tags** (`coastal`, `island`, `capital`, `grid`, ...) sit beside the hierarchy in `catalog.json`. A city has one path and any number of tags. In this first set the tags were assigned by hand.
- The `el` key inside `city.json` (on districts, stations, hills, landmarks) holds the **local-language name**, whatever the language; the key name is historical. Road names are `"English|local"`.
