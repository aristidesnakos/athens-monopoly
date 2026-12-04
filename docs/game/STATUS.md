# Status: finish and arrival events (`claude/athens-finish-events`)

Updated at each push. **The UI contract is `ENGINE_NOTES.md` §4** (board.json shapes, state,
view, events, the one new effect type). No new prompt kinds.

## Ready to merge: yes (as of the push that added this line)
- `npm run typecheck`: clean.
- `npm test`: all files pass, including the 1,000-game bot simulation and 300 fuzz games
  (exact counts in "Checks on the last push" below).
- `content/tools/validate`: OK.
- **Save format changed**: `schema` 1 → 2. Old autosaves are rejected cleanly with
  `SaveFormatError` (tested: schema-1 save, unreadable JSON, missing fields), never a crash.
  The UI should catch it, drop the save and start a new game (ENGINE_NOTES §4.5a).

## Engine requests from `claude/athens-tile-events`
- Optional one-line `outcome` (EN/EL) on arrival cards: done. Validated (both languages if
  present) and exposed as `rules.spaces[i].arrival.outcome` (null when absent).

## Ownership (coordinator, 2026-12-04)
The per-tile event content (`arrival` and `effect` blocks in board.json, cards.json,
howto.json, docs/game/TILES.md) now belongs to the session on `claude/athens-tile-events`. I
keep the engine, tests, simulator, validator, balance (prices, rents, circuits, settings,
`finish`), RULES.md, DESIGN.md, ENGINE_NOTES.md. I have stopped editing those content blocks
and will check that branch's `docs/game/TILES_STATUS.md` for engine requests at each push.

## Circuits: 9 / 7 / 6 / 5 / 5 (re-tuned 2026-12-04 at the coordinator's request)
The coordinator measured bot turns in the real UI at 8–10 s, not the 4 s I had assumed. Both
time models now use **9 s per bot turn**. With the old counts (9 / 8 / 8 / 6 / 6) that gave
about 36 minutes at 4 players, so the counts were lowered to aim for a median near 30.

Measured with the new counts (simulator, 2,000 games per count):

| Players | Circuits | Turns per player | Rounds (median) | 1 human + bots, median min (p10–p90) | Bankruptcies/game | Win rate by seat |
|---|---|---|---|---|---|---|
| 2 | 9 | 46.8 | 47 | 29 (24–33) | 0.06 | 46 / 54 |
| 3 | 7 | 36.3 | 37 | 28 (23–32) | 0.18 | 32 / 33 / 35 |
| 4 | 6 | 30.9 | 32 | 28 (24–33) | 0.38 | 22 / 24 / 27 / 27 |
| 5 | 5 | 25.9 | 27 | 28 (23–32) | 0.48 | 18 / 19 / 22 / 21 / 20 |
| 6 | 5 | 25.5 | 27 | 32 (27–36) | 0.81 | 15 / 17 / 17 / 17 / 17 / 16 |

4 players: about 124 turns per game. The engine's 1,000-game run agrees (29 minutes at 4p,
0.35 bankruptcies). At 6 players, 4 circuits would give about 26 minutes; 5 is closer to 30.
Rents are unchanged: raising the upgraded rents back halfway pushed bankruptcies to 0.9–1.7
per game at 4–6 players. Balance will be re-checked once the tile-events session's bigger
street events land (see below).

## Waiting on
- `claude/athens-tile-events` is making the street events bigger at the owner's request and
  will record the money/Kleos shift in its `docs/game/TILES_STATUS.md`. When it says so I
  will merge `claude/great-mendel-eywmax`, re-run the simulation on its content and re-tune.
- `content/howto.json` (now owned by that session) still says "6 to 9" circuits in the goal
  section; it should say "5 to 9". I have told that session.

