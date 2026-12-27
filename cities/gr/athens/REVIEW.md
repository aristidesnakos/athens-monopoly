# Review: Athens

Tier: **curated**. Reviewed 2026-12-27 by Claude (an AI model), not by a person.

## What the review was

- Landmarks, districts and hills come from the hand-made Athens game data (`overlay.json`), where each landmark was resolved to an explicit OpenStreetMap element.
- Looked at the map preview and the 3D viewer for gross errors: missing coast, missing blocks, misplaced layers.
- Ran the structural validator: **pass**.
- Building heights and kinds were not checked one by one.

## Numbers

| | |
|---|---|
| Buildings | 54,428 |
| Heights measured / from floor count / estimated | 2.7% / 3.1% / 94.3% |
| Footprints from OpenStreetMap | 98.6% |
| Districts / hills / stations | 19 / 8 / 23 |
| Landmarks chosen by the reviewer / automatic | 37 / 0 |

## Known issues

- Districts, hills and landmarks are the hand-curated layers of the Athens game project, not the automatic ones. Buildings, roads, terrain, water and green areas are automatic.
- Only about 6 % of building heights are real; the rest are estimates.

## Landmarks

Chosen by the reviewer: Parthenon; Erechtheion; Propylaea; Temple of Athena Nike; Odeon of Herodes Atticus; Theatre of Dionysus; Acropolis Museum; Temple of Hephaestus; Stoa of Attalos; Areopagus; Pnyx; Philopappos Monument; Socrates Prison; Tower Of Winds; Roman Agora; Hadrians Library; Monastiraki Sq; Kerameikos; Technopolis; Omonia Sq; Polytechnic; National Arch Museum; Academy; University; National Library; Syntagma Sq; Parliament; National Garden; Zappeion; Hadrians Arch; Temple of Olympian Zeus; Panathenaic Stadium; Lycabettus Chapel; Lycabettus Funicular; Mitropoli; Kapnikarea; Lysicrates.
