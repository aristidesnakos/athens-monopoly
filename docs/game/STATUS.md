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

## Combined branch (2026-12-04): tile-events content + engine
This branch now contains `claude/athens-tile-events` up to 4cab577 (the bigger street events,
with `outcome` on all 44 cards) and `claude/great-mendel-eywmax` (the UI). Green on the
combined build; this is the branch to merge next.

**TILES_STATUS.md requests:**
1. Content-coupled tests: done, and decoupled for good. Tests of arrival *semantics* now use
   `fixtureBoard`/`fixtureGame` (`tests/game/helpers.ts`), a copy of the shipped board with
   three pinned street events; the rent test reads the ladders from board.json. Street-event
   edits no longer break engine tests.
2. `outcome`: done earlier (a63a0a8).
3. Re-simulation: done, below. Circuits and rents re-tuned; no street event needs changing for
   balance, but see "suggestions" below.
4. DESIGN.md §4 now points at TILES.md for the street events instead of keeping its own table.

`docs/game/TILES.md` was regenerated with `content/tools/tiles.py` (mechanical, because the
rents changed); `tiles.py --check` passes.

## Balance on the new content (simulator, 2,000 games per count; bot turn 9 s)
Re-run after the owner's trim (+2 Kleos street events → +1; Ifestou +₯60 instead of a card),
tile-events up to its latest push. Circuits **11 / 9 / 7 / 6 / 5** and upgraded rents
**0.48 / 1.28 / 2.08 × price** are unchanged: the trim moved length, bankruptcies and seats
only within noise, so no re-tuning was needed.

| Players | Circuits | Turns per player | 1 human + bots, median min (p10–p90) | Bankruptcies/game | Win rate by seat | Kleos share of winner |
|---|---|---|---|---|---|---|
| 2 | 11 | 47.7 | 30 (24–34) | 0.19 | 51 / 49 | 25% |
| 3 | 9 | 39.4 | 30 (24–35) | 0.46 | 33 / 35 / 32 | 21% |
| 4 | 7 | 30.9 | 28 (24–33) | 0.70 | 24 / 26 / 26 / 23 | 18% |
| 5 | 6 | 26.5 | 29 (23–33) | 0.93 | 20 / 20 / 21 / 19 / 20 | 15% |
| 6 | 5 | 22.5 | 28 (23–32) | 0.94 | 17 / 18 / 17 / 15 / 17 / 14 | 14% |

4 players: about 124 turns per game, 33 rounds. Bankruptcies to the bank 0–0.04 per game.
Holds never more than 2 turns in a row; 7–10% of players ever held 3 of 4 turns. The long
Anafiotika chain is gone (0 nesting-cap landings in 6,000 games). Engine 1,000-game run
agrees (4p 29 min, 0.66 bankruptcies; a separate 1,000-game 4p run: seats 26/26/24/24).
Every game ends; cap never hit.

**Remaining notes for the tile-events session (their content, not applied):**
- *howto.json* "goal" says "5 to 9" circuits ("5 έως 9"); with these counts it should say
  "5 to 11" ("5 έως 11").
- *Exarcheia & Neapoli* and *Kolonaki* are the strongest districts at 4p (44% for the majority
  holder against 25% fair), within 2× fair; playtest watch items.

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
- **Balance** (DESIGN.md §6): 1 human + bots plays in a median 28–30 min (p90 ≤ 35) at 2–6
  players; seats within 3 points of fair; 0.19–0.94 bankruptcies per game, almost all rent;
  every game terminates (cap never hit). Circuits 11/9/7/6/5; upgraded rents 0.48/1.28/2.08 × price.
- Simulator, validator (arrival on every space, finish exists), RULES.md, DESIGN.md,
  howto.json (start, finish, how to win) updated. Removed two stale `__pycache__` files that
  were committed under `content/tools/`.

## Checks on the last push
- `npm run typecheck`: clean. `npm test`: 12 files, 132 tests passed (combined branch) (incl. the 1,000-game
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
