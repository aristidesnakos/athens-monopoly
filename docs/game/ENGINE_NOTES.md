# Engine notes (stage 2A)

The rules engine is `src/game/**`: a pure, deterministic TypeScript state machine for
`docs/game/RULES.md`, data-driven from `content/board.json` and `content/cards.json`. This
file records every place where RULES.md was ambiguous or disagreed with the data or with
`content/tools/simulate.py`, the reading chosen, and what the UI stage needs to know.

## 1. Ambiguities and how they were resolved

Each reading is the one closest to DESIGN.md's intent. Where the simulator differs, the
engine follows RULES.md (which says it wins).

| # | Where | Question | Reading implemented |
|---|---|---|---|
| 1 | §8.4 Trierarchy, `seq` + `who: "leader"` | The decree is `seq[pay leader 150, kleos leader 2]`. Re-evaluating "leader" for the second step gives the 2 Kleos to whoever leads *after* the payment, which can be someone else. The simulator has this bug. | `leader` targets are **bound once when a `seq` starts** and reused by every step inside it. The leader who pays is the leader who gains the Kleos. |
| 2 | §4 nesting | "Landings caused by effects nest at most 3 deep; a fourth nested landing does nothing." The simulator allows only 2. | Dice landing = depth 0; effect-caused landings at depth 1, 2, 3 resolve; depth 4 emits `landed { ignored: true }` and does nothing. `options.maxNesting` can change it. Unreachable with the shipped content except through contrived chains. |
| 3 | §10.2 bankruptcy | "With every upgrade sold and every property pledged they still cannot pay … the creditor receives all their properties as they stand." Do they actually sell first? | Yes: a player who cannot cover a debt even after full liquidation is liquidated automatically (upgrades sold, everything pledged, bank pays them), then all cash goes to the creditor(s). A single creditor receives the properties pledged, at level 0. Same as the simulator. |
| 4 | §10.1 raising money | When should the player be asked? | A `liquidate` prompt appears only when cash + full liquidation value ≥ the debt. If the debt cannot be covered at all, bankruptcy is immediate (a prompt would be meaningless). The payment is retried after every sale/pledge and completes as soon as cash suffices. |
| 5 | Voluntary spending | Can a player go into §10 debt to pay a metro fare, a market price, an upgrade, an unpledge or trade cash? (The simulator lets the fare go through liquidation.) | No: voluntary spending must be covered by cash, like buying a property on landing. A ride or market prompt only offers what the player can afford, and is skipped entirely (event `skipped`) if nothing is affordable. Compulsory `pay` effects (taxes, cards, Crito's bribe, fines) always go through §10. |
| 6 | §8.5 ostracism candidates | "Candidates are the active players who are not held (you always qualify) and are not returning." Does "you always qualify" override *returning*? | No. The parenthesis attaches to the hold clause. A returning player is immune even on their own landing: otherwise a player released from exile could land on the Kerameikos, be ostracised and lose 4 turns in a row, which the returning rule exists to prevent (DESIGN.md §5). Matches the simulator. Exiled players are never candidates (they are held). |
| 7 | §8.5 ballots | A voter whose only candidate is themselves. | They abstain automatically (`ballots[seat] = null`) and are not asked. |
| 8 | §8.5 / §8.4 / §8.5a with exiles | With 3+ players but some exiled. | The voter count after removing exiled players decides: ≤ 2 voters uses the trailing-player rule; 0 jurors uses the dice trial; a vote with no voters fails. |
| 9 | §3/§11 game end | "Checked after every turn" vs "as soon as only one player is active". | Checked when a turn ends. If a non-current player goes bankrupt mid-turn and only the current player remains, that turn finishes first. If the current player goes bankrupt, their turn ends at once (§10.3) and the check follows. |
| 10 | §8 rounding | "Any fraction is rounded up to the next ₯10." Is a whole-drachma result like a ₯35 upgrade refund rounded to ₯40? | Only non-integer results are rounded up to ₯10; whole numbers stay as they are. Explicit rules win: unpledge is always rounded up to ₯10, compulsory purchase up to ₯10, a race split down to ₯10. The shipped numbers never produce fractions otherwise. |
| 11 | §8.1 `draw` | When does the card go to the bottom? | Immediately, before its effect is applied (matters only if the effect draws from the same deck). Same as the simulator. |
| 12 | §8.3 ride | Is arriving at Syntagma a landing, and at what depth? Is arriving at a station a landing? | Arriving at the start space is a landing at depth + 1 (its effect pays the salary; passing it is not counted on top). Arriving at another station is not a landing: no `landed` event, an `arrived` event, no further ride. Underground, only the start space's `pass_effect` applies (the Acropolis gives nothing). |
| 13 | §12 trading, §3 HELD | "During their own MANAGE phase the current player may propose any trade." Is that only the normal turn? | Any MANAGE prompt: before rolling, after landing, and in held turns of non-exiled players (DESIGN.md §5: held players still trade). The partner must be active and not exiled; a held partner may trade. Offered cash must be in hand at proposal and is re-checked at acceptance. Upgraded properties cannot be traded; level-0 properties in a district with upgrades can. |
| 14 | §8.2 `free_upgrade` | Cash? Declining? | It needs §9 legality (majority, no own pledged property in the district, below max level) but no cash. If the player has an eligible property and declines, the fallback does **not** apply (§13 default). The fallback applies only when nothing is eligible. |
| 15 | §8.1 `hold` | Does `hold` take `who`? | No: it applies to the acting player only (the parameter list has only `turns`). |
| 16 | §8.6 race | Bonus on re-rolls; roll order. | The lander's +1 applies to the first heat only. Every heat rolls in seat order starting with the lander. Up to 2 re-rolls (3 heats), then the split. |
| 17 | §1 PRNG order | Trial dice and race dice are not named in §1. | They are "dice rolls" and draw from the same PRNG at the moment they happen. Full order: optional seat shuffle, deck shuffles (cards.json order, Fisher–Yates), then every die in the order the game rolls it. Integers 1..6 use rejection sampling (no modulo bias). |
| 18 | §4 unowned property you cannot afford | Prompt or not? | No prompt; event `skipped { what: 'buy', reason: 'cannot_afford' }`. The property stays unowned. |
| 19 | §8.5 ostracised current player | If you ostracise yourself on your own landing. | Your turn continues but your after-landing MANAGE is skipped (exiled players take no MANAGE); your next 2 turns are held. |
| 20 | §11 bankrupt ranking | Score of bankrupt players. | `scoreOf` returns −1 for bankrupt players; the ranking puts every bankrupt player below every active one, later bankruptcies above earlier. Shared places get the same `rank`. |
| 21 | §8.1 `pay` to `each_other` when it bankrupts the payer | One debt or several? | One debt of `sum × creditors`. If unpayable, the creditor is "several players" (§10.2): cash split equally rounded down, remainder to the bank, properties back to the bank. Same as the simulator. |

`board.json` may carry an optional top-level `title` (`{en, el, subtitle?{en, el}}`), exposed as `rules.title` (null when absent). Unknown optional top-level keys in either file are ignored.

No contradictions were found between RULES.md and board.json/cards.json: every number the
rules quote matches the data, and the content passes the engine's validator.

## 2. Bot simulation versus DESIGN.md §6

`tests/game/sim.test.ts`: 1,000 games of `heuristicBot` (200 per player count, a port of the
simulator's policy), invariants checked after every action, plus 300 random-bot fuzz games.
Minutes use DESIGN.md §6's two time models (bot turn 9 s), counted from engine events. Run of
2026-12-04 (finish at the Acropolis, the tile-events session's street events, circuits
11 / 9 / 7 / 6 / 5, upgraded rents 0.48 / 1.28 / 2.08):

| Players | 1 human + bots min (p10–p90) | hot-seat min | rounds (median) | turns/player | held share | ended sunset / bankruptcy / cap | bankruptcies/game (to the bank) | win rate by seat | first finisher wins | Kleos share of winner |
|---|---|---|---|---|---|---|---|---|---|---|
| 2 | 30 (22–35) | 56 | 49 | 47.5 | 12.2% | 81% / 19% / 0% | 0.19 (0.00) | 45 / 56 | 31% | 24% |
| 3 | 30 (25–36) | 68 | 41 | 39.2 | 13.3% | 97% / 4% / 0% | 0.45 (0.01) | 37 / 31 / 33 | 27% | 21% |
| 4 | 29 (24–34) | 73 | 33.5 | 31.3 | 13.7% | 99% / 1% / 0% | 0.66 (0.03) | 33 / 23 / 23 / 22 | 23% | 18% |
| 5 | 30 (24–34) | 79 | 29 | 26.8 | 13.6% | 100% / 0% / 0% | 1.00 (0.04) | 25 / 19 / 19 / 15 / 23 | 22% | 15% |
| 6 | 29 (23–33) | 81 | 24 | 22.8 | 13.4% | 100% / 0% / 0% | 0.97 (0.01) | 20 / 18 / 13 / 15 / 18 / 17 | 20% | 14% |

(Content: after the owner's trim of the +2 Kleos street events. The 4-player seat spread in
this 200-game sample is noise: a separate 1,000-game engine run gave 26 / 26 / 24 / 24.)

These agree with the simulator's 2,000-game run (DESIGN.md §6) within sampling noise (seat
win rates over 200 games have a standard error of about 3 points; the simulator's 2,000-game
rates are within 4 points of fair). Longest consecutive hold: 2 turns in every game; the
safety cap was never reached. The fixed-round figures of the earlier engine run are in the
git history of this file.

## 3. For the UI stage

**Driving the engine.** `createGame` returns a state waiting at the first prompt.
`state.pending` says who must act (`pending.seats`) and what kind of decision it is;
`legalActions(state, seat?)` lists the enumerable choices; `reduce(state, action)` returns
`{ state, events }` or throws `IllegalActionError`. Every action carries `seat`.

| `pending.kind` | Who | Actions |
|---|---|---|
| `manage` (`stage`: `before_roll` / `after_land` / `held`) | current player | `upgrade`, `sell_upgrade`, `pledge`, `unpledge`, `propose_trade`, `done` (in `before_roll`, `done` is "roll the dice") |
| `trade_response` | trade partner | `accept_trade`, `reject_trade` |
| `buy` | lander | `buy`, `decline` |
| `choice` | actor | `choose { option }` |
| `ride` | actor | `ride { to: spaceId \| null }` |
| `decree` | actor | `decree { decree }` |
| `vote` | every non-exiled player still to vote (any order) | `vote { yes }` |
| `defendant` | actor | `accuse { defendant: seat \| null }` |
| `jury` | every juror still to vote | `verdict { guilty }` |
| `ostracism` | every voter still to vote | `ostracize { name: seat \| null }` |
| `ostracism_pick` | actor (≤ 2 voters) | `ostracize { name: seat \| null }` |
| `market` | actor | `market_buy { space }`, `market_compel { space }`, `market_pass` |
| `free_upgrade` | actor | `free_upgrade { space \| null }` |
| `liquidate` | debtor (may not be the current player) | `sell_upgrade`, `pledge`, `auto_liquidate` |

- **Trades are not enumerated** by `legalActions` (unbounded). Use
  `pending.tradePartners`, `tradeable(state, seat)` and `tradeProblem(state, offer)` to build
  and validate an offer.
- **Timers:** `defaultAction(state, seat)` implements RULES.md §13's defaults.
- **Secret ballots:** `pending.ballots` is in the state (needed for save/resume). Render with
  `viewFor(state, seat)`, which hides other seats' ballots, the deck order and the PRNG.
  Ballots are revealed in `vote_result`, `verdict` and `ostracism_result`.
- **Animation and narration:** `moved` carries the whole `path` (space orders) and comes
  before the `passed` events of spaces whose pass effect fires, then `landed` (or `arrived`
  for a metro ride to a station). Every drachma moves in a `money` event (`from`/`to` =
  seat or `'bank'`, `reason`, optional `space`); a test proves cash is fully accounted for by
  these events. `kleos`, `held`, `card_drawn`, `choice_made`, `decree_proposed`,
  `ballot_cast`, `vote_result`, `trial_opened`, `trial_dice`, `verdict`, `ostracism_opened`,
  `ostracism_result`, `ostracised`, `race_rolls`, `race_result`, `bought`, `upgraded`,
  `pledged`, `debt`, `bankrupt`, `property_transferred`, `turn_started`, `round_started`,
  `game_over` are the main narration hooks; `skipped` explains prompts that did not appear.
- **Text:** the state carries compiled rules (ids, kinds, numbers, effects, names) but not
  lore or card text. Look those up in `content/*.json` by space id or card id.
- **Save/resume:** `serialize(state)` / `deserialize(json)`. The saved game is
  self-contained (the compiled rules travel with it), so a content update does not break a
  game in progress.
- **Queries** for display: `scoreOf`, `scores`, `leaders`, `rentOf`, `rentDue`,
  `canUpgrade`, `hasMajority`, `ownsDistrict`, `pledgeValue`, `unpledgeCost`,
  `upgradeCost`, `liquidationValue`, `propertiesOf`.
- **Bots:** `heuristicBot(seed)` and `randomBot(seed)` implement `{ act(state, seat) }`;
  `playGame(state, bots)` runs a headless game. Bots never touch the game PRNG.
- **Sandbox:** `debugApplyEffect(state, effect, seat?)` applies any effect at a MANAGE prompt
  (tests, tutorials). Not for normal play.

**Running the tests.** `npm test` runs the engine tests (`tests/game/**`) together with the
renderer's unit tests; the root `vite.config.ts` includes both, with a 10-minute test timeout
for the 1,000-game simulation (about 15 s in practice).

## 4. Contract changes: finish and arrival events (branch `claude/athens-finish-events`)

This section is the contract for the UI. Everything listed here is new or changed; nothing
else in the public API changed.

### 4.1 `content/board.json`

**Top level `finish`** (new; when absent the engine falls back to the old fixed-round game
and then requires `settings.rounds_by_players`, which the shipped board no longer has):

```jsonc
"finish": {
  "space": "acropolis",                              // id of the finish space
  "circuits_by_players": { "2": 11, "3": 9, "4": 7, "5": 6, "6": 5 },
                                                     // full laps (back to Syntagma) before the final approach
  "kleos": [4, 3, 2],                                // finishing bonus by place; places beyond the list get the last value
  "max_rounds": 120,                                 // safety cap; the game ends by score if reached
  "title": { "en": "", "el": "" },                   // the "you have finished" card
  "text":  { "en": "", "el": "" }
}
```

**Every space has `arrival`** (new), the card shown when a token stops there:

```jsonc
"arrival": {
  "id": "cine_dexameni",                 // unique across the board
  "title": { "en": "", "el": "" },
  "text":  { "en": "", "el": "" },       // says exactly what happens, with the numbers
  "outcome": { "en": "", "el": "" },     // optional one-line result ("Skip a turn, +2 Kleos")
  "effect": { ... },                     // PROPERTIES ONLY. On other spaces the arrival's effect
                                         // is the space's own `effect` (not repeated here).
  "sources": ["https://..."]             // optional, when the text states a fact not in the space's sources
}
```

### 4.2 Compiled rules (`state.rules`, also in `viewFor`)

- `rules.spaces[i].arrival: { id, title: {en,el}, text: {en,el}, outcome: {en,el} | null, effect: Effect | null }`
  for every space; `effect` is already resolved (property arrival effect, or the space's
  effect). A UI renders an arrival card from this alone, no per-space code.
- `rules.finish: { space, order, circuits: Record<'2'..'6', number>, kleos: number[],
  maxRounds, title, text } | null`.
- `settings.rounds_by_players` is now optional (only used when there is no `finish`).

### 4.3 State

- `Player.steps: number` — net spaces walked since the start (forward minus backward). Always
  `steps mod N == pos`. Completed circuits = `floor(steps / N)`.
- `Player.finished: number | null` — finishing place (1 = first) or null.
- `GameState.options.circuits: number | null` — circuits required (null = no finish, plays to
  the round cap). `options.rounds` is now the **safety cap** (`finish.max_rounds`).
- `GameState.finale: { by: Seat; round: number; toPlay: Seat[] } | null` — set when the first
  player finishes; `toPlay` lists the players still to take their one last turn, in order.
- `GameOptions.circuits?: number | null` overrides the circuit count (tests, short games).

### 4.4 Progress (for the UI)

`progressOf(state, seat)` and `progress(state)` (exported from `src/game`), and
`viewFor(...).progress` (one entry per seat):

```ts
interface Progress {
  seat: Seat;
  circuits: number;          // completed circuits (never negative)
  circuitsRequired: number | null;
  finalApproach: boolean;    // all circuits done, walking to the finish
  stepsToFinish: number | null; // spaces left to the finish (null if no finish or finished)
  finished: number | null;   // place, 1 = first
  lastTurn: boolean;         // the finale has started and this player still has their last turn
}
```

`finishOrder(state): Seat[]` lists finished seats in order of arrival.

### 4.5 Rules implemented

- **Circuits.** Any forward move (dice, `move`, `move_to`, metro) adds to `steps`; a backward
  move subtracts. Salary is still paid for passing/landing on Syntagma as before.
- **Final approach and finish.** Once a player has completed the required circuits, the
  first time their token reaches the finish space by any forward move it **stops there**
  (even if the dice, a card or the metro would carry it further; the `moved` path is cut
  and carries `finish: true`). They do not resolve the space's normal arrival (no sunset
  hold); instead: event `finished { seat, place, space, kleos }`, they gain
  `finish.kleos[place-1]` Kleos (last value for later places) and take no more turns. They
  keep their property and still collect rent, vote, sit on juries and can be accused, but
  are not ostracism candidates and do not race.
