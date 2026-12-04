# Status: finish and arrival events (`claude/athens-finish-events`)

Updated at each push. The UI contract is `ENGINE_NOTES.md` §4.

## Done
- Data contract written (`ENGINE_NOTES.md` §4): `finish` block, `arrival` on every space,
  new state/view fields, events, one new effect type (`if_owner`).
- `content/board.json`: 44 arrival cards (EN/EL), finish block (Acropolis at sunset).

## In progress
- Engine implementation and tests (`src/game/**`, `tests/game/**`).
- Python simulator and validator, balance run, RULES/DESIGN/howto.

## Decisions (designer defaults, owner can change)
- **Finish = the Acropolis**, order 24, loop order unchanged (no space moved). Start at
  Syntagma; after N full circuits each player walks a final approach Syntagma → Acropolis,
  retracing the Panathenaic procession's end. The token stops at the gate whatever it rolls.
- **End rule**: first arrival gets +4 Kleos and triggers the finale: everyone else has one last
  turn (later arrivals +3, then +2). Chosen over "play until all finish" because finished
  players would sit idle and the tail would drag; one last turn keeps tension ("can I make
  it?") and ends quickly.
- **Arrival events fire after buy/rent**, for everyone including the owner.
- **Acropolis landing** (mid-game): skip next turn, +2 Kleos ("stays to watch the sunset").
- **Prison of Socrates** softened (accept = 1 turn + 2 Kleos; Crito = ₯60, walk out) so the
  Acropolis and the prison, 3 spaces apart, never make a long dull stretch.

## For the owner to decide
- Circuits per player count (balance pending).
