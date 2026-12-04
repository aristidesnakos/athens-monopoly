# Status: tile events (`claude/athens-tile-events`)

This session owns the `arrival` and `effect` blocks of spaces in `content/board.json`,
`content/cards.json`, `content/howto.json`, `docs/game/TILES.md` and its generator
`content/tools/tiles.py` (with `content/tools/tiles_notes.md`). Updated at each push.

## Done
- **`docs/game/TILES.md`**, generated from the data by `content/tools/tiles.py`
  (`--check` exits 1 if TILES.md is stale or an arrival card has no outcome line). Contents:
  the turn flow step by step (start, passing, landing, the event, after landing, the finish),
  all 44 tiles in walking order (place, type, price, what happens on landing and passing,
  decision, what the others and the bots do), the multi-player events with worked examples,
  the card decks one line each, and the designer's notes (§5).
- **Designer's review, acted on** (TILES.md §5). 14 of the 23 street events were ₯10–30 tolls
  or gifts. Now: 5 move you onto an event tile (Neapoli, Athinas, Apostolou Pavlou,
  Anafiotika, Varnava), 1 metro station (Gazi, Kerameikos station), 3 cards (Exarcheia,
  Ifestou, Makrygianni), 1 free upgrade (Adrianou), 1 chosen hold (Dexameni, now +2 Kleos),
  1 choice (Voukourestiou), 4 involve the other players (Kolonaki Sq, Kallidromiou,
  Tripodon, Kydathineon), 3 Kleos, 4 larger money events (₯30–50). Every new fact sourced.
  Non-property effects are unchanged.
- **Every one of the 44 arrival cards** now has a short imperative title, a text that says
  what happens and why here, and a new one-line **`outcome`** (EN and EL), e.g.
  `"Skip your next turn. +2 Kleos."`.
- `content/howto.json` "Your turn" now says what events do (move, card, choice, money, Kleos).

## Checks on this push
- `content/tools/validate`: OK. `content/tools/tiles.py --check`: OK.
- `npm run typecheck`: clean.
- `npm test`: **5 failures, all engine tests that hard-code the old content of three
  streets** (no engine bug; I may not edit `tests/**`). Exact changes for the engine session
  are in "Requests for the engine" below. 123 other tests pass, including the 1,000-game sim.

## Decisions and why
- Kept the non-property spaces' rules as they are (RULES.md/DESIGN.md describe them and
  belong to the engine session); only their titles, texts and outcome lines changed.
- Movement events always land on an event tile, so one landing becomes a short chain the
  player can learn to expect. All targets are a few tiles away along real streets.
- Few new prompts: street events that ask anything are Voukourestiou, Dexameni, Gazi and
  Adrianou (only when you can build). Holds stay at four sources, all one turn.
- The National Garden stays a quiet stop (a breather after the Stadium race).

## Questions for the owner
1. Should the National Garden have an event too, or stay the one quiet stop?
2. Is the leader-pays pair (Tripodon choregia, Kydathineon satire) too much catch-up on top
   of the Pnyx Trierarchy and the Kerameikos ostracism?

## Requests for the engine session (via the coordinator)
1. **Fix 5 content-coupled tests** (content changed on purpose):
   - `tests/game/economy.test.ts:20-36` uses `neapoli` expecting a +₯20 gift and no prompt; Neapoli
     now moves you back to Lycabettus (a choice prompt). Use `spyrou_merkouri` (₯180, then +₯50,
     no prompt): bought cash `1300 - 180 + 50`; cannot-afford with cash 179.
   - `tests/game/finish.test.ts:84-92` same: use `spyrou_merkouri`, card id `mayors_grant`, cash
     `1300 - 180 + 50`.
   - `tests/game/finish.test.ts:95-104` uses `voukourestiou` (visitor −₯30 / owner +₯30). Use
     `psyrri_sq`: the visitor pays rent ₯20 to the owner then ₯30 to the bank; the owner landing
     collects ₯50 from the bank.
   - `tests/game/finish.test.ts:120-124` Dexameni's late show is now `hold 1, kleos 2`.
   Better still: read the expected amounts from `content/board.json` so content edits stop
   breaking engine tests.
2. **Compile `arrival.outcome`** ({en, el}, present on all 44 cards) into
   `rules.spaces[i].arrival.outcome` so the UI can show it from the state; until then the UI can
   read it from `content/board.json` by space id. Optionally make `content/tools/validate` require
   it (or call `content/tools/tiles.py --check`).
3. **Re-run the balance simulation.** Bank money per street landing is about the same
   (≈ −₯1.3 for a visitor vs −₯0.9 before); Kleos per street landing rose from ≈ 0.22 to 0.38
   (+~4 Kleos per player per game); Adrianou adds free upgrades; Athinas skips 8 tiles; Gazi adds
   a metro ride. Please report median length, bankruptcies and Kleos share of the winner.
4. Update DESIGN.md §4 "Arrival events" table to match (or point it at TILES.md).

## For the UI session: what the player should see at each step
The owner played and could not tell what happens where; the only visible action was the money
trade button. In order of importance:
1. **An arrival card on every landing** (event `arrival`): the place name, the card `title`,
   the `text`, and the `outcome` line in bold, staying up until the player dismisses it or the
   next step starts. On a property, first the business (buy prompt or "Paid ₯44 rent to X"),
   then the card.
2. **Show the result on the card**: after the effect resolves, tick the outcome with what
   actually happened ("−₯30", "+2 Kleos", "Moved to Mount Lycabettus"), from the `money`,
   `kleos`, `held` and `moved` events. A chained landing (Neapoli → Lycabettus) shows a second
   card, visibly linked ("…and then").
3. **"What happens here" on any tile, any time**: clicking or hovering a tile on the map opens
   its title, outcome line, price and rent, owner. The same panel for the tile under each token.
4. **A board guide**: a list of all 44 tiles in walking order with their outcome lines (the
   table in TILES.md, from the same data), reachable from one button; the player's position
   highlighted, plus "next 12 tiles" so a roll can be anticipated.
5. **A turn bar** that names the current step: Before rolling → Roll → Walking → Landed: buy /
   rent → Event → Manage → End turn. The primary button is always the next step ("Roll",
   "Buy for ₯360", "Continue", "End turn").
6. **De-emphasise trade**: move "Propose trade" into a secondary "Manage" menu with build,
   pledge and unpledge; it is optional and should not be the most visible action.
7. **Passing feedback**: a small toast when passing Syntagma (+₯150) or the Acropolis (+1 Kleos).
8. **Choices** (`choice` prompt, `ctx.source.arrival`): show the arrival card with the options as
   buttons, each with its consequence (the option text already says it).
9. **Multi-player events** (vote, trial, ostracism, race): a panel that names who is voting or
   rolling and shows the bots' votes revealing together; the human's own decision is the only
   button.
10. **Progress to the finish**: "Circuit 3 of 8" and, on the final approach, "N tiles to the
    Acropolis" (from `viewFor().progress`), with the start (Syntagma) and the finish (the
    Acropolis gate) marked on the map.