- **End of the game.** The first finisher starts the **finale** (event `finale_started
  { by, lastTurns }`): every other active player who has not finished gets exactly one last
  turn, in turn order. Anyone who reaches the finish during their last turn finishes too
  (smaller bonus). When the last of those turns ends the game ends with
  `result.reason = 'finish'`. Highest score still wins (unchanged ranking).
  Other endings: `'last_player'` (unchanged) and `'rounds'` (safety cap reached).
- **Arrival events.** On every landing (dice or effect-caused, any depth), event
  `arrival { seat, space, card, owner }` is emitted, then:
  - properties: the usual business first (buy prompt, or rent), **then** the arrival effect.
    It fires for everyone, the owner included; `if_owner` lets a card treat the owner
    differently. Landing on your own or a pledged property still fires it.
  - other spaces: the space's effect, exactly as before (the arrival card describes it).
  - the finish space on the final approach: the finish replaces the arrival.
  Passing a space never fires its arrival.
- **Acropolis (not finishing):** `seq[hold 1, kleos 2]`: "stays to watch the sunset". Passing
  still gives 1 Kleos.
- **Prison of Socrates** (changed so that the two holds close together do not stall a
  player): *accept* = hold 1 + 2 Kleos; *Crito* = pay ₯60, no hold.
- **Rents** at levels 1–3 lowered to 0.48 / 1.28 / 2.08 × price (data only; balance).
- **Bots:** `heuristicBot` judges "late game" by its progress towards the finish (over 60% of
  the steps, or once the finale has started) instead of the round number.