## Done (all checks green on the last push)
- **Finish**: Syntagma → N circuits → final approach → the **Acropolis at sunset** (order 24).
  Loop order and every space id and lat/lon unchanged: no space moved, so `route.json` stays
  valid. The token stops at the gate whatever it rolls (dice, card, metro).
- **End rule**: first arrival +4 Kleos and starts the finale; everyone else has exactly one
  last turn (later arrivals +3, then +2); then highest score wins (`result.reason: 'finish'`).
- **Arrival events on all 44 spaces** (`arrival` in board.json, EN/EL, sourced): 23 new
  street events (most no prompt; one choice, one voluntary hold at Cine Dexameni); the 21
  other spaces' cards describe their existing rule. Fired after buy/rent, for everyone.
- **Acropolis**: landing (mid-game) = skip next turn + 2 Kleos (the owner's sunset); passing
  still +1 Kleos.
- **Prison of Socrates** softened (accept 1 turn + 2 Kleos; Crito ₯60, walk out): players held
  3 of 4 consecutive turns 21% → 12%.
- **Engine** (`src/game/**`): `steps`, `finished`, `finale`, `progressOf`/`progress`/
  `finishOrder`, `viewFor().progress`, `if_owner`, events `arrival`, `circuit_completed`,
  `finished`, `finale_started`, `moved.finish`. Legacy fixed-round boards still work.
  New tests: `tests/game/finish.test.ts` (16).
- **Balance** (DESIGN.md §6): 1 human + bots plays in a median 28–32 min (p90 ≤ 36) at 2–6
  players; seats within 3 points of fair; 0.06–0.81 bankruptcies per game, almost all rent;
  every game terminates (cap never hit). Circuits 9/7/6/5/5; upgraded rents lowered to
  0.36/0.96/1.56 × price.
- Simulator, validator (arrival on every space, finish exists), RULES.md, DESIGN.md,
  howto.json (start, finish, how to win) updated. Removed two stale `__pycache__` files that
  were committed under `content/tools/`.

## Checks on the last push
- `npm run typecheck`: clean. `npm test`: 12 files, 132 tests passed (incl. the 1,000-game
  bot simulation and the UI session's unit tests).
- `content/tools/validate`: OK (44 arrival cards, finish at acropolis).
- `python3 content/tools/simulate.py`: results in DESIGN.md §6.

## Decisions taken (designer defaults; the owner can change any)
- Finish at the Acropolis: it is where the Panathenaic procession ended, and it is the
  owner's example. The final approach retraces the board's first 24 spaces.
- One last turn for everyone rather than "play until all finish": equal turns, a tense last
  round, no idle finishers, no long tail.
- Arrival effects after buy/rent and for the owner too (a card cannot undo a purchase; the
  board's text stays true for everyone).
- The game is long in turns (30–47 per player): the brief's own timings (human 25 s, bot
  4 s) make a round with 3 bots about 40 s, so 25–40 min needs ~40 rounds. Rents were cut so
  that length does not bankrupt half the table.

## For the owner to decide (DESIGN.md §9)
- Circuits / length; and a shorter mode for all-human hot-seat games (3 circuits: 27–50
  min; the UI passes `options.circuits`).
- Thiseio & Monastiraki is strong at 6 players (2.6× fair share): leave for playtests or cut
  prices ₯20.
- Finish rule alternatives (other space, play until all finish).

## For the UI session (summary of ENGINE_NOTES §4)
- Read `state.rules.spaces[pos].arrival` ({id, title, text, effect}) to show an arrival card
  on the `arrival` event; `state.rules.finish` for the finish card.
- Show progress from `viewFor(state, seat).progress[seat]`: circuits / required, final
  approach, steps to finish, finished place, `lastTurn`.
- Handle `finished`, `finale_started`, `circuit_completed`, `moved.finish`, and
  `game_over.result.reason === 'finish'`.
- `settings.rounds_by_players` is gone from board.json; `options.rounds` is now a 120-round
  safety cap, `options.circuits` the length.
