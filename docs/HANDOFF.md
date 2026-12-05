# Handoff: Athens walking board game ("Peripatos", working title)

Written 2026-12-05 by the first coordinator session so the project can be picked up later.
The in-repo status on the integration branch (`docs/PLAN.md` §0, `docs/game/STATUS.md`) is
more detailed on the game; this file is the "start here" page. Where this file and the
repository disagree, the repository wins: re-check the facts marked *verify*.

## 1. The goal

A Monopoly-style property game played on a high-fidelity isometric map of central Athens,
modelled in technique (not code, art or text) on https://map.seranova.jp/tokyo/.

The owner's latest brief (2026-12-04): one human plays a whole game against bots. It should
feel like a property-trading board game. There is a clearly marked start (Syntagma), a
designated end location, and an event at every space. Their example: land on the Acropolis and
you are held there because you stay to watch the sunset.

## 2. Where things stand (as of 2026-12-05)

**The game is playable start to finish against bots.** Integration branch
`claude/great-mendel-eywmax`, last seen at `d280356` (*verify*: `git fetch` and read the log).
It is deployed by Vercel on every push.

| Area | State |
|---|---|
| Map | Real OSM geometry in `public/data/city.json` (53,600 building footprints, roads with English/Greek names, 19 districts, 8 hills, 37 landmarks). Canvas 2D isometric renderer, procedural landmarks, day/golden/night palettes, EN/EL labels. |
| Route | The 44 spaces are walked along real streets: `public/data/route.json`, 20.1 km (the original design said 14.4 km). About 20 m of it passes through building footprints and a few short legs cross open hillside. `npm run route` rebuilds it; a unit test fails if it is stale. |
| Rules engine | `src/game/**`: pure, deterministic TypeScript (`reduce`, `legalActions`, `viewFor`, bots, `playGame`). Game ends at the **Acropolis at sunset** after N circuits (2 to 6 players: 11/9/7/6/5), then a final approach: first arrival +4 Kleos, everyone else gets one last turn, highest score wins. Save format is schema 2 (old saves are dropped cleanly). |
| Content | 44 spaces, 23 properties in 9 districts, 3 card decks (40 cards), 8 how-to sections, all EN/EL with sources. An arrival event on every space (the National Garden is deliberately the one quiet stop). Acropolis landing = skip a turn + 2 Kleos. Full list: `docs/game/TILES.md`. |
| Play UI | `src/play/**`. Setup defaults to 1 person + 3 bots; bots are narrated and skippable. Dice, token walking the route with camera follow, arrival card on every landing, one primary action per turn, tile info, board guide, progress bars to the finish, finale and scoring screens, autosave/resume, EN/EL. Hot-seat for 2+ people also works. Phone layout was fixed in the last commit. |
| Balance | Simulator: median 28 to 30 minutes for 1 human + bots at every player count, seats within 3 points of fair, holds never more than 2 in a row. **Never timed by a real person.** |
| Tests | 132 unit and engine tests (incl. a 1,000-game bot run), 17 Playwright e2e (full game, sunset, finish, finale, you-are-out), also run against the production build under the strict CSP. `content/tools/validate` and `content/tools/tiles.py --check` pass. |

### How to run

```bash
npm i
npm run dev          # then: New game -> Start the walk
```

Query switches: `?seed=x` fixes the dice, `?fast` skips animation, `?circuits=N` shortens the
game, `?explore` shows the map only, `?palette=day|golden|night`, `?lang=el`.

Checks: `npm run typecheck`, `npm test`, `npm run e2e -- --trace off`, `content/tools/validate`.
Chromium and Playwright are pre-installed in the cloud environment: never run `playwright install`.

## 3. Owner decisions already taken (do not re-ask)

- Working title "Peripatos", subtitle "A walk through Athens"; **naming is parked** (see §5).
- Kleos (glory) is worth ₯50 a point; ostracism lasts 2 turns; ₯100 seat bonus; the
  2-player fallbacks stand.
