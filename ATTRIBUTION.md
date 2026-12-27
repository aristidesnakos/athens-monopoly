# Attribution

## Credit line to use

> Map data © OpenStreetMap contributors (ODbL), Overture Maps Foundation. Terrain produced using
> Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018
> provided under COPERNICUS by the European Union and ESA; all rights reserved. City slice by
> Open Cities.

The same text is in the `attribution` key of every `city.json` and of `catalog.json`.
The OpenStreetMap, Overture and Copernicus parts are required by their licences. The last
sentence is a request from this project.

## Sources

| Source | Used for | Licence |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via Overture | Most building footprints, roads, rail, land use, water, names, districts | ODbL 1.0 |
| [Overture Maps Foundation](https://docs.overturemaps.org/attribution), release 2026-12-16.0 | Packaging of all vector layers; `places` for landmark signals | ODbL 1.0 for buildings, transportation, base, divisions; CDLA-Permissive-2.0 for places |
| Machine-traced building footprints redistributed by Overture (Microsoft ML Buildings, Google Open Buildings and others) | Footprints where OpenStreetMap has gaps | As stated by Overture per record. The labels found in each city are listed in its `city.meta.json` under `quality.footprint_sources` |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | Terrain grid, landmark elevations, hills | Copernicus DEM licence: free use and redistribution of derived products with the notice above |
| three.js (`viewer/vendor/`) | Viewer page only | MIT |

## What is this project's own work

Estimated building heights, landmark selection and ranking, derived district cells, hill
detection, the file format and the catalogue. These are part of the ODbL database.

## Not verified

The licence terms above were written from the maintainers' understanding and from summaries,
not from a legal review. In particular the exact licence of each machine-traced footprint
source should be checked against Overture's attribution page before relying on it.
