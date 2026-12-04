# Peripatos — rules

This is the complete rule set, written so it can be implemented as a deterministic state
machine. Numbers in **bold** are read from `content/board.json` (`settings`, `groups`,
`spaces`) and `content/cards.json`; the values shown here are the shipped defaults. Where
this document and `content/tools/simulate.py` disagree, this document is right. The engine
(`src/game/**`) implements this text; its readings of earlier ambiguities are recorded in
`ENGINE_NOTES.md` §1 and were confirmed by the designer on 2026-12-04.

Terms: a **player** is a seat at the table. **Active** means not bankrupt. **₯** is the
drachma. **Kleos** (κλέος, "glory") is a second, non-tradeable score. "The bank" has
unlimited money.

---

## 1. Components and state

Game state is fully described by:

| Field | Meaning |
|---|---|
| `round` | 1-based round number |
| `current` | seat whose turn it is |
| `phase` | see §3 |
| per player | `cash`, `pos` (space order), `steps` (net spaces walked since the start), `kleos`, `hold` (turns still to sit out, ≥0), `exiled` (bool), `bankrupt` (bool), `finished` (finishing place or none) |
| `finale` | once the first player has finished: the players still owed their one last turn (§11) |
| per property | `owner` (seat or none), `level` (0–3), `pledged` (bool) |
| per deck | ordered list of card ids (top first) |
| `rng` | seeded PRNG state |
| `pending` | the decision the engine is waiting for, if any |

Everything random comes from one seeded PRNG, consumed in this order and nowhere else:
(1) at setup, shuffle each deck with Fisher–Yates in the order the decks appear in
`cards.json`; (2) every die the game rolls (movement, trial dice §8.5a, race heats §8.6)
draws one integer in 1..6, at the moment it is rolled, in seat order where several players
roll at once. Integers in 1..6 are drawn by rejection sampling (no modulo bias). An optional
random seat order is drawn before the decks are shuffled. Two games with the same seed and
the same player decisions are identical.

## 2. Setup

1. 2 to 6 players. Seat order is chosen by the players (or at random with the PRNG before
   the decks are shuffled). Seat 0 moves first.
2. Each player starts with **₯1,300** plus **₯100 × seat index** (seat 0: ₯1,300; seat 5:
   ₯1,800), `kleos = 0`, on Syntagma (order 0). The bonus offsets the first-mover
   advantage measured in simulation (DESIGN.md §6).
3. All properties are unowned, level 0, unpledged.
4. **Where it starts and where it ends.** Everyone starts on **Syntagma Square** (order 0).
   The walk ends at the **finish**, the **Acropolis** (`finish.space`, order 24), at sunset.
   Before a player may finish they must complete **C** full circuits of the board (back to
   Syntagma), by player count: 2→**9**, 3→**8**, 4→**8**, 5→**6**, 6→**6**
   (`finish.circuits_by_players`). After the C-th circuit they are on the **final approach**:
   Syntagma → Acropolis, the last stretch of the Panathenaic procession (§11).
   A safety cap of **120** rounds (`finish.max_rounds`) ends the game by score if it is ever
   reached. (A board without `finish` instead lasts `settings.rounds_by_players` rounds.)

## 3. Turn structure

A round is one turn for every active player in seat order. A turn is:

```
START ─┬─ hold > 0 ──► HELD: [MANAGE unless exiled] ; hold -= 1 ; if hold == 0: exiled = false ; END
       └─ hold == 0 ─► MANAGE ─► ROLL ─► MOVE (pass effects) ─► LAND (resolve) ─► MANAGE ─► END
```

- **MANAGE** (§9): the current player may upgrade, sell upgrades, pledge, unpledge and
  propose trades, in any order and as often as they like, then declares they are done.
- **ROLL**: roll **2** dice; the sum is the number of steps. Doubles mean nothing.
- **MOVE**: advance one space at a time along increasing `order`, wrapping from the last
  space to order 0. For every space moved *through* (not the space left, not the space
  reached), apply its `pass_effect` if it has one (§5).
- **LAND**: resolve the space reached (§4).
- **END**: the next active seat that has not finished becomes `current` (during the finale,
  the next player still owed a last turn, §11). After the last seat, `round += 1`.

The game ends (§11) when the finale is over, when only one player is active, or when the
safety cap is reached. All are checked when a turn ends: if another player goes bankrupt during your turn and only
you remain, your turn still finishes first; if you go bankrupt, your turn ends at once
(§10.3) and the check follows.