- Finish at the Acropolis; National Garden stays the one quiet stop; Tripodon and Kydathineon
  stay as "leader pays" streets; the six +2 Kleos street events were trimmed to +1.
- Bigger street events ("no more small tolls"): money ₯60 to ₯150, Kleos, movement, cards, choices.
- Default setup: 1 human + 3 bots with Athenian names.

## 4. Repository map

| Path | What |
|---|---|
| `pipeline/**`, `public/data/city.json` | OSM to `city.json` pipeline (Python: shapely, pyproj). Data contract in `docs/DATA_CONTRACT.md`. |
| `src/map/**` | Renderer (`window.athensMap`: `flyTo`, `worldToScreen`, `addOverlay`, `setPalette` ...), loader, router (`routing.ts`), board overlay. |
| `src/game/**` | Rules engine. UI contract: `docs/game/ENGINE_NOTES.md` §4. |
| `src/play/**`, `src/main.ts`, `src/ui.ts` | Play UI. |
| `content/**` | `board.json`, `cards.json`, `howto.json`, tools (`simulate.py`, `tiles.py`, `validate`). Do not hand-edit `docs/game/TILES.md`; regenerate it with `tiles.py`. |
| `docs/game/**` | `RULES.md` (normative game data), `DESIGN.md`, `ENGINE_NOTES.md`, `STATUS.md`, `TILES.md`, `brand/**` (name clearance). |
| `scripts/deploy/**`, `vercel.json`, `docs/DEPLOY.md` | Deployment, strict CSP, preview-only script. |
| `docs/screens/**` | Screenshots of the map and play UI. |

Reference study (how the Tokyo map works: Canvas 2D only, pre-baked OSM JSON, procedural
landmarks, seeded PRNG) is in `docs/PLAN.md` §1 to §2.

## 5. Open items, in rough priority

**Needs the owner**
1. **Name.** "Peripatos" is not cleared: a live Android game has the same name and a similar
   theme (`docs/game/brand/README.md`). Pick a cleared name before any public sharing, store
   listing, advertising or custom domain. Shortlists are in `docs/game/brand/`.
2. **Production deployment.** https://peripatos-two.vercel.app (Vercel team `auspicious-co`,
   project `peripatos`) was created by accident by an early deploy session and carries the
   uncleared name. The last Vercel-session report says it kept the project and that **pushes to
   the integration branch now publish to production**. I did not see an owner decision recorded
   for this: *verify* with the owner whether keeping it live was intended, and whether it should
   be removed or moved behind deployment protection. Remember that any push to the integration
   branch redeploys it.
3. **Delete merged branches on GitHub** (sessions get 403 on branch deletion): `claude/athens-geodata`,
   `claude/athens-map-renderer`, `claude/athens-rules-engine`, `claude/athens-board-design`,
   `claude/athens-finish-events`, `claude/athens-tile-events`, `claude/peripatos-play-ui`,
   `claude/peripatos-deploy`. All were fully merged when last checked. Deleting the first two
   also closes the superseded pull request aristidesnakos/athens-monopoly#1 (*verify* it is still open).

**Product**
4. Have a person play a whole game and time it (simulator says about 30 minutes). Playtest
   protocol idea: `docs/game/` could gain a `PLAYTEST.md` (the designer session offered one).
5. Keyboard and screen-reader pass; contrast checks.
6. Real-GPU performance check. In software rendering at device pixel ratio 2 the whole-city view
   pans at about 26 to 31 ms per frame (the adaptive step to 1.5x helps). Levers if it fails on
   a real laptop: lower the default pixel-ratio cap, smaller blit area.
7. Map polish: labels can overlap space markers at city zoom, no contact shadows yet, Roman
   Agora and Hadrian's Library are plain enclosures, funicular station glyphs missing.
8. Balance watch items: Exarcheia & Neapoli (and Kolonaki) are the strongest districts at 4
   players; Kleos weighs most at 2 players.
