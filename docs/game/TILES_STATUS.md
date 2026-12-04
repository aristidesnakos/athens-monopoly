# Status: tile events (`claude/athens-tile-events`)

This session owns the `arrival` and `effect` blocks of spaces in `content/board.json`,
`content/cards.json`, `content/howto.json`, `docs/game/TILES.md` and its generator
`content/tools/tiles.py` (with `content/tools/tiles_notes.md`). Updated at each push.

## Done
- **The six +2 Kleos street events trimmed to +1 (owner, 2026-12-04):** Kolonaki Sq, Persefonis,
  Mets, Dionysiou Areopagitou (now ₯30 for +1), the Voukourestiou owl (now ₯50 for +1), the
  Dexameni late show (skip a turn, +1).
- `content/howto.json` "How to win": circuits now "5 to 11" (EN/EL), matching the engine's re-tune (11/9/7/6/5).
- **Ifestou** is now a flea-market find (+₯60) instead of a Polis card: this ends the 4-landing chain the engine flagged (Anafiotika → Tower of the Winds → Boreas back 3 → Ifestou → a moving Polis card), which hit the nesting cap about 0.03 times a game.
- **`docs/game/TILES.md`**, generated from the data by `content/tools/tiles.py`
  (`--check` exits 1 if TILES.md is stale or an arrival card has no outcome line). Contents:
  the turn flow step by step (start, passing, landing, the event, after landing, the finish),
  all 44 tiles in walking order (place, type, price, what happens on landing and passing,
  decision, what the others and the bots do), the multi-player events with worked examples,
  the card decks one line each, and the designer's notes (§5).
- **Designer's review, acted on** (TILES.md §5). 14 of the 23 street events were ₯10–30 tolls
  or gifts. Now: 5 move you onto an event tile (Neapoli, Athinas, Apostolou Pavlou,
  Anafiotika, Varnava), 1 metro station (Gazi, Kerameikos station), 2 cards (Exarcheia,
  Makrygianni), 1 free upgrade (Adrianou), 1 chosen hold (Dexameni, +1 Kleos),
  1 choice (Voukourestiou), 4 involve the other players (Kolonaki Sq, Kallidromiou,
  Tripodon, Kydathineon), 3 worth 1 Kleos, 5 larger money events (₯60–150). A second pass, on the owner's "bigger, not ₯10 tolls", raised every remaining small amount. Every new fact sourced.
  Non-property effects are unchanged.
- **Every one of the 44 arrival cards** now has a short imperative title, a text that says
  what happens and why here, and a new one-line **`outcome`** (EN and EL), e.g.
  `"Skip your next turn. +2 Kleos."`.
- `content/howto.json` "Your turn" now says what events do (move, card, choice, money, Kleos).

## Checks on this push
- `content/tools/validate`: OK. `content/tools/tiles.py --check`: OK.
- `npm run typecheck`: clean. `npm test`: all 132 pass (the engine decoupled its tests from the
  street events in 5bbac07, now merged here).

## Decisions and why
- **Kleos trimmed: the owner's decision (2026-12-04).** "Trim the +2 Kleos street events to +1",
  answering the re-sim's Kleos share of 28% (2p) / 24% (3p). Paid Kleos got cheaper to stay
  worth taking (owl ₯100→₯50, museum ₯50→₯30).
- **Both leader-pays streets stay: the owner's decision (2026-12-04).** Tripodon (the choregia:
  the leader pays ₯150, +1 Kleos) and Kydathineon (the leader, if ahead, pays you ₯80).
- **Owner, via the coordinator: "make the street events bigger, not ₯10 tolls".** Done: no street
  event is now below ≈ ₯60 of score to someone; numbers in TILES.md §5 and in request 3 below.
- Kept the non-property spaces' rules as they are (RULES.md/DESIGN.md describe them and
  belong to the engine session); only their titles, texts and outcome lines changed.
- Movement events always land on an event tile, so one landing becomes a short chain the
  player can learn to expect. All targets are a few tiles away along real streets.
- Few new prompts: street events that ask anything are Voukourestiou, Dexameni, Gazi and
  Adrianou (only when you can build). Holds stay at four sources, all one turn.
- **The National Garden stays quiet: the owner's decision (2026-12-04).** It is the one
  breather, after the Stadium race and before Syntagma.

## Questions for the owner
None open. Both answered on 2026-12-04 (see Decisions).

## Requests for the engine session (via the coordinator)
All four earlier requests are done by the engine session (5bbac07; see `STATUS.md`):
tests decoupled from street events, `arrival.outcome` compiled, balance re-run (circuits
11/9/7/6/5, upgraded rents 0.48/1.28/2.08 × price), DESIGN.md §4 points at TILES.md.

**Re-run done** (engine session, `170f627`) for the two changes since 5bbac07:
- the six +2 Kleos street events are now +1 (owl ₯50, museum ₯30);
- Ifestou is a +₯60 find instead of a Polis card.

Street-event money and Kleos per player per circuit (table average, estimated from the
effects, 4 players; 1/7 landing per space per circuit, choices averaged):

| | Bank cash | Kleos |
|---|---|---|
| First arrival pass (`4933f94`) | ≈ −₯0.3 | ≈ +0.64 |
| Bigger events, as simulated in 5bbac07 | ≈ +₯2.4 | ≈ +1.55 |
| Now | ≈ +₯16.8 | ≈ +0.85 |

**Results** (simulator, 2,000 games per player count; recorded at the owner's request). No
re-tuning needed: circuits stay 11/9/7/6/5, rents stay.

| Players | 1 human + bots, median min | Bankruptcies / game | Kleos share of the winner (before trim → now) |
|---|---|---|---|
| 2 | 30 | 0.19 | 28% → 25% |
| 3 | 30 | 0.46 | 24% → 21% |
| 4 | 28 | 0.70 | 20% → 18% |
| 5 | 29 | 0.93 | 18% → 15% |
| 6 | 28 | 0.94 | 16% → 14% |

- Bankruptcies to the bank: 0–0.04 per game; the rest are rent.
- Seats within 3 points of fair at every count.
- Ifestou's change removed the long chain: 0 nesting-cap landings in 6,000 games.

**Watch items for playtests (no change made):**
- ~~Kleos heavy at 2–3 players~~: fixed by the trim (25% / 21% now).
- Exarcheia & Neapoli and Kolonaki are the strongest districts at 4 players: whoever controls
  one wins about 44% of games against a fair 25% (Neapoli sends you back to Lycabettus, the
  most-landed space). Within 2× fair.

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
10. **Progress to the finish**: "Circuit 3 of 7" and, on the final approach, "N tiles to the
    Acropolis" (from `viewFor().progress`), with the start (Syntagma) and the finish (the
    Acropolis gate) marked on the map.