A player who is **held** (`hold > 0`) does not roll or move. Being held never stops a player
collecting rent, and never stops them voting, racing or being chosen by others, except where
**exile** says so (§8.5).

## 4. Landing

Every space has an **arrival card** (`arrival`: id, title, text): something happens at every
stop. Resolve the space by `kind`:

| kind | resolution |
|---|---|
| `property`, unowned | The player may buy it for its `price` if they can pay in cash. If they cannot afford it they are not asked; if they decline it stays unowned. There is no auction. Then the arrival effect. |
| `property`, owned by another active player, not pledged | The player pays that owner the rent (§6). Then the arrival effect. |
| `property`, own, pledged, or owner bankrupt | No business; the arrival effect still applies. |
| `start` | Apply `effect` (collect the salary, **₯150**). |
| `event`, `card`, `tax`, `rest`, `transit` | Apply `effect` (§8). |

**Arrival effects on properties** (`arrival.effect`) are small and place-specific: a toll or
a gift, a Kleos, a card, a short choice, rarely a one-turn hold. They apply **after** the
business of the space (buying or rent), so a card that moves you away cannot undo a purchase,
and they apply to **every** lander, the owner included (`if_owner`, §8.2, lets a card treat the
owner differently). On the other spaces the arrival card describes the space's own `effect`.
On the final approach, reaching the Acropolis is the finish (§11) and replaces its arrival.

Landing is the only time a space's `effect` or arrival effect applies; passing applies `pass_effect`.
A space reached by an effect is "landed on" exactly as if by dice, unless the effect says
otherwise. To prevent loops, landings nest at most 3 deep: the dice landing is depth 0,
landings caused by effects resolve at depths 1, 2 and 3, and a landing at depth 4 does
nothing. (The shipped content cannot reach depth 4 except through contrived chains.)

## 5. Passing

`pass_effect` applies when a token moves *through* a space by dice, by `move` with positive
steps, or by `move_to` with `pass: true`. It never applies to the space a move starts on or
ends on (ending on it is landing). Backward moves never trigger passing.

Shipped pass effects:

- **Syntagma**: collect the salary, **₯150** (the misthos, the citizen's pay).
- **Acropolis**: gain **1 Kleos** (you walked in the Panathenaic procession). Landing on
  the Acropolis (before the final approach) instead keeps you there to watch the sunset:
  **skip your next turn** (`hold 1`) and gain **2 Kleos**.

**Circuits.** Every forward move (dice, `move`, `move_to`, the metro) adds its length to the
player's `steps`; a backward move subtracts it. Completed circuits are `floor(steps ÷ 44)`.

## 6. Property, rent and districts

Each property belongs to one **district** (`group`). Its rent ladder is
`rent: [r0, r1, r2, r3]`, indexed by `level`.

- Level 0: rent is `r0`, **doubled** if the owner owns every property of the district
  (pledged ones count as owned).
- Level 1–3: rent is `r[level]`. No doubling.
- A pledged property charges no rent. A property whose owner is held or exiled still charges
  rent.

**Majority.** A player holds the **majority** of a district when they own more than half of
its properties: 2 of 2, or 2 or 3 of 3. Majority, not the whole district, is what allows
building (§9). This is deliberate (DESIGN.md §3.4): it makes three-property districts
contestable and keeps games short.

Prices and rents (₯): `rent = [0.12, 0.36, 0.96, 1.56] × price`, rounded (r0 to 2, others
to 10). Upgrade cost is per district. (The upgraded rents were 0.60/1.60/2.60 × price in the
fixed-round game; they were lowered when games grew to 40 turns a player, DESIGN.md §6.)

| District | Properties (price) | Upgrade |
|---|---|---|
| Exarcheia & Neapoli | Neapoli 100, Kallidromiou 100, Exarcheia Sq 120 | 50 |
| Central Market & Psyrri | Athinas 140, Psyrri Sq 160 | 60 |
| Gazi | Gazi Sq 160, Persefonis 180 | 70 |
| Mets & Pangrati | Mets 200, Varnava 180, Spyrou Merkouri 180 | 90 |
| Koukaki | Veikou 200, Dimitrakopoulou 220 | 100 |
| Thiseio & Monastiraki | Apostolou Pavlou 260, Ifestou 220, Adrianou 240 | 110 |
| Plaka | Anafiotika 260, Tripodon 300, Kydathineon 280 | 130 |
| Makrygianni | Makrygianni St 340, Dionysiou Areopagitou 400 | 150 |
| Kolonaki | Voukourestiou 360, Kolonaki Sq 400, Dexameni 320 | 170 |

`board.json` is authoritative for every number.

## 7. Kleos

Kleos is gained and lost only through effects. It cannot go below 0, cannot be traded,
bought, pledged or given away, and is never lost through bankruptcy proceedings. At the end
each Kleos is worth **₯50** of score (`settings.kleos_value`). It also breaks ties (§11).

## 8. Effects

Every `effect` and `pass_effect` is a JSON object with a `type`. The set is closed: an
engine must reject content with any other type. The acting player ("you") is the player
whose landing, passing or card caused the effect.

**Targets.** Where an effect takes `who`, it means:
`"self"` (default) you; `"all"` every active player, you first then in seat order after
you; `"others"` every other active player in seat order after you; `"leader"` every active
player whose score (§11) equals the highest score (ties: all of them). Inside a `seq`, the
leaders are determined **once, when the `seq` starts**, and every step uses that same set
(so in the Trierarchy the leader who pays is the leader who gains the Kleos).

**Paying.** A **compulsory** payment (rent, taxes, cards, fines, Crito's bribe, any `pay`
or `collect from` effect) that the payer cannot cover in cash goes through §10 (raising
money, then bankruptcy). **Voluntary** spending (buying on landing, a metro fare, an Agora
purchase, upgrades, unpledging, cash offered in a trade) must be covered by cash in hand: a
player is only offered what they can afford, and a ride or market prompt with nothing
affordable is skipped. Payments by several players are made one at a time in target order.

**Rounding.** A computed amount that is not a whole number of drachmas is rounded up to
the next ₯10; whole-drachma results stay as they are (a ₯35 upgrade refund is ₯35). Explicit
rules win: unpledging and compulsory purchase always round up to ₯10, a race split rounds
down to ₯10.

### 8.1 Contract types

| type | parameters | semantics |
|---|---|---|
| `collect` | `amount` (default 0), `per_property` (default 0), `who` (default self), `from` (default `"bank"`) | For each target: compute `amount + per_property × properties the target owns`. `from: "bank"`: the bank pays the target. `from: "each_other"`: every other active player pays the target that sum. `from: "leader_ahead"`: let L be the other active player with the highest score (ties: the first in seat order after the target); if L's score is strictly higher than the target's, L pays the target the sum, otherwise nothing happens. |
| `pay` | `amount`, `per_property`, `per_level` (all default 0), `who` (default self), `to` (default `"bank"`) | For each target: compute `amount + per_property × properties owned + per_level × total upgrade levels owned`. `to: "bank"`: pay the bank. `to: "each_other"`: pay that sum to every other active player; this is one debt of `sum × number of creditors`, and if it is unpayable the creditor is "several players" (§10.2). A sum of 0 does nothing. |
| `hold` | `turns` | Applies to the acting player only (no `who`). `hold := max(hold, turns)`. The player sits out that many of their following turns (§3). Their current turn continues normally. |
| `move_to` | `target` (space id, or `"next:<kind>"`), `pass` (default true) | Move forward to the target: the distance is `(target − pos) mod N`, or `N` if that is 0. `"next:transit"` is the first space of that kind strictly ahead. If `pass` is true, pass effects apply on the way (§5), including the salary; if false, none do. Then land on the target (§4). |
| `draw` | `deck` | Take the top card of the deck and put it at the bottom of that deck **immediately**, then apply its `effect` as if it were yours. |
| `toll` | `space`, `multiplier` (default 1) | If the named property is owned by another active player and not pledged, pay its owner its current rent × `multiplier`. Otherwise nothing. (Defined for content authors; not used by the shipped decks.) |
| `choice` | `options`: list of `{id, en, el, effect}` | You choose exactly one option and its effect is applied. Every shipped choice has an option you can always take. |

### 8.2 Added types

| type | parameters | semantics |
|---|---|---|
| `kleos` | `amount` (may be negative), `who` (default self) | Each target's Kleos changes by `amount`, floored at 0. |
| `move` | `steps` (non-zero integer) | Positive: move forward that many spaces; pass effects apply. Negative: move backward that many spaces (wrapping below 0 to the end of the board); nothing is passed, no salary. Then land. |
| `seq` | `effects`: list | Apply each effect in order, with `leader` bound once at the start (§8, Targets). If you go bankrupt part-way, stop. |
| `none` | — | Nothing happens. |
| `release_pledges` | `who` (default self) | Every pledged property owned by each target becomes unpledged at no cost. |
| `free_upgrade` | `fallback` (effect) | You may add one level to one property you could legally upgrade (§9: majority, none of your properties in that district pledged, below level 3), without paying. If you have none, apply `fallback` instead. If you have one and decline, nothing happens (the fallback does not apply). |
| `ride` | `fare` | §8.3 |
| `vote` | `decrees`: list of `{id, en, el, effect}` | §8.4 |
| `trial` | `fine`, `penalty` | §8.5a |
| `ostracism` | `turns`, `kleos` | §8.5 |
| `race` | `prize`, `kleos` | §8.6 |
| `market` | `premium` | §8.7 |
| `if_owner` | `then`, `else` (effects, both optional) | If you own the space this effect came from (an arrival card's space), apply `then`; otherwise (unowned, owned by another player, or the effect did not come from a property, e.g. a card) apply `else`. |

### 8.3 `ride` — the metro (Omonia, Monastiraki, Akropoli)

You may decline, or pay **₯20** in cash (voluntary spending, §8) to the bank and ride to
any other `transit` space or to the start space. If you cannot pay the fare you are not
asked. You move forward along the board to the destination. Underground, only the start
space's `pass_effect` applies (the salary, if you pass Syntagma); the Acropolis gives
nothing. Arriving at another station is **not** a landing: nothing happens and no further
ride is offered. Arriving at Syntagma **is** a landing (one level deeper, §4): its effect
pays the salary, and passing it is not counted on top.

### 8.4 `vote` — the Pnyx assembly

1. You choose one decree from the list.
2. Every active player who is not exiled votes yes or no, including you, in any order. The
   engine collects votes privately and reveals them together.
3. If yes votes are strictly more than no votes, the decree's effect is applied with you as
   the acting player; otherwise nothing happens.

Shipped decrees: **Theorikon** (every player collects ₯50), **Eisphora** (every player pays
₯25 per upgrade level), **Trierarchy** (the leader pays ₯150 and gains 2 Kleos),
**Seisachtheia** (every pledged property is released free).

### 8.5a `trial` — the Areopagus

1. You may name one other active player as defendant, or decline (nothing happens).
2. The **jury** is every active, non-exiled player other than you and the defendant. Each
   juror votes guilty or innocent, privately, revealed together.
3. With no jurors (two-player game, or everyone else exiled), you and the defendant each
   roll one die, you first; guilty if your roll is strictly higher.
4. Guilty if guilty votes are strictly more than innocent votes. **A tie acquits** (in
   Aeschylus, when the votes at Orestes' trial are tied, Athena's vote frees him).
5. Guilty: the defendant pays you the `fine` (**₯100**). Acquitted: you pay the defendant
   the `penalty` (**₯50**) for a failed prosecution.

### 8.5 `ostracism` — Kerameikos

1. **Voters** are the active players who are not exiled, including you. **Candidates** are
   the active players who are not held (`hold == 0`; you, the lander, are never held at this
   point), have not finished, and are not **returning**; a returning player is immune even when the ostracism
   is on their own landing. Exiled players are held, so never candidates. A player is **returning** from the moment a
   held turn brings their `hold` to 0 until the end of their next turn. Nobody can therefore be held for more than 2 turns
   in a row by the shipped content.
2. The number of voters (after removing exiled players) decides the procedure. With **3 or
   more voters**: every voter privately writes the name of one candidate other than
   themselves, or abstains; a voter whose only candidate would be themselves abstains
   automatically and is not asked. Votes are revealed together. The candidate with the most
   votes is ostracised if they have strictly more votes than any other candidate **and** at
   least ⌈voters ÷ 2⌉ votes (3 voters: 2; 4: 2; 5: 3; 6: 3). Otherwise nobody is.
3. With **2 voters or fewer**: you alone may ostracise one other candidate, but only one
   whose score (§11) is strictly higher than yours. (In a two-player game this makes
   ostracism a weapon of the trailing player only.)
4. The ostracised player (who may be you): `hold := max(hold, 2)`, `exiled := true`, and
   Kleos changes by `kleos` (**−1**). If it is you, your turn continues but your
   after-landing MANAGE is skipped (exiles take no MANAGE), and your next 2 turns are held.
5. **Exile**: while exiled a player keeps all property and still collects rent (Athenian
   law did not confiscate an ostracised man's property), but does not take MANAGE phases,
   cannot be offered or accept trades, does not vote, sit on juries or race, and cannot be a
   candidate for another ostracism. Exile ends when `hold` reaches 0.
6. **Who gets exiled.** Ostracism is a vote of the table, not an automatic penalty on the
   leader. A leader who is held, returning or already exiled is not a candidate, so the vote
   can fall on the next player instead. This is intended (see DESIGN.md §5).

### 8.6 `race` — Panathenaic Stadium

1. The field is every active player whose `hold` is 0, who is not exiled and has not
   finished, plus you.
2. Each runner rolls one die, in seat order starting with you; you add **+1** (you chose to
   enter) in the first heat only.
3. The single highest total wins `prize` (**₯100**) from the bank and `kleos` (**1**).
4. If several share the highest total, only they roll again (no bonus, seat order starting
   with you), up to 2 re-rolls (3 heats in all).
   If still tied, each of them collects `prize ÷ number tied`, rounded **down** to ₯10, and
   no Kleos.

### 8.7 `market` — the Ancient Agora

Choose one, or pass:

- **(a)** Buy any one unowned property on the board at its price.
- **(b) Compulsory purchase.** Buy one property owned by another active player, paying its
  owner `price × premium` (**×1.5**, rounded up to ₯10). Allowed only if the property is
  level 0, not pledged, its owner is not exiled, and its owner does **not** own every
  property of its district.

### 8.8 Choices on specific spaces (data, listed for clarity)

- **Prison of Socrates** (`choice`): *Accept the verdict*: hold 1, gain 2 Kleos. *Crito's
  offer*: pay ₯60 and walk out (no hold). (It held 2 / 1 turns in the fixed-round game; it
  was softened because the Acropolis, three spaces earlier, now holds too: DESIGN.md §5.)
- **Acropolis** (`seq`): hold 1, gain 2 Kleos (the sunset); on the final approach, §11.
- **Lycabettus**: *Chapel*: gain 1 Kleos. *Athena's rock*: move to the Acropolis without
  passing anything (no salary) and land there (the sunset: hold 1, 2 Kleos; on the final
  approach this finishes your walk).
- **Polytechnic**: *Bread* collect ₯60; *Education* draw a Mythos card; *Freedom* gain 1 Kleos.
- **Theatre of Dionysus**: *Tragedy* gain 1 Kleos; *Comedy* collect ₯80 from the leader if
  they are ahead of you (`from: "leader_ahead"`).
- **Temple of Olympian Zeus** (`tax`): pay ₯20 + ₯25 per upgrade level you own.
- **National Garden** (`rest`): nothing.

## 9. Managing property (MANAGE phase)

During MANAGE (never while exiled), in any order, any number of times:

- **Upgrade** a property you own: allowed if you hold the majority of its district (§6),
  none of *your* properties in that district is pledged, and its level is below **3**. Pay
  the district's `upgrade_cost` to the bank; level += 1. There is no even-building rule.
- **Sell an upgrade**: level −= 1; receive **50%** of the upgrade cost.
- **Pledge** a property at level 0 (set up a *horos*, the boundary stone that marked
  mortgaged land in Athens): receive **50%** of its price. It charges no rent while
  pledged.
- **Unpledge**: pay **55%** of its price, rounded up to ₯10.
- **Trade** (§12).

## 10. Debt and bankruptcy

When a player owes more than their cash:

1. If cash plus the full liquidation value (every upgrade sold, every property pledged)
   covers the debt, they must raise money by selling upgrades and pledging properties, in any
   order they choose (the engine may offer "auto": sell upgrades highest level first,
   cheapest district first, then pledge level-0 properties cheapest first). The payment is
   made as soon as their cash covers it. The debtor may not be the current player.
2. If even full liquidation cannot cover the debt, they are not asked: they are liquidated
   automatically (all upgrades sold, everything pledged, the bank paying them) and are
   **bankrupt**: they pay all their cash to the creditor. If the creditor is one player,
   that player receives all their properties, pledged and at level 0. If
   the creditor is the bank, or several players, the properties return to the bank
   (unowned, unpledged, level 0) and the cash is split equally among the creditor players,
   rounded down, remainder to the bank.
3. A bankrupt player leaves the game: no more turns, no votes; their seat is skipped. If it
   was their turn, the turn ends at once.

## 11. The finish, end of game, score, winner

**The final approach.** A player who has completed the C circuits of §2 is on the final
approach. The first time any forward move (dice, a card, the metro) would bring their token
to or past the finish space, the token **stops at the finish**: the rest of the move is lost,
nothing beyond is passed. They **finish**:

1. Their finishing place is 1 + the number of players who have already finished. They gain
   `finish.kleos[place − 1]` Kleos: **4** for the first, **3** for the second, **2** for every
   later one (the last value repeats). The Acropolis's own arrival (the sunset hold) does not
   apply.
2. Their walk is over: they take no more turns. They keep their property and still collect
   rent, vote and sit on juries, and they can be accused; they are no longer ostracism
   candidates and do not race. Any hold or exile ends.
3. If they are the **first** to finish, the **finale** begins: every other active player who
   has not finished takes exactly **one last turn**, in turn order starting after the
   finisher. Anyone who reaches the finish on their last turn finishes too (rule 1).

**End of the game.** The game ends when the last of those last turns ends (or at once, if
nobody else is owed one), when only one player is active, or when the safety cap of §2 is
reached; all are checked at the end of a turn (§3).

**Why this ending.** Every player gets the same number of turns give or take one, the first
arrival is rewarded but not decisive (it wins only about as often as any seat, DESIGN.md §6),
and the last round is a race to reach the gate before the sun goes down.

**Score** = cash + Σ price of owned unpledged properties + Σ (price − pledge value) of
pledged properties + Σ levels × the district's upgrade cost + Kleos × **50**.

Score is public and recomputed whenever needed ("leader", "ahead of you").

When the game ends, the winner is the active player with the highest score (finishing is
rewarded only through its Kleos); ties go to more Kleos, then remain shared (tied
players get the same rank). Bankrupt players have no score (−1 in the engine) and rank below
all active players, later bankruptcies above earlier ones.

## 12. Trading

During any of their own MANAGE prompts (before rolling, after landing, or in a held turn
when not exiled) the current player may propose any trade to one other active, non-exiled
player (a held partner may trade): any combination of cash and properties, each side.
Offered cash must be in hand when proposed and is checked again on acceptance. Kleos and
hold turns cannot be traded. Upgraded properties cannot be traded (sell the upgrades first); level-0 properties in a
district that has upgrades elsewhere can.
Pledged properties can, and stay pledged. The other player accepts or rejects; there is no
counter-offer inside one proposal (they can make their own on their turn). Trades are
otherwise unrestricted.

## 13. Decisions the engine must ask for

For implementers, the complete list of inputs a player gives:

| Decision | When | Default if a timer expires |
|---|---|---|
| buy / decline | landing on unowned property | decline |
| choose option | `choice` (spaces, cards and arrival cards) | first option |
| ride destination / decline | `ride` | decline |
| choose decree | `vote` | first decree |
| yes / no | `vote`, every voter | no |
| name defendant / decline | `trial` | decline |
| guilty / innocent | `trial`, every juror | innocent |
| ballot (name / abstain) | `ostracism`, every voter | abstain |
| market action | `market` | pass |
| free upgrade target | `free_upgrade` | none (then fallback does not apply) |
| manage actions, done | MANAGE | done |
| accept / reject | trade proposal | reject |
| liquidation choices | §10 | auto |

## 14. Content rules (checked by `content/tools/validate`)

- Space ids and card ids are unique; `order` runs 0..N−1 with no gaps; `start` is order 0.
- Every `effect`/`pass_effect` type, recursively (inside `choice`, `seq`, `vote`,
  `free_upgrade.fallback`), is one of §8.1–8.2.
- Every space and card has non-empty `en` and `el` names/titles, `lore.en`, `lore.el` and
  at least one source.
- Every space has an `arrival` card with a unique snake_case id and non-empty `en`/`el` title
  and text; property arrival cards carry an `effect`, other spaces' do not (their `effect`
  is used). Optional `sources` are valid URLs.
- `finish` names a space other than the start, gives circuits for 2 to 6 players, a non-empty
  `kleos` list, a positive `max_rounds`, and an `en`/`el` title and text.
- `content/howto.json` (the in-game "how to play") has 1 to 8 sections with unique ids, each
  with an English and Greek title and a plain-text body of at most 120 words; it summarises
  this document and must not contradict it.
- Every coordinate lies inside the map extent (lat 37.9520–37.9960, lon 23.7020–23.7640),
  and consecutive spaces (including last → first) are at most about 700 m apart.