- **Hot seat:** the shipped circuits suit one human against bots; for all-human games pass
  `options.circuits` (3 suggested, DESIGN.md §6).

### 4.5a Save format

`GameState.schema` is now **2** (`SAVE_SCHEMA`, exported). `deserialize` throws
`SaveFormatError` (exported; `found` holds the schema it saw) for a schema-1 save, any other
schema, unreadable JSON, or a save missing the finish fields. It never returns a
half-valid state. A UI with autosave should catch `SaveFormatError`, discard the old save
and offer a new game.

### 4.6 New effect type

| type | parameters | semantics |
|---|---|---|
| `if_owner` | `then` (effect, optional), `else` (effect, optional) | If the acting player owns the space the effect came from (the arrival's space), apply `then`, otherwise `else`. Outside a property (e.g. on a card) `else` applies. |

### 4.7 Events

New: `arrival`, `finished`, `finale_started`, `circuit_completed { seat, circuits, required,
finalApproach }`. Changed: `moved` may carry `finish: true`; `game_over.result.reason` may be
`'finish'`; `game_started.circuits` added. No new prompt kinds: arrival choices use the
existing `choice` prompt, with `ctx.source = { space, arrival }`.

Narration example: `arrival {seat 2, space acropolis, card sunset_from_the_rock}` then
`held {turns 1}` and `kleos {delta 2}` → "Ariadne stays to watch the sunset from the
Acropolis: skips a turn, +2 Kleos" (title and text from `rules.spaces[24].arrival`).