9. Route: pins moved more than 50 m from `board.json` by the snapper (adrianou 81 m, national_garden
   77 m, areopagus 59 m, kerameikos 57 m, socrates_prison 52 m); hillside gaps on Philopappos
   (up to 63 m). Fix in the data or accept.
10. Small things: og:image URLs are relative; `public/data/preview.png` (4.9 MB) ships unused in dist.
11. Deferred features: trades initiated by the human are implemented, but multi-human online
    play is not (hot-seat only); token and art brief; UI text file for translators; tutorial script.

## 6. Standing rules (from the owner and the project)

- Treat the owner's email and personal details as private: never send them to outside services.
- No secrets in files, commits, environment variables or setup scripts. Credentials only via
  the secure credential form, never in chat.
- No pull requests unless the owner asks. No production deploy, public URL, custom domain or
  store listing under "Peripatos" without the owner's say-so; production deploys are the owner's
  call each time. Use `scripts/deploy/preview.sh` (preview only) for previews.
- Do not copy the reference site's code, art, fonts or text. Do not reproduce Monopoly's board,
  card texts, tokens or name; do not call the game Monopoly.
- Keep "© OpenStreetMap contributors" visible on the map (ODbL).
- Cultural claims must be accurate and sourced; where tradition and scholarship differ (the
  "Prison of Socrates"), say so in the lore.
- Commit messages carry the Co-Authored-By and Claude-Session lines the environment gives; no
  model names in code or commit/PR text.

## 7. How the work was run (and what to do differently)

A coordinator session spawned worker sessions with disjoint file ownership and merged their
branches into the integration branch: geodata (Sonnet 5.5), game design and engine (Opus 5.5),
renderer and play UI (Fable 5.2), deploy (Sonnet 5.5). The owner asked specifically for Fable 5.2
on the map design. All working sessions are archived; the file-ownership table in `PLAN.md` §4 is history.

Lessons worth keeping:
- **Verify by running, not by reading reports.** One session reported "final" while its loader
  silently drew zero buildings; another reported a performance regression that was noise.
  Before merging: typecheck, `npm test`, e2e, then look at screenshots in a browser.
- Messages to a busy session arrive late, in batches. Send one consolidated message.
- Give each session its own branch and disjoint paths; avoid two sessions editing `src/game/**`.
- A deploy session ran a plain `vercel deploy` and created a production deployment. Constrain
  deploy sessions to the preview script and explicit targets from the start.
- Network: only the hosts on the `athens-monopoly` environment are reachable. `api.openstreetmap.org`
  works for data; overpass and geofabrik reset TLS. `*.vercel.app` is not reachable from the cloud container.

## 8. Resuming

1. `git fetch origin --prune`, read `docs/PLAN.md` §0 and `docs/game/STATUS.md`, run the checks in §2.
2. Settle the three owner items in §5 (name, production deployment, branch cleanup).
3. Pick from the product list in §5; start with a real playtest, because everything else (length,
   balance, phone feel) is currently judged by simulation only.
4. For new work start a fresh session from `claude/great-mendel-eywmax` on its own branch, with a
   scoped brief and the rules in §6.

Session ids (all archived except the coordinator, which is idle and was waiting on the owner about
the branch deletion): first coordinator `session_013XQSsKtDU8pqzXMnkKjqVC`, second coordinator
`session_013XQSsKNVJKPcJtaYak3vKP`, geodata `session_013XQSsMjZd2ohqftYv3J7Cr`, game design
`session_013XQSsKdxxVDvMZqa9DaVrb`, renderer `session_013XQSsMZSfM4yDDwzvRZiyd`, engine
`session_013XQSsLWYkyKBaByV92ggJg`, play UI `session_013XQSsMbC5WmWknQzCVtdi4`, Vercel
`session_013XQSsMtwRX4WcRRp7zdUH8`. Archived sessions can be unarchived if their context is wanted.
