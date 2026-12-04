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

## Why 9 / 8 / 8 / 6 / 6 circuits (coordinator's question)
Measured, 4 players, with the shipped settings: **39.5 turns per player, about 158 turns
per game, median 42 rounds** (simulator, 2,000 games); engine run: 39.8 turns per player,
median 42 rounds.

- **1 human + 3 bots: median 27 minutes (p10 22, p90 31)** in the simulator; 28 (23–32) in the
  engine run. Timing per the brief: human 25 s a turn, bot 4 s, plus extras for the human's
  decisions, cards and table votes (DESIGN.md §6).
- The old "22 rounds = 49 minutes" figure used the **hot-seat** model: every turn a human
  at 22 s plus 45 s per table vote. With 3 bots most turns take 4 s, so a round is about
  40 s, not 2+ minutes. I measured it: 4 circuits (about 23 rounds, 21 turns per player, close
  to the live game's 22 rounds) gives **15 minutes** for 1 human + 3 bots, well under target.
  Reaching 25–40 minutes with those timings takes about 40 rounds.
- So the circuit counts are not an error, they follow from the brief's per-turn timings. The
  same settings give 89 minutes for 4 humans at one device; that mode should pass
  `options.circuits: 3` (40 minutes measured).
- If you think the per-turn timings are too fast (for example bots at 8 s with longer
  animations), then about 5 circuits at 4 players would land near 25 minutes. That is a
  one-line data change I can make.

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
- **Balance** (DESIGN.md §6): 1 human + bots plays in a median 24–27 min (p90 ≤ 31) at 2–6
  players; seats within 2–4 points of fair; 0.06–1.24 bankruptcies per game, almost all rent;
  every game terminates (cap never hit). Circuits 9/8/8/6/6; upgraded rents lowered to
  0.36/0.96/1.56 × price.
- Simulator, validator (arrival on every space, finish exists), RULES.md, DESIGN.md,
  howto.json (start, finish, how to win) updated. Removed two stale `__pycache__` files that
  were committed under `content/tools/`.

## Checks on the last push
- `npm run typecheck`: clean. `npm test`: 11 files, 129 tests passed (incl. the 1,000-game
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
