# Open city slices as a public catalogue: business case and catalogue structure

Written 2026-12-27. Follows `docs/OPEN_PIPELINE.md`. Research and assessment only: no repository
was created and no pipeline code was changed.

> **Update, 2026-12-28.** The repository now exists: **https://github.com/aristidesnakos/open-cities**
> (public). It holds 12 city centres under the scheme proposed in section 2 (Athens curated; Thessaloniki,
> Rhodes, New York, San Francisco, São Paulo, Amsterdam, Berlin, Barcelona, Paris, London and Tokyo
> reviewed), with `catalog.json`, `aliases.json`, `NAMING.md`, the ODbL data licence, the attribution file,
> a viewer, a city-request issue form and the pipeline as `cityslice/`. Its README and `catalog.json` are
> the current source for city lists, sizes and quality numbers; this document is the reasoning behind it
> and is kept as written. Of the next steps in section 3, the first two are done there and the
> four-week demand test remains. "Reviewed" in that repository means reviewed by an AI model, not by a
> person with local knowledge (stated in its README).

## Verdict

**Do a smaller version.** As a business this does not work: the data must stay ODbL so nothing
can be sold exclusively, hosting static files costs almost nothing so nobody will pay for it, and
the audience (people who want a real city as a game level and prefer a ready-made file to a 3D
tiles SDK or a Blender add-on) is a few thousand curious people a year and probably tens to low
hundreds of actual builders. As an open project that makes the owner's own games more credible
and easier to find, it is cheap and reasonable: 12 well-checked cities, one viewer page and a
"request a city" form cost about two weeks and under 5 euros a month. The idea "users only give
credit to us" is not available: users must credit OpenStreetMap, Overture and Copernicus, and
the data must be offered under ODbL; the project can add its own name to that credit line, not
replace it. The one thing that would change this assessment is evidence of demand, so the plan
below is a four-week test with numbers that decide whether to go from 12 cities to 50. Do not
build 500 or 5,000 before that: the build is easy, the checking is not, and a large catalogue of
unchecked cities with guessed heights and wrong landmarks would harm the project's reputation
more than a small good one would help it.

What is measured, what is sourced, and what is my estimate is labelled throughout. Nothing here
is legal advice.

---

## 1. Business case

### 1.1 What was measured for this document

To check whether the pipeline's weaknesses in Greece hold elsewhere, I queried Overture release
`2026-12-16.0` for a box of roughly 6 x 5 km in ten world city centres, using
`pipeline/openslice/overture.py` (buildings only).

| City centre | Buildings | Has `height` or `num_floors` | Footprints from OSM | Rest (Google / Microsoft ML) | Has a name |
|---|---|---|---|---|---|
| New York (Lower/Midtown) | 24,409 | **98.8 %** | 99.4 % | 0.6 % | 5.9 % |
| São Paulo | 66,708 | **92.7 %** | 94.8 % | 5.2 % | 5.4 % |
| Paris | 40,534 | **65.9 %** | 99.3 % | 0.7 % | 5.7 % |
| London | 37,178 | **53.1 %** | 98.6 % | 1.4 % | 21.5 % |
| Tokyo | 48,489 | 16.0 % | 98.4 % | 1.6 % | 11.2 % |
| Lagos | 30,800 | 6.6 % | 60.9 % | 39.1 % | 0.2 % |
| Mexico City | 47,708 | 2.9 % | 60.7 % | 39.3 % | 2.6 % |
| Jakarta | 82,022 | 2.4 % | 89.5 % | 10.5 % | 2.4 % |
| Mumbai | 13,891 | 2.4 % | 31.0 % | 69.0 % | 5.8 % |
| Cairo | 33,663 | 0.7 % | 30.3 % | 69.7 % | 1.2 % |
| *Thessaloniki (from the earlier doc)* | 26,566 | 9.7 % | 98 % | 2 % | |

Three things follow.

- **"Heights are 90 % guessed" is true for Greece, not for the world.** New York, São Paulo, Paris and London have real height or floor data for most buildings. Height quality is a per-city property and the catalogue must state it per city.
- **Outside well-mapped cities the footprints are mostly machine-traced** (Cairo, Mumbai: about 70 %). Those have no names, no classes and no heights, so landmarks, building kinds and the neighbour-based height estimate (which needs tagged neighbours) all get worse together. I did not build or look at slices for these cities; this is inferred from the counts.
- **Build time is not a constraint.** The first query took 30 s (reading file metadata); the next nine took 2 to 4 s each because the dataset handle was reused. A batch that keeps the handle open builds a city in seconds, not the 75 s reported for one-off runs.

Not measured: how the generated slices look for any non-Greek city, landmark quality outside
Greece, sizes for cities other than the three existing slices.

### 1.2 Who needs this, and how many

All counts below are **my estimates** unless a source is given. I found no market data for
"real-city level data for games"; the web search returned nothing usable on it.

