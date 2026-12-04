# Status: tile events (`claude/athens-tile-events`)

Owner of: the `arrival` and `effect` blocks of spaces in `content/board.json`,
`content/cards.json`, `content/howto.json`, `docs/game/TILES.md` and its generator
`content/tools/tiles.py`. Updated at each push.

## Done
- `docs/game/TILES.md`, generated from the data by `content/tools/tiles.py` (`--check` fails if
  it is stale): the turn flow step by step, all 44 tiles in walking order, the multi-player
  events with worked examples, the card decks one line each.

## In progress
- Designer's review of the 44 events, then rewriting the weak ones in the data.
- A one-line `outcome` (EN/EL) on every arrival card, for the UI.
- What the player should see at each step: list for the UI session (below, next push).
- `content/howto.json` is stale (says the game lasts a fixed number of rounds; the prison holds
  2 turns): to be rewritten for the finish at the Acropolis.