| Audience | What they need | What they use today | Fit | Realistic size (estimate) |
|---|---|---|---|---|
| Indie / web game developers (Three.js, Godot, Babylon, Unity) who want a real city | Buildings, roads, terrain in one small file, metric coordinates, no API key | blosm in Blender then export; Cesium for Unity/Unreal; own Overpass scripts | **Good.** This is the audience the format was made for | Hundreds to low thousands who would try it in a year; tens who ship something |
| Game jams | Something that loads in five minutes | Procedural cities, asset packs | Good for a "real places" theme, otherwise irrelevant. Jams are big (GMTK 2025 had about 9,500 entries, [itch.io](https://itch.io/jam/gmtk-2025/entries)) but almost none need a real city | A handful of entries per jam at most |
| Educators (geography, programming, urbanism) | A real place students recognise, no GIS stack | Google Earth, QGIS, Minecraft-style tools | Moderate. They want their own town, not the top-50 world cities, so they need the tool more than the catalogue | Dozens |
| Civic tech, tourism visualisations | Their city, current, with correct landmarks | Mapbox/MapLibre 3D, Cesium, city-supplied CityGML where it exists | Moderate, and they care about accuracy the pipeline does not have | Dozens; a few could pay for custom work |
| Simulation / urban researchers | Routable road graph, measured heights, standard formats | OSMnx, SUMO, CityGML/CityJSON, 3DBAG, PLATEAU, Overture directly | **Poor.** Guessed heights and polyline roads without topology are not research inputs; they already have better tools | Near zero as users |
| AI / agent-simulation builders | A walkable graph, points of interest with categories, a small world that fits in memory | OSMnx, custom Overpass, synthetic towns | Possible but not with today's format: roads are polylines without a node graph, and places are reduced to landmarks | Unknown; worth one experiment because it is the only audience currently growing |

Honest reading: the direct audience is small, and it is the same audience the owner is in. The
strongest evidence that the need is real is that two games already consume the format. The
strongest evidence that it is small is the comparison in 1.3: tools that serve it have existed
for years and none became large.

### 1.3 Alternatives

Status and prices come from web search snippets in this session, not from reading the pages
directly; re-check before quoting them.

| Alternative | What it gives | Cost / terms | Why someone would still want slices |
|---|---|---|---|
| **Overture Maps** itself | The same source data as GeoParquet, monthly | Free; ODbL for buildings, transportation, base, divisions | Needs a parquet stack and geometry code. But see the note under the table |
| **blosm** (Blender-OSM) | Import OSM buildings, terrain, Google 3D tiles into Blender | Free base version; paid premium on Gumroad (the OSM wiki lists $17.80; current price not confirmed) [wiki](https://wiki.openstreetmap.org/wiki/Blender-osm) | Produces meshes via Blender, manual per city. The closest product to this idea, and proof that some people pay small sums for it |
| **OSM2World** | OSM to detailed 3D models (glTF, OBJ, 3D Tiles), LGPL | Free | Heavy Java tool, mesh output, no game semantics |
| **osm2city** | Scenery for FlightGear | Free | Tied to one simulator |
| **streets.gl** | Attractive real-time 3D OSM renderer in the browser, MIT | Free. Roughly 700 to 850 GitHub stars in cached snapshots; last push found was September 2024 and its data was reported stuck in 2023 until a volunteer re-hosted it [repo](https://github.com/strandedkitty/streets-gl), [forum](https://community.openstreetmap.org/t/streets-gl-a-new-3d-renderer-for-osm/98594) | A renderer, not data you can build a game on. Also a warning: a polished solo project in this exact niche reached under a thousand stars and stalled when its tile updates needed money |
| **Cesium OSM Buildings** / Cesium for Unreal, Unity | Global 3D buildings as 3D Tiles, streamed | Cesium ion: free Community tier for evaluation and unfunded work, Commercial from $149 per month [pricing](https://cesium.com/pricing/) | Needs an account, a streaming SDK and a network connection; globe-scale coordinates. Far better if you want the whole planet |
| **Google Photorealistic 3D Tiles** | Photo-textured meshes of real cities | About $6 per 1,000 root tile requests after a free quota [billing](https://developers.google.com/maps/documentation/tile/usage-and-billing). The policy forbids caching, offline use and deriving geometry from the tiles [policies](https://developers.google.com/maps/documentation/tile/policies) | Looks far better than anything extruded. Cannot be shipped inside a game, modified, or used for collision data you keep. For a game this is a legal and architectural dead end, which is a real opening |
| **Mapbox / MapLibre 3D** | Extruded buildings on a web map | Mapbox: free up to about 50,000 web map loads a month, then paid (secondary sources); MapLibre is free with your own tiles | A map with 3D buildings, not a game world; Mapbox terms restrict extraction |
| **ArcGIS Maps SDK for Unreal / Unity** | Enterprise GIS data in game engines | Commercial licensing (not checked) | Enterprise audience, not hobbyists |
| **Open city models**: 3DBAG (Netherlands), PLATEAU (Japan, about 250 cities, CC BY 4.0 / ODbL per the OSM wiki [link](https://wiki.openstreetmap.org/wiki/MLIT_PLATEAU)), national CityGML sets | Measured heights and roof shapes, sometimes textures | Free, per-country licences | Much better data where they exist; each has its own format and covers one country |
| **GlobalBuildingAtlas** (TU Munich, 2025) | 2.75 billion footprints, predicted heights for 97 % of them [paper](https://essd.copernicus.org/articles/17/6647/2025/) | Free; a mirror's README says the LoD1 part is **CC BY-NC 4.0** [link](https://huggingface.co/datasets/vitrobot/GBA.LoD1/blob/main/README.md) (not confirmed on the primary record) | Research dataset, very large files. If the NC licence is right it cannot be merged into an ODbL release |

**The competitor that is not in the brief: doing it yourself with an AI coding assistant.**
`overturemaps download --bbox ...` plus an afternoon of prompted code now gets a developer most
of the way to an extruded city. The prototype here is about 600 lines. That is the real
substitute, and it gets cheaper every year.

**The real differentiator** is the combination, not any one part: a small file, already in local
metres, with terrain, sea, districts, landmarks and building kinds, that needs no account, no SDK
and no network at runtime, and that may legally be bundled, modified and shipped. Google's tiles
fail the last point, Cesium and Mapbox fail the "no account, no SDK" point, blosm and OSM2World
fail "small and ready".

**Is it durable?** Technically no. Everything is public data and simple code; anyone can
reproduce it in a week, and Overture or Cesium could ship a "download city as glTF/JSON" button
whenever they like. What can last is being the place people already link to: a stable catalogue
with stable URLs, honest quality labels, hand-checked landmarks for the cities people care
about, and working examples. That is a reputation asset, not a moat.

### 1.4 Ways it could pay back

| Route | Plausible for a solo maker? | Realistic size (estimate) | Notes |
|---|---|---|---|
| Portfolio and reputation | **Yes, the main return** | Not money. A credible open project in geodata and web 3D, useful for consulting and job conversations | Works even with 12 cities |
| Showcase that sends people to the owner's games | **Yes** | The games become the reference implementations; every viewer page links to them. Size depends on the games, not on the catalogue | The cheapest marketing the games will get; also the reverse, the games are the proof the data works |
| Sponsorship (GitHub Sponsors, Open Collective) | Marginal | 0 to 200 euros a month | OpenFreeMap, with a much wider audience (free map tiles for any website) and a strong launch, reported about $105 a month in sponsorship against $175 in server cost after its first month [post](https://blog.hyperknot.com/p/first-month-of-openfreemap). Protomaps has about 64 sponsors after several years and says the money covers infrastructure, not salary [sponsors](https://github.com/sponsors/protomaps) |
| Hosted API or CDN tier | **No** | About zero | The files are static and tiny. Free object storage and free CDNs make self-hosting trivial, and ODbL lets anyone mirror everything |
| Paid premium cities (checked landmarks, real heights) | **No, as a product** | About zero | ODbL: the first buyer may republish the city for free, and the project must offer it under ODbL anyway. "Real heights" also mostly means data the project does not have |
| "Sponsor a city": someone pays for the curation work, the result is released to everyone | Yes, small | 150 to 500 euros per city, a few a year | Sells labour, not exclusivity, so it fits ODbL. Needs traffic first |
| Custom slices and integration work for a client (tourism board, municipality, studio prototype) | Yes, occasional | 1,000 to 10,000 euros per job, rare | This is consulting. The catalogue is the brochure |
| Extras that are not ODbL data: hand-made landmark meshes, texture sets, an engine plug-in, a paid course | Possible | Small, uncertain | These are the project's own works and can be sold. Each is a separate product to build |
| Grants | Possible, one-off | 5,000 to 50,000 euros if won | NLnet funded Protomaps, so there is precedent [post](https://protomaps.com/blog/nlnet-grant/). The NGI Zero Commons Fund closed its last call on 1 June 2026; NLnet states grants of 5,000 to 50,000 euros continue under a successor programme, but I could not confirm the current call or deadline [NLnet](https://www.nlnet.nl/commonsfund). An application is strongest with a working repository and users, which is another reason to run the small test first |

Summary: reputation, the games showcase, occasional custom work and one grant attempt are
realistic. Recurring revenue from the data itself is not.

### 1.5 Costs

**Storage and transfer.** Measured sizes: Athens 2.64 MB (818 KB gzip), Thessaloniki 1.44 MB
(474 KB), Rodos 0.55 MB (178 KB). I assume an average centre slice of 1.5 MB raw and 0.5 MB
gzipped, and a full urban area of 6 MB gzipped (the earlier doc estimates 3 to 12 MB).

| | 50 cities | 500 cities | 5,000 cities |
|---|---|---|---|
| Centre slices, gzipped | 25 MB | 250 MB | 2.5 GB |
| Centre slices, raw JSON | 75 MB | 750 MB | 7.5 GB |
| Plus a full urban extent for every city, gzipped | 0.3 GB | 3 GB | 30 GB |
| Twelve monthly builds kept, centres only, gzipped | 0.3 GB | 3 GB | 30 GB |
| Storage cost on Cloudflare R2 at $0.015 per GB-month, first 10 GB free | 0 | 0 | about $1 a month |
| Transfer cost on R2 | 0 | 0 | 0 |

Sources: R2 pricing [link](https://developers.cloudflare.com/r2/pricing/). GitHub Pages allows a
1 GB site and about 100 GB a month of transfer (soft limits)
[link](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits),
which covers 50 cities comfortably: 100 GB is 200,000 slice downloads. jsDelivr refuses files
over 20 MB and packages over 50 MB from GitHub, so it works for single centre slices only.

Two practical points the numbers hide:

- **Do not keep built data in git beyond the first few dozen cities.** Monthly rebuilds of 500 cities add about 3 GB of history a year. Git holds the recipes and the catalogue; built files go to release assets or object storage.
- The preview PNGs are currently 2 to 5 MB each, larger than the data. Convert them to WebP or JPEG.

**Build compute.** Seconds per city in a batch (1.1). Even 5,000 cities is hours on one machine,
and GitHub Actions is free for public repositories (from memory, not re-checked). Compute is not
a cost.

**Human time is the cost.** My estimates:

| Tier | Work per city | 50 cities | 500 cities | 5,000 cities |
|---|---|---|---|---|
| auto (validator passes, nobody looked) | about 2 minutes to pick the box and glance at the preview | 2 hours | 2 days | 3 to 4 weeks; in practice fully automatic and unseen |
| reviewed (extent and origin chosen by hand, top 20 landmarks checked and pinned, coast and obvious errors checked) | 30 to 45 minutes | 4 to 5 days | 6 to 9 weeks full time | not feasible alone |
| curated (Athens level: named districts, all landmarks pinned, height zones) | 1 to 2 days | 2 to 4 months | no | no |

**Maintenance and support (estimate).** Overture changes its schema now and then (all ids
changed in June 2025 when it moved to UUIDs
[release notes](https://docs.overturemaps.org/blog/2025/06/25/release-notes/)); expect a few
hours of fixes every few months. With modest use, 1 to 3 hours a week of issues, most of them
"my city please" and "this building is wrong". The second kind is an upstream data problem with
a useful answer: fix it in OpenStreetMap and it appears in a later build.

Monthly rebuilds also change data under people's games (building order, counts, landmark lists).
Publish every build under an immutable version and make "latest" something a user opts into.

### 1.6 Licensing: what "just give us credit" can and cannot mean

The sources checked here are the Overture attribution page and FAQ as summarised by search
[attribution](https://docs.overturemaps.org/attribution), the OSM Foundation's guidelines
[produced work](https://osmfoundation.org/wiki/Community_Guidelines/Produced_Work_-_Guideline),
[legal FAQ](https://osmfoundation.org/wiki/Licence_and_Legal_FAQ), and the Copernicus DEM licence
[PDF](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf).
I read search summaries, not the full texts.

**Fixed by the sources**

- The slices are a derivative database of OpenStreetMap (through Overture's buildings, transportation, base and divisions themes, all ODbL). Published slices **must be offered under ODbL 1.0**. The project cannot relicense them as "credit us only", CC BY, or public domain.
- ODbL allows charging money but not exclusivity: every recipient gets the same ODbL rights, including the right to republish.
- The Copernicus DEM licence requires its notice on adapted data and a no-liability disclaimer in the project's legal notice.

**What someone using a slice must do**

| Situation | Obligation |
|---|---|
| They publish a game, video, image or app made with a slice (a "produced work") | A notice that a player can reasonably find (credits screen, about page, store description) saying the map data comes from OpenStreetMap under ODbL. Recommended text: "Map data © OpenStreetMap contributors (ODbL), Overture Maps Foundation. Terrain produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. City slice by *project name*." Their code, art and game stay under whatever licence they like |
| They redistribute a slice, changed or not (including a web game that serves a modified `city.json` to browsers) | That file stays under ODbL, with the notices kept, and without technical locks unless an unlocked copy is also offered |
| They changed the data and publish only a produced work from it | On request they must provide the changed database or a description of the changes |
| They use it privately or inside a team | Nothing |

**What the project owns and can ask credit for**

- The **code** (MIT or Apache-2.0): its own licence, its own credit.
- The **format and schema**, the **catalogue**, the **name and logo**.
- Its **own additions inside the data**: estimated heights, landmark selection and ranking, district shapes, curation. These are part of the ODbL database, and ODbL is an attribution licence that requires downstream users to keep the notices they received. So the project can put its own name in the attribution string next to OSM, Overture and Copernicus, and redistributors must keep it. My reading, not verified with a lawyer: for produced works the firm requirement is to credit the database source; asking for the project name there is a reasonable request that most people will follow, not something to enforce.

So the accurate slogan is: **"Free to use, including commercially. Keep the credit line (OpenStreetMap, Overture, Copernicus, us). If you republish the data, keep it open."**

**Not verified**

- Overture's own wording on OSM attribution is inconsistent between its attribution page and FAQ according to an OSM community post [link](https://www.openstreetmap.org/user/jacobwhall/diary/406979). Crediting both is safe either way.
- In the Tokyo sample 554 footprints come from a source labelled only `doi:10.5281/zenodo.8174931`. Overture says it checks licence compatibility before merging a source; I did not check this one. The pipeline should record every distinct source label per slice and list them in `ATTRIBUTION.md`.
- Google Open Buildings footprints (large shares in Cairo, Mumbai, Lagos, Mexico City) are, from memory, dual-licensed CC BY 4.0 and ODbL; not re-checked.
- Whether Overture's `places` licence (CDLA-Permissive-2.0) adds any notice requirement when place names end up in the landmark list.

### 1.7 Risks

| Risk | Likelihood | Effect | What limits it |
|---|---|---|---|
| Someone larger ships the same thing (Overture "export for games", Cesium offline bundles, a Mapbox or Epic sample) | Medium over two years | The catalogue loses its reason to exist; the code and the games are unaffected | Keep the investment small; value the project by what it does for the games |
| DIY with AI assistants makes prebuilt slices unnecessary | High, already happening | Fewer users for the data, more for the tool and format | Lead with the tool (`cityslice build --bbox`) and treat the catalogue as examples of it |
| Data quality outside well-mapped cities | **Certain** (table in 1.1) | Cairo- or Mumbai-type slices will have anonymous footprints, flat guessed heights and poor landmarks | Quality fields in the catalogue; a quality gate for the "reviewed" tier; be open that some famous cities are weak |
| Heights mostly estimated | Certain in most of the world, not in the cities with good tagging | Skylines look wrong exactly where people know them best | Publish the measured share per city; pick first cities where it is high; test an open height source (Google's Open Buildings 2.5D layer is a candidate; licence and coverage not checked) |
| Weak automatic landmark ranking | Certain today (Parthenon ranked 67th) | The first thing a visitor checks is wrong | Do the OSM-tag and Wikidata join from the earlier doc before launch; pin the top landmarks by hand in reviewed cities |
| Maintenance drag | High if the catalogue is large | A stale catalogue looks abandoned, as streets.gl did | Small catalogue, automated monthly build, immutable versions so old builds stay valid |
| Legal exposure | Low | Attribution complaints; disputes over how a territory is filed; mapping restrictions in some countries (mainland China regulates map data; I did not research this) | Correct notices from day one; a written naming policy (2.3); leave out jurisdictions with mapping restrictions until someone has checked |
| Name collision or trademark for the project name | Unknown | Rename after launch | Check GitHub, PyPI, npm and trademark registers first (could not be done from this environment) |

### 1.8 Recommendation and the cheapest test

**Recommendation: a smaller version, as a four-week test.** Treat it as an open tool with a
small, good catalogue that supports the owner's games. Decide on 50 cities only from the result.

Weeks 1 and 2, build:

1. Do the landmark fix from `OPEN_PIPELINE.md` step 1 (join OSM tags and Wikidata sitelinks). Without it every demo shows the weakest part first.
2. New public repository with the layout in section 2, the ODbL data licence and the attribution file.
3. **Twelve cities**, all at "reviewed" tier, chosen for data quality and recognisability: Athens, Thessaloniki, Rhodes (exist), plus for example New York, Paris, London, São Paulo (good height data, measured above), Tokyo, and four from Amsterdam, Barcelona, Rome, Berlin, San Francisco, Istanbul after a quality probe. About 6 to 8 hours of checking in total.
4. One static page: pick a city, see it in 3D in the browser, copy a 20-line Three.js loading snippet, download the file. Link to both games as examples.
5. A "request a city" issue form (city, what you are building, engine). The second field is the market research.
6. Count downloads per city from the host's logs, excluding the viewer page itself.

Weeks 3 and 4, show it once in each place and measure: Show HN, r/threejs, r/godot, r/gamedev,
the Three.js forum, the OpenStreetMap community forum and weeklyOSM, the Overture community
channel.

Signals after 30 days (thresholds are my judgement, set against streets.gl's roughly 700 to 850
stars as the ceiling for this niche):

| Signal | Stop adding cities | Go to 50 |
|---|---|---|
| GitHub stars | under 100 | 300 or more |
| City requests from strangers, with a stated use | under 5 | 15 or more |
| Direct slice downloads (not via the viewer) | under 200 | 1,000 or more |
| Something built by someone else (a repository, a jam entry, a demo that loads a slice) | none | 2 or more. This matters most; one real external game outweighs the other three |
| Any offer of money (sponsor, paid city request) | none | any |

If the result is "stop", nothing is lost: the tool, the format, twelve good cities and the
landmark fix all serve the two games anyway. If it is "go", build 50 at reviewed tier over the
next two months and write the grant application with the numbers in hand. Consider 500 only if
other people start doing the reviewing, because one person cannot.

---

## 2. Catalogue structure

### 2.1 Options for addressing a city

| Scheme | For | Against |
|---|---|---|
| `continent/country/city` | Browsable | Continents are ambiguous (Istanbul, Russia, Egypt, Caribbean) and add a path level that carries no information. Use as a facet |
| ISO 3166-1 country + ISO 3166-2 region + slug, always | Settles nearly all name collisions | Nobody knows that Attica is `GR-I`; region codes change when countries reorganise (France in 2016); long URLs for the 95 % of cities that need no disambiguation |
| Wikidata QID as the key (`Q1524`) | Stable, language-neutral, survives renames, CC0, gives names in every language, population, country, capital and heritage status. Overture's divisions carry it | Unreadable in a path; a city can have several items (Athens the city is `Q1524`, the Municipality of Athens is `Q1224979`), so a rule is needed |
| GeoNames id | Stable, good population and alternate names, CC BY 4.0 | Same readability problem; coverage of alternative names is weaker than Wikidata; one more attribution |
| Overture division id (GERS) | Already in the source data; has a stability commitment and a registry [docs](https://docs.overturemaps.org/gers/stability) | Every id changed once already (June 2025); stability is described as an aim; ties the catalogue's identity to one supplier |

No single one works alone. Readable paths need a slug; stability needs an id that is not a name.

### 2.2 Recommended scheme

**Identity: the Wikidata QID of the city as a human settlement** (the item a Wikipedia article
about "the city" points to, not the municipality or the metropolitan area). It never changes and
is never shown in a path. GeoNames id and Overture division id are stored as cross-references.

**Address: `cities/<cc>/<slug>/<extent>/`**

- `<cc>`: ISO 3166-1 alpha-2, lower case.
- `<slug>`: the Wikidata English label, lower-cased, accents and non-Latin characters transliterated to ASCII, spaces and punctuation to hyphens: `sao-paulo`, `xian`, `s-hertogenbosch`. English is used only because a path needs one spelling; every other name lives in the catalogue.
- **Collisions inside one country** get the ISO 3166-2 subdivision appended to *every* colliding city: `us/springfield-il`, `us/springfield-mo`, `us/alexandria-va`. To avoid renaming later, decide this once against a fixed candidate list (for example all GeoNames places above 15,000 people) rather than as cities are added. Different countries need nothing: `eg/alexandria`, `ly/tripoli`, `lb/tripoli`, `gr/tripoli`.
- `<extent>`: `centre` (default), `old-town`, `urban`, or any other lower-case name. See 2.3.
- A slug, once published, is never reused for another city. If a city is renamed, the new slug is added and the old one stays as an alias.

**Repository layout.** Git holds recipes and the index; built data lives outside git.

```
open-cities/                         (working name; check for collisions)
  README.md  LICENSE  LICENSE-DATA.md (ODbL 1.0)  ATTRIBUTION.md  NAMING.md
  catalog.json                       generated index of every city and extent
  catalog.schema.json
  aliases.json                       old slug -> current path, QID -> path, alternate names -> path
  cities/
    gr/athens/city.toml              recipe: qid, extents (bbox, origin), tier, tags
    gr/athens/overrides.toml         pinned landmarks, district names, height zones (reviewed / curated)
    gr/athens/REVIEW.md              who checked what, against which build
    gr/thessaloniki/city.toml
    gr/rhodes/city.toml
    us/springfield-il/city.toml
  facets/                            generated lists: coastal.json, capital.json, island.json, ...
  viewer/                            the demo page

data host (release assets, Pages, or object storage)
  /v/<build>/gr/athens/centre/city.json    plus city.meta.json, preview.webp
  /v/<build>/gr/athens/urban/manifest.json  plus places.json, overview.json, tiles/<E>_<N>.json
  /latest/...                              redirects to the newest build
  /id/Q1524                                redirects to gr/athens
```

`<build>` is the Overture release plus a pipeline revision, for example `2026-12-16.0-p3`. A
versioned URL never changes content.

**`catalog.json`**, one entry per city, with the three existing slices. Values marked (m) are
measured in this repository or read from Overture's divisions data in this session; the rest are
placeholders to fill.

```json
{
  "schema": "citycatalog/1",
  "build": "2026-12-16.0-p1",
  "licence": "ODbL-1.0",
  "attribution": "© OpenStreetMap contributors, Overture Maps Foundation; produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved",
  "cities": [
    {
      "id": "Q1524",
      "path": "gr/athens",
      "names": { "en": "Athens", "el": "Αθήνα", "de": "Athen", "fr": "Athènes" },
      "alt_names": ["Athina", "Athinai"],
      "country": "GR", "region": "GR-I", "continent": "EU", "un_region": "Southern Europe",
      "centre": [37.9755, 23.7348],
      "population": 3090508, "population_scope": "urban area", "population_band": "1m-5m",
      "xref": { "geonames": null, "overture_division": "adfbf49a-2781-4b77-8f02-b8ba400d50c6",
                "admin_qid": "Q1224979" },
      "tier": "curated",
      "tags": ["capital", "hilly", "ancient-site", "unesco-site", "metro"],
      "extents": {
        "centre": {
          "profile": "single", "file": "gr/athens/centre/city.json",
          "bbox": [23.7020, 37.9520, 23.7640, 37.9960], "km2": 29.7, "land_km2": 29.7,
          "frame": "local-equirectangular", "origin": [37.9755, 23.7348],
          "bytes": 2644269, "bytes_gzip": 818007,
          "buildings": 53600, "roads": 10289, "landmarks": 37, "districts": 19,
          "quality": {
            "heights_measured": 0.027, "heights_from_floors": 0.031, "heights_estimated": 0.931,
            "footprints_osm": null, "footprints_ml": null,
            "landmarks": { "method": "pinned", "reviewed": true },
            "districts": "hand-seeded, snapped to roads",
            "terrain": "hand-built hills (no DEM grid)", "validator": "pass", "issues": []
          },
          "sources": { "osm": "OSM API extract, 2026-12", "overture": null, "dem": null },
          "built": "2026-12-04"
        }
      }
    },
    {
      "id": "Q17151",
      "path": "gr/thessaloniki",
      "names": { "en": "Thessaloniki", "el": "Θεσσαλονίκη", "tr": "Selanik" },
      "alt_names": ["Salonica", "Saloniki", "Salonika", "Solun"],
      "country": "GR", "region": "GR-B", "continent": "EU", "un_region": "Southern Europe",
      "centre": [40.6325, 22.9409],
      "population": 790824, "population_scope": "urban area", "population_band": "500k-1m",
      "xref": { "geonames": null, "overture_division": "1f7f1348-2694-4191-88ca-1b1e3865100c",
                "admin_qid": "Q6627746" },
      "tier": "auto",
      "tags": ["coastal", "port", "hilly", "unesco-site", "metro"],
      "extents": {
        "centre": {
          "profile": "single", "file": "gr/thessaloniki/centre/city.json",
          "bbox": [22.915, 40.605, 22.985, 40.650], "km2": 29.59, "land_km2": 20.15,
          "frame": "local-equirectangular", "origin": [40.6325, 22.9409],
          "bytes": 1435827, "bytes_gzip": 474024,
          "buildings": 26374, "roads": 6096, "landmarks": 60, "districts": 24,
          "quality": {
            "heights_measured": 0.005, "heights_from_floors": 0.093, "heights_estimated": 0.902,
            "footprints_osm": 0.98, "footprints_ml": 0.02,
            "landmarks": { "method": "auto", "reviewed": false },
            "districts": "7 source polygons + 17 Voronoi cells",
            "terrain": "GLO-30 grid", "validator": "pass",
            "issues": ["Rotunda, Hagia Sophia, Roman Agora missing or misnamed in landmarks",
                       "port rail yard shown as main line"]
          },
          "sources": { "overture": "2026-12-16.0", "dem": "Copernicus GLO-30" },
          "built": "2026-12-27"
        }
      }
    },
    {
      "id": "Q188731",
      "path": "gr/rhodes",
      "names": { "en": "Rhodes", "el": "Ρόδος", "it": "Rodi" },
      "alt_names": ["Rodos", "Rhodos"],
      "country": "GR", "region": "GR-L", "continent": "EU", "un_region": "Southern Europe",
      "centre": [36.4456, 28.2242],
      "population": 45310, "population_scope": "city", "population_band": "under-100k",
      "xref": { "geonames": null, "overture_division": "97d091cf-2f57-4d09-aa38-0ea7d1c8153a" },
      "tier": "auto",
      "tags": ["coastal", "island", "port", "unesco-old-town", "walled"],
      "extents": {
        "centre": {
          "profile": "single", "file": "gr/rhodes/centre/city.json",
          "bbox": [28.195, 36.415, 28.245, 36.462], "km2": 23.38, "land_km2": 11.83,
          "frame": "local-equirectangular", "origin": [36.4456, 28.2242],
          "bytes": 554713, "bytes_gzip": 178264,
          "buildings": 8316, "roads": 2194, "landmarks": 55, "districts": 2,
          "quality": {
            "heights_measured": 0.0005, "heights_from_floors": 0.038, "heights_estimated": 0.961,
            "footprints_osm": null, "footprints_ml": null,
            "landmarks": { "method": "auto", "reviewed": false },
            "districts": "2 Voronoi cells; Old Town is not a district",
            "terrain": "GLO-30 grid", "validator": "pass",
            "issues": ["Old Town heights not low enough", "Monte Smith unnamed"]
          },
          "sources": { "overture": "2026-12-16.0", "dem": "Copernicus GLO-30" },
          "built": "2026-12-27"
        }
      }
    }
  ]
}
```

Notes on these entries: the QIDs, populations, region codes and division ids are (m), read from
Overture `divisions/division`. The existing folder `slices/rodos` becomes `gr/rhodes` with
`rodos` as an alias, because the English label is "Rhodes". The Athens population illustrates
the scope problem: Overture gives 3,090,508 for the city item and 664,046 for the municipality,
which is why `population_scope` is a field.

**Tags and facets sit beside the hierarchy.** A city has one path and any number of tags. Most
tags can be computed, which keeps them consistent:

| Tag | Derived from |
|---|---|
| `coastal`, `island`, `river`, `port` | Sea share of the extent, land polygon shape, water layer, harbour features |
| `hilly`, `flat` | Relief in the terrain grid |
| `grid`, `organic` | Spread of street bearings in the road layer |
| `capital` | Wikidata "capital of" (also present in Overture divisions) |
| `unesco-site`, `unesco-old-town`, `walled` | Wikidata heritage status; `walled` and old-town need a human check |
| `metro`, `tram` | Station and rail layers |
| `population_band` | Population with its stated scope |

`facets/<tag>.json` files are generated lists of city ids, so a site or a script can filter
without loading the whole catalogue.

### 2.3 Hard cases

- **Duplicate names.** Country code separates most; the region suffix handles the rest (rule in 2.2).
- **Several languages and transliterations.** One ASCII slug from the English label; `names` by language code from Wikidata labels; `alt_names` for historical and variant spellings (Salonica, Rodos). `aliases.json` maps all of them to the path, so search finds a city under any name. Non-Latin slugs need one transliteration library applied consistently; the existing Greek module covers Greek only.
- **Renames.** New slug added, old slug kept as alias for ever (`in/bombay` to `in/mumbai`, Astana and Nur-Sultan). The QID does not change.
- **Metro area, municipality, centre.** The entry is a *place*, not an administrative unit, and a slice is a *box or polygon*, not a boundary. Extents are named: `centre` (about 6 x 5 km around a chosen origin, single file), `old-town` (optional, smaller), `urban` (the continuous built-up area, tiled). Administrative ids are cross-references only. Population always states its scope.
- **Cities across administrative or national borders.** A slice includes whatever is inside its box, whichever municipality or country it belongs to. Each extent lists `countries` when more than one. Twin and cross-border cities (El Paso and Ciudad Juárez, Minneapolis and Saint Paul) are separate entries whose `urban` extents may overlap; that is acceptable.
- **Several slices per city.** That is what `<extent>` is for. Custom ones (`piraeus-port`, `acropolis-hill`) are allowed under the same city.
- **Disputed territories.** The path is an addressing convention and `NAMING.md` must say so. Rule: use the ISO 3166-1 code, plus `xk` for Kosovo; where ISO gives no answer for a city, use the code of the authority that administers it in practice and set `"disputed": true` with a neutral note. This will still draw complaints. Because identity is the QID and paths are aliases, a path can be changed later without breaking anyone who used `/id/Q...`.
- **Two cities, one item, or one city, two items.** The review step picks the settlement item; `admin_qid` records the municipality. Where Wikidata itself is unclear, record the choice in `REVIEW.md`.

### 2.4 Choosing and ordering cities

**Quality gate first** (cheap, automatic, from one Overture query per city as in 1.1): share of
footprints from OSM, share with height or floors, share with names, number of landmark
candidates with a Wikidata id. Every city gets these numbers in the catalogue; only cities above
a threshold (suggested: 85 % OSM footprints) are eligible for the "reviewed" tier until the
pipeline handles machine-traced footprints better.

**Score for ordering**, all inputs available without manual work:

- recognisability: Wikipedia sitelink count and page views of the city item (not reachable from this environment; easy elsewhere);
- data quality: the gate numbers, with extra weight on measured heights;
- game appeal: variety of tags not yet in the catalogue (the first island, the first canal city, the first grid city are worth more than the tenth);
- spread: at most three cities per country in the first 50; every UN region represented;
- demand: requests from the issue form, once they exist, outrank everything else.

**First 50** (after the 12-city test): about 20 from Europe, 10 from North America, 8 from East
and South-East Asia, 5 from Latin America, 4 from the Middle East and Africa, 3 from Oceania.
That is uneven on purpose: it follows where the data is good and where the likely users are, and
the catalogue should say so. Famous cities that fail the gate (Cairo, Mumbai on today's numbers)
go in as "auto" with their quality figures visible, not as "reviewed".

**First 500**: mechanical. All national capitals (about 195), urban areas above one million
people (roughly 500 to 600, from memory of UN figures), then the highest-scoring remainder, all
at "auto" tier with a quality gate that withholds a city when the validator fails. Only attempt
it if the 50 showed demand and other people review.

**Tiers**

| Tier | Meaning | Who |
|---|---|---|
| `auto` | Built from a recipe, validator passes, quality numbers published, nobody has looked | Pipeline |
| `reviewed` | A person chose extent and origin, checked the preview, checked and pinned the top 20 landmarks, confirmed coast and districts are sane, listed known issues | Owner or a contributor, recorded in `REVIEW.md` with the build it was checked against |
| `curated` | Athens level: complete landmark list, named districts, height zones, used in a shipped game | Owner, or paid for by a sponsor |

A review is tied to a build. After a rebuild the tier stays, but the pipeline must re-check that
the pinned landmarks still resolve and flag the city if they do not.

### 2.5 Fit with the tiled format in `OPEN_PIPELINE.md` section 3.2

- `catalog.json` is one level above the dataset `manifest.json`. The catalogue says which cities and extents exist and how good they are; a manifest describes one tiled extent (CRS, tile size, per-tile bytes and sha256). The catalogue copies summary numbers only and points to the manifest.
- `centre` and `old-town` extents use the single-file profile (`city.json`, local frame, origin stated). `urban` extents use the tiled profile in the national grid or UTM zone named in their manifest. Each extent entry carries `profile` and `frame`, so a loader knows which reader to use before fetching anything.
- `places.json` in the tiled profile should key landmarks and districts by Wikidata QID where one exists and by Overture id otherwise, the same identity rule as the catalogue, so a landmark keeps its id across rebuilds and across the `centre` and `urban` extents of one city.
- The catalogue's `quality` block is the per-city roll-up of the per-building height-source array (`hs`) proposed in 3.2; both should be generated from the same counts.
- The hand-built Athens `city.json` has no `schema` key (the two prototype slices have `openslice/0.1`). Add `schema` and `build` to every file before publishing, so a file found without its catalogue still identifies itself.
- Versioned URLs (`/v/<build>/...`) apply equally to single files and to tile sets; a manifest never mixes tiles from two builds.

---

## 3. Next three steps

Status on 2026-12-28: steps 1 and 2 are done in [open-cities](https://github.com/aristidesnakos/open-cities); step 3 is what is left.

1. **Done.** Landmark ranking fixed (Wikipedia edition counts; see `OPEN_PIPELINE.md` 4.6, and the further changes in open-cities), and per-city quality numbers published in its `catalog.json`.
2. **Done.** Catalogue set up with 12 reviewed cities in the public repository, with viewer, ODbL licence, attribution file and request form. Not checked from here: whether the viewer is published on GitHub Pages, and whether the project name collides with an existing one.
3. **Open. Run the four-week test** in 1.8, record the five signals, and decide on 50 cities from the numbers. Draft the grant application only if the result is "go".

## Sources

- Overture attribution and licensing: https://docs.overturemaps.org/attribution ; buildings guide: https://docs.overturemaps.org/guides/buildings ; GERS stability: https://docs.overturemaps.org/gers/stability ; June 2025 release notes: https://docs.overturemaps.org/blog/2025/06/25/release-notes/
- OSM Foundation produced-work guideline: https://osmfoundation.org/wiki/Community_Guidelines/Produced_Work_-_Guideline ; legal FAQ: https://osmfoundation.org/wiki/Licence_and_Legal_FAQ ; community post on Overture attribution: https://www.openstreetmap.org/user/jacobwhall/diary/406979
- Copernicus DEM licence: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf
- Google Map Tiles API billing: https://developers.google.com/maps/documentation/tile/usage-and-billing ; policies: https://developers.google.com/maps/documentation/tile/policies
- Cesium pricing: https://cesium.com/pricing/ ; Cesium OSM Buildings: https://cesium.com/content/cesium-osm-buildings
- Mapbox pricing: https://www.mapbox.com/pricing/
- blosm: https://wiki.openstreetmap.org/wiki/Blender-osm , https://github.com/vvoovv/blosm
- streets.gl: https://github.com/strandedkitty/streets-gl , https://community.openstreetmap.org/t/streets-gl-a-new-3d-renderer-for-osm/98594
- GlobalBuildingAtlas: https://essd.copernicus.org/articles/17/6647/2025/ ; licence note on a mirror: https://huggingface.co/datasets/vitrobot/GBA.LoD1/blob/main/README.md
- PLATEAU: https://www.mlit.go.jp/plateau/en/ , https://wiki.openstreetmap.org/wiki/MLIT_PLATEAU
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/ ; GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits ; jsDelivr: https://github.com/jsdelivr/jsdelivr
- OpenFreeMap first month: https://blog.hyperknot.com/p/first-month-of-openfreemap ; Protomaps sponsors: https://github.com/sponsors/protomaps ; Protomaps NLnet grant: https://protomaps.com/blog/nlnet-grant/
- NLnet: https://www.nlnet.nl/commonsfund , https://nlnet.nl/themes/
- GMTK Game Jam 2025: https://itch.io/jam/gmtk-2025/entries

Not reachable or not checked from this environment: Wikidata, GeoNames, PyPI/npm name checks,
the full texts of the ODbL and of Overture's FAQ, current blosm and ArcGIS pricing, 3DBAG terms,
Google Open Buildings licence text, China's mapping rules. Each is flagged where it matters above.
