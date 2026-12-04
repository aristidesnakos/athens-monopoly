# Peripatos — game design

**Peripatos** (Περίπατος), *A walk through Athens / Ένας περίπατος στην Αθήνα*, is the
working title; the final name is still open (§8). This document is the
design rationale; `RULES.md` is the implementable specification and `content/board.json`
and `content/cards.json` are the data.

## 1. The concept in one paragraph

Two to six players walk a 44-stop circuit through real central Athens, starting at
Syntagma Square and, after a set number of circuits, ending at the gate of the Acropolis
at sunset. Along the way they buy streets and squares in nine real districts,
from student Exarcheia to the marble pavements under the Acropolis, and build on them.
But Athens was the city that invented the assembly vote, the jury and the ostracism, and
here those institutions *are* the board: land on the Pnyx and you put a decree to the
vote of everyone at the table; land at the Areopagus and you can drag a rival to trial;
land in the Kerameikos and the table writes names on potsherds to send the leader into
exile. Money is not the only score: **Kleos**, glory, is earned by walking under the
Acropolis, accepting Socrates' fate, winning at the Panathenaic Stadium or staging a
tragedy, and it counts at the end. Something happens at every stop: each street has its own
small arrival event (a coffee in Kolonaki, a bargain at the flea market, the open-air cinema
at Dexameni). When the first walker reaches the Acropolis, everyone else has one last turn,
and the richest-and-most-glorious citizen wins. One human against three bots plays in about
about 30 minutes.

## 2. Player experience

**A turn** is short: roll two dice, walk your token through the streets (the map pans
with you), and the place you stop on speaks: a sentence or two of lore, read aloud, then
a decision. Most turns are a purchase or a rent payment; roughly one turn in four is a
civic event or a card.

**The arc of a game.**

- *Opening (first lap).* Everyone buys. The first stretch after Syntagma is the dearest
  part of the city (Kolonaki), the next the cheapest (Exarcheia), so players immediately
  feel the city's geography in their wallets. Card and event spaces introduce the
  cultural rules one by one.
- *Middle.* Players hold majorities in districts and start building. The Agora lets a
  player force-buy the property that completes a majority; the Pnyx and Areopagus start
  to be used as weapons; the leader begins to be ostracised.
- *End.* The progress bar fills up: players on their final approach walk Syntagma →
  Kolonaki → Exarcheia → the Agora → the Acropolis, the last stretch of the Panathenaic
  procession, and the token stops at the gate whatever it rolls. The first to arrive takes
  +4 Kleos and starts the sunset: everyone else gets one last turn to reach the gate too
  (+3, then +2) or to squeeze out a last rent. Then the scores are counted.

**Table moments we designed for:** the hush of the ostracism count; the 2-player
Areopagus dice-off; a trailing player staging a comedy at the leader's expense; the
choice in the prison cell; someone carrying Athena's rock from Lycabettus straight to the
Acropolis, skipping half the city.

## 3. How it differs from a classic property-trading board

The genre is familiar on purpose (buy, rent, build, trade, go broke). What is new:

1. **The board is a real route, not an abstract square.** Every space is a real place,
   with real coordinates, and consecutive spaces are a short walk apart (at most 679 m,
   14.4 km for the whole loop). The route follows the Panathenaic Way from the Kerameikos
   through the Agora to the Acropolis, as the ancient procession did.
2. **Prices follow the city, not the board position.** Kolonaki is dear and comes first;
   Exarcheia is cheap and comes next; Makrygianni and Plaka, under the Acropolis, are dear
   and come late. There is no "cheap side" and "expensive side".
3. **A walk with a finish, and a score, not elimination.** You start at Syntagma and
   your walk ends at the Acropolis after a set number of circuits (5 to 9 by player count).
   The first arrival ends the game for everyone one turn later, so it reliably fits a slot.
   Bankruptcy still happens (about 0.1–0.8 per game), but the usual ending is the sunset.
4. **Two currencies.** Drachmas and Kleos (worth ₯50 each at the end). Kleos cannot be
   bought or traded, so the cultural spaces matter to the winner (7–15% of the winner's
   score in simulation).
5. **Majority, not monopoly.** You may build in a district once you hold more than half of
   it (2 of 2, or 2 of 3). Rent doubles only for a whole district. Without this rule the
   three-property districts were completed in only 5–15% of simulated games and games
   stagnated; with it, 58–83% of them have a majority holder by the end. It also fits the
   theme: in Athens, the majority decides.
6. **Civic institutions are mechanics.** Voting (Pnyx), juries (Areopagus), ostracism
   (Kerameikos), compulsory purchase (Agora) and races (Stadium) involve every player, not
   only the one whose turn it is, so nobody is idle for long.
7. **Passing matters, not only landing.** Passing Syntagma pays the salary; passing the
   Acropolis gives Kleos, as the owner asked ("passing the Acropolis triggers something").
8. **Holds are short and the prison offers a choice:** nobody sits out more than two turns in a row (§5).
9. **No auctions, no doubles rule, no "free parking" jackpot, no jail-escape cards.**
   Declined properties simply stay unowned (and can be bought later from anywhere at the
   Agora). Fewer rules, faster turns, nothing borrowed from the Hasbro board.
10. **The metro.** Three station spaces let you pay a fare and ride underground to another
   station or to Syntagma, skipping everything in between.
11. **Turn-order compensation.** Later seats start with ₯100 more per seat, which removed
    the measured first-mover advantage (§6).

None of the board layout, space sequence, card texts, tokens or names of that game are
used. Tokens are for Stage 2 to design; suggestions: an owl, an amphora, a trireme, a
tripod, a kite (Clean Monday), a periptero kiosk.

## 4. Signature cultural mechanics

Every special space's rule follows from what the place is or was.

| Place | Rule | Why |
|---|---|---|
| **Syntagma Square** (start) | Passing or landing pays the salary, ₯150. | The square of the constitution and of Parliament: the state pays its citizens (the ancient *misthos*). |
| **Acropolis** (Propylaea) | **Passing** gives 1 Kleos; **landing** keeps you to watch the sunset: skip your next turn, +2 Kleos. **The finish**: on your final approach the token stops here and your walk ends (+4 / +3 / +2 Kleos by place). | The Panathenaic procession carried Athena's robe up through the Propylaea: it is where the city's own procession ended, so it is where ours ends. The sunset hold is the owner's example: "you get stuck there because you end up just looking at the sunset." |
| **Prison of Socrates** | Choose: *accept the verdict* (1 turn, +2 Kleos) or *Crito's offer* (bribe the guards ₯60 and walk out). | Socrates refused Crito's plan to bribe the guards and escape; taking it here is the cheaper, less glorious way out. Lore says plainly that the attribution of these rock-cut rooms is traditional. Softened from 2 / 1 turns because the Acropolis, three spaces earlier, now holds too (§5). |
| **Pnyx** | Propose one of four decrees (Theorikon, Eisphora, Trierarchy, Seisachtheia); every player votes; strict majority passes. | The Assembly met here; "Who wishes to speak?" |
| **Areopagus** | Accuse a rival; the other players are the jury; a tie acquits; a failed prosecution costs you. | Athens's homicide court; in Aeschylus, Athena presides at Orestes' trial. Athenian prosecutors were penalised for frivolous cases; we keep the spirit (₯50). |
| **Kerameikos** | Ostracism: every player writes a name; the most-named (with a quorum) is exiled for 2 turns, loses 1 Kleos, but keeps property and rent. | Thousands of ostraka were found here and in the Agora; ostracised Athenians kept their property. It is the table's brake on a runaway leader: the leader was exiled in 81–100% of simulated ostracisms that exiled anyone (see §5). |
| **Ancient Agora** | Market day: buy any unowned property anywhere, or force-buy a rival's undeveloped property for 150% (not one that completes their own district). | The marketplace of the city; the Stoa of Attalos was a colonnade of shops. |
| **Panathenaic Stadium** | Everyone races (one die each, lander +1); winner takes ₯100 and 1 Kleos. | The stadium of the Panathenaic Games and of the 1896 Olympics. |
| **Tower of the Winds** | Draw from the eight-card *Anemoi* deck, one card per wind carved on the tower, each acting in character (Boreas pushes you back, Kaikias brings hail damage per building, Zephyros brings spring). | Andronikos' clock tower with the eight wind reliefs. |
| **Theatre of Dionysus** | *Tragedy*: +1 Kleos. *Comedy*: the leader, if ahead of you, pays you ₯80. | Aristophanes mocked Cleon, the most powerful man in the city, on this stage. |
| **Mount Lycabettus** | *Chapel*: +1 Kleos, or *Athena's rock*: jump straight to the Acropolis. | Myth: Athena dropped the rock she was carrying to the Acropolis. |
| **Polytechnic** | Choose *Bread* (₯60), *Education* (draw Mythos), *Freedom* (+1 Kleos). | The 1973 uprising's slogan, "Bread, Education, Freedom". |
| **Temple of Olympian Zeus** | Tax: ₯20 + ₯25 per upgrade you own. | It took 638 years to finish: big builders pay for public works. |
| **Metro (Omonia, Monastiraki, Akropoli)** | Ride underground for ₯20 to another station or Syntagma. | Real stations; their archaeological displays are in the lore. |
| **National Garden** | Rest. Nothing happens. | The shady refuge. |
| **Horos stones** | Pledging (mortgaging) is called setting a *horos*; the Pnyx decree *Seisachtheia* and the card *Solon Lifts the Burden* release them free. | Solon's reforms cancelled the debts the horoi marked. |

### Arrival events: something happens at every stop

Every one of the 44 spaces has an arrival card (`arrival` in `board.json`: id, EN/EL title
and text, effect). On the 21 non-property spaces the card describes the space's own rule. On
the 23 streets and squares it is a small event drawn from what the place is, applied
**after** buying or paying rent and for **every** lander, owner included:

| Street | Event | | Street | Event |
|---|---|---|---|---|
| Voukourestiou | jewellers: pay ₯30 (owner collects ₯30) | | Ifestou | flea-market find: +₯30 |
| Kolonaki Sq | coffee, and be seen: pay ₯20 | | Adrianou | citizen Hadrian: +1 Kleos |
| Dexameni | Cine Dexameni: *stay for the late show* (skip a turn, +1 Kleos) or walk on | | Anafiotika | lost in the nameless lanes: back 1, to the Tower of the Winds |
| Neapoli | housewarming: +₯20 | | Veikou | corner bakery: pay ₯10 |
| Kallidromiou | balcony concert: tip ₯10 | | Dimitrakopoulou | Friday street market: +₯20 |
| Exarcheia Sq | second-hand books: +₯20 | | Makrygianni | the general's Memoirs: draw Mythos |
| Athinas | bargain at the Varvakeios: +₯20 | | Dionysiou Areopagitou | Acropolis Museum: pay ₯20, +1 Kleos |
| Psyrri Sq | dinner and music: pay ₯20 (owner collects ₯40) | | Tripodon | choregic monument: pay ₯30, +1 Kleos |
| Gazi Sq | Gazi nights: pay ₯20 | | Kydathineon | Aristophanes' street: the leader, if ahead, pays you ₯20 |
| Persefonis | Technopolis festival: +1 Kleos | | Mets | a round at the brewery: pay ₯10 to each other player |
| Apostolou Pavlou | carried down to the Agora: forward 1 | | Varnava | strength of Herakles: run on to the Stadium |
| | | | Spyrou Merkouri | the mayor's grant: +₯30 |

Design rules: most resolve with no prompt (one choice, Dexameni); the money is small
(₯10–40) and roughly balanced (the 23 events net about −₯1.5 per street landing for a visitor at 4 players); three
move you on to a neighbouring civic space, which links the streets to the institutions next
door; there is one hold, and it is voluntary. "After the business" keeps the purchase
decision first and clean, and means a card that moves you cannot undo a purchase. Firing for
the owner too keeps the board's text true for everyone ("something happens at every stop");
`if_owner` gives two streets a landlord's side.

Decks: **Mythos** (16 cards: myth, history, philosophy), **Polis** (16 cards: modern city
life, from the laiki and name days to Ochi Day and the Authentic Marathon), **Anemoi**
(8 cards, the winds).

## 5. Holds: fun, short, chosen

The owner asked that the Prison of Socrates hold a player for a number of turns. Being
removed from play is the least fun thing a board game can do, so:

- Every hold is at most 2 turns (sunset at the Acropolis: 1; prison *accept*: 1; Cine
  Dexameni, voluntary: 1; plague card: 1; exile: 2).
- A held player still collects rent, still votes and still trades (except in exile), so
  they stay in the game.
- A player just back from a hold cannot be ostracised before their next real turn. This
  rule was added after simulation found rare cases of 4 consecutive lost turns (released
  from exile, then immediately ostracised again).

**The Acropolis and the prison, three spaces apart.** With the sunset hold added, the old
prison (accept 2 turns, Crito 1) made a dull stretch common: in simulation (4 players,
1,000 games) **21%** of players were held in 3 or more of 4 consecutive turns at least once.
With the prison softened (accept 1 turn, Crito walks out) that falls to **12%**, the same as
removing the Dexameni hold entirely would give (10%). The prison keeps its dilemma (glory
and a lost turn, or ₯60 and freedom) and the sunset stays as the owner asked.

Measured (2,000 games each, §6): no player was ever held more than **2 turns in a row**.

**Ostracism and the held leader (designer decision, 2026-12-04).** Because held, returning
and exiled players are not candidates, a leader sitting in the Prison of Socrates or just
back from exile cannot be ostracised, and the table's vote may then fall on the next player.
In simulation this happens in 2% (3 players), 11% (4p), 16% (5p) and 19% (6p) of ostracisms
that exile anyone; the engine's own bots measured 13% at 4 players. **This is intended.**
Ostracism is a vote of the table, not an automatic tax on the leader: real players can
abstain, and the quorum (⌈voters ÷ 2⌉) means a non-leader is only exiled if half the table
agrees. The leader's temporary immunity is the price of the two-turn cap, and it gives the
prison a second, strategic use (accepting Socrates' verdict keeps you off the potsherds).
The bots' rate overstates it, because they always name the richest candidate.

## 6. Balance: method and results

`content/tools/simulate.py` plays complete games with simple bot players that follow
`RULES.md`: buy when they can keep a ₯80 reserve, build whenever they hold a majority,
offer trades to complete districts (the partner accepts only if the trade is worth it to
them, by the same rule as the engine's `heuristicBot`), vote by self-interest, ostracise
and accuse the leader, choose options by rough value. It reads `board.json` and `cards.json` directly, so any
content change can be re-tested in seconds. Bots are not people: they trade less
cleverly and vote more predictably, so treat the numbers as the shape of the game, not a
forecast.

**Game-length model.** Minutes are estimated from what happens in each simulated game, in
two ways. *One human against bots* (the main mode, owner's brief): the human takes 25 s per
turn (roll, watch the walk, read the arrival card, decide), each bot **9 s** (dice, walk
animation and cards, measured in the real UI on 2026-12-04; an earlier estimate of 4 s made
the first circuit counts too long); a held turn 5 s / 3 s; plus 5 s per purchase decision,
6 s per choice and 8 s per card read by the human, 3 s per card a bot draws, 10 s per
table-wide vote and 5 s per race. *All at one table* (hot seat, the original model): 22 s per
normal turn, 6 s per held turn, +10 s per purchase decision, +15 s per card read aloud, +8 s
per choice, +45 s per table-wide vote, +20 s per race, +30 s per trade. Both are assumptions
to be checked in a real playtest.

### Results (seed 1, 2,000 games per player count, 2026-12-04, finish at the Acropolis)

Circuits before the final approach: 2p **9**, 3p **7**, 4p **6**, 5p **5**, 6p **5**.

| Players | 1 human + bots, median min (p10–p90) | All at one table, median min | Turns per player | Ended by sunset / bankruptcy | Bankruptcies/game | Win rate by seat | First finisher wins | Kleos share of winner |
|---|---|---|---|---|---|---|---|---|
| 2 | 29 (24–33) | 53 | 46.8 | 94% / 6% | 0.06 | 46 / 54 | 50% | 25% |
| 3 | 28 (23–32) | 62 | 36.3 | 99.5% / 0.5% | 0.18 | 32 / 33 / 35 | 36% | 21% |
| 4 | 28 (24–33) | 71 | 30.9 | 99.9% / 0.1% | 0.38 | 22 / 24 / 27 / 27 | 25% | 17% |
| 5 | 28 (23–32) | 75 | 25.9 | 100% / 0% | 0.48 | 18 / 19 / 22 / 21 / 20 | 20% | 15% |
| 6 | 32 (27–36) | 87 | 25.5 | 100% / 0% | 0.81 | 15 / 17 / 17 / 17 / 17 / 16 | 17% | 13% |

The safety cap (120 rounds) was never reached; every game terminated. The engine's own
1,000-game bot run (`tests/game/sim.test.ts`, `ENGINE_NOTES.md` §2) agrees within sampling
noise: 1 human + bots 29 / 28 / 29 / 29 / 31 minutes, bankruptcies 0.07 / 0.19 / 0.35 / 0.45
/ 0.86 per game, at most 2 consecutive held turns.

What the numbers say:

- **Length.** One human with 1 to 5 bots plays in a median 28–32 minutes (p90 ≤ 36), the
  middle of the 25–40 minute target, in 25–47 turns per player (4 players: 31 turns each,
  32 rounds).
- **The ending.** 94–100% of games end at the sunset. The first finisher wins about its fair
  share (25% at 4 players, 50% at 2): the +4 Kleos rewards the arrival but does not decide
  the game. On average 1.0–1.2 players finish (a second arrival on a last turn happens in
  2% of 2-player games and up to 21% at 5–6 players).
- **No runaway first player.** Seat win rates are within 3 points of fair at every count
  (the ₯100-per-seat bonus is unchanged).
- **No bankrupt-by-events spiral.** Bankruptcies to the bank (taxes, events, cards) are
  0.01–0.03 per game in the engine run; almost all bankruptcies are rent. Bankruptcies
  overall (0.06–0.81 per game) are a little below the fixed-round game's 0.2–0.7; the
  upgraded-rent cut of tuning step 11 was kept because the tile-events work is about to make
  the street events bigger, which will move money again (re-check then).
- **Holds.** 3.1–4.9 held turns per player per game (about 12% of turns, most of them the
  fast sunset turns); 8–10% of players are ever held in 3 of 4 consecutive turns (§5).
- **Hot seat** (everyone human at one device) is long at these circuit counts (53–87
  minutes). With 3 circuits (4 at 2 players, 2 at 6) it plays in 27–50 minutes; the UI can
  pass `options.circuits` for that mode.

**District dominance.** Probability that the end-of-game majority holder wins, with the
fair share in brackets, the share of games where someone holds the majority at the end, and
rent collected per game at 4 players:

| District | 2p (50%) | 3p (33%) | 4p (25%) | 5p (20%) | 6p (17%) | majority held by end, 4p | rent/game, 4p |
|---|---|---|---|---|---|---|---|
| Exarcheia & Neapoli | 52% | 37% | 33% | 27% | 25% | 98% | ₯635 |
| Central Market & Psyrri | 56% | 42% | 31% | 27% | 22% | 84% | ₯362 |
| Gazi | 58% | 40% | 32% | 26% | 23% | 81% | ₯372 |
| Mets & Pangrati | 58% | 40% | 33% | 29% | 27% | 80% | ₯334 |
| Koukaki | 59% | 42% | 29% | 26% | 22% | 64% | ₯275 |
| Thiseio & Monastiraki | 65% | 49% | 46% | 41% | 41% | 91% | ₯876 |
| Plaka | 62% | 48% | 38% | 30% | 33% | 74% | ₯416 |
| Makrygianni | 63% | 44% | 33% | 28% | 28% | 49% | ₯288 |
| Kolonaki | 56% | 40% | 36% | 30% | 31% | 58% | ₯339 |

Thiseio & Monastiraki is the strongest district, as before (it sits just before the
Acropolis–Areopagus–Pnyx cluster where tokens slow down, and the Agora between its streets is
now the most-landed space, 4.3%, because Apostolou Pavlou's arrival carries you there). It is
under twice the fair share at 2–5 players but 2.4× at 6; a watch item for playtests (a ₯20
price cut on its three streets would be the first lever).

**Landing frequency** (4 players): 1.6% (Voukourestiou, Zappeion, National Garden) to 4.3%
(Agora), with the Stadium (4.0%, Varnava's arrival runs you there), the Acropolis (4.0%,
Athena's rock) and the Tower of the Winds (3.8%, Anafiotika's arrival) above the 2.3%
uniform share.

**Civic events (4p, per 2,000 games):** ostracism exiled the leader 4,862 times, another
player 1,098, nobody 492; trials guilty 4,297, acquitted 30, declined 1,957; decrees passed:
Trierarchy 2,025, Eisphora 1,040 (failed 1,493), Theorikon 1,120, Seisachtheia 19 (failed 323);
Agora purchases 6,394, compulsory 428. Trades: 4.6 per game.

*Previous results (fixed rounds, before the finish):* 42–55 hot-seat minutes, bankruptcies
0.23–0.72 per game; see the git history of this file.

### Tuning history (what changed and why)

| Step | Change | Effect |
|---|---|---|
| 1 | First pass: start ₯1,500, rents 0.10/0.45/1.10/1.80 × price, whole-district building | Almost no bankruptcies, ₯100–350 rent per district per game, three-property districts built in 5–15% of games: a dull, flat economy. |
| 2 | **Majority building** (2 of 3) and swap trades | Building in most games; rent per game up 3–4×. |
| 3 | Rents to 0.12/0.60/1.60/2.60, start ₯1,300 | 0.7–0.9 bankruptcies per game at 4–6 players; leaders emerge. |
| 4 | Rounds set per player count (2:38, 3:27, 4:22, 5:19, 6:16) | Median 42–55 minutes. |
| 5 | Seat bonus (₯0 → ₯75 → ₯100 per seat) | 6p seat 0 vs seat 5 win rate from 20% / 12% to 16% / 14%. |
| 6 | Kolonaki raised to 320/360/400 | It is the dearest district, as in the city. |
| 7 | Returning players immune to ostracism | Longest consecutive hold from 4 (1.2% of players) to 2. |
| 8 | Simulator aligned with the engine's rulings (`ENGINE_NOTES.md`): Trierarchy binds the leader once; landings nest 3 deep; trade partners decide; fares need cash | Bankruptcies down 10–15% (fewer completed districts once partners can refuse), ostracism of a non-leader up from 6% to 11% at 4 players. No content numbers changed. |

| 9 | Finish at the Acropolis, arrival events on all 44 spaces, sunset hold (2026-12-04) | With 4 circuits: 15 minutes for 1 human + 3 bots (4 s bot turn), too short. |
| 10 | Circuits raised to 9 / 8 / 8 / 6 / 6 | 25–28 minutes with a 4 s bot turn, but 1.9 bankruptcies per 4-player game (human seat bankrupt in ~50%). A higher salary did not help (bots build more). |
| 11 | Upgraded rents lowered from 0.60/1.60/2.60 to 0.36/0.96/1.56 × price | Bankruptcies back to 0.76 per 4-player game, seat balance within noise. |
| 12 | Prison of Socrates: accept 2 → 1 turn, Crito walks out | Players with 3 held turns in 4: 21% → 12% (§5). |
| 13 | Safety cap 60 → 120 rounds | 2-player games with 9 circuits can pass 60 rounds. |
| 14 | Bot turn measured in the UI at 8–10 s, not 4 s; circuits 9/8/8/6/6 → 9/7/6/5/5 | 1 human + 3 bots 28 minutes median (it would have been about 36 with the old counts). Bankruptcies 0.76 → 0.38 per 4-player game. Raising the upgraded rents back halfway (0.48/1.28/2.08) gave 0.9–1.7 per game at 4–6 players, so they stay. |

Reproduce with `python3 content/tools/simulate.py` (about 35 seconds for all five player
counts); `--players 4 --games 500` for a quick check; `--json` for raw numbers.

## 7. Content and accuracy

- 44 spaces: 23 properties in 9 districts, 3 metro stations, 12 events (including one tax
  and one rest), 5 card spaces and the start. All of PLAN.md §5's required areas are on
  the route or named in the lore (Hadrian's Arch, Herodes Atticus and the Erechtheion
  appear in lore and cards rather than as spaces).
- Every space and card has English and Greek lore of one to three sentences, written to be
  read aloud, and English Wikipedia sources, which were checked for every factual claim.
- Tradition is marked as tradition: the Prison of Socrates ("tradition, not evidence"),
  Athena and Lycabettus and the olive contest ("myth"), Pheidippides' Marathon run
  ("appears only in much later writers"), the Ochi reply (Metaxas answered in French).
- Street coordinates are placed by hand on the street, from knowledge of the city; squares
  and monuments are checked against Wikipedia's coordinates. Stage 3 snaps the route to
  real streets and should report any pin more than ~50 m off a named street.

## 8. Name

**Status: parked (2026-12-04).** Peripatos was chosen, then screened **red** (a live Android
game with the same name and theme). It remains the working title until the owner decides;
see `docs/game/brand/README.md` for the clearance notes and the clean shortlist.

"Monopoly" is out, and so is any "-opoly" name (Hasbro treats the suffix as part of its brand). Candidates:

| Name | For | Against |
|---|---|---|
| **Peripatos** (Περίπατος) — *chosen* | Means "a walk, a stroll" in everyday modern Greek; in antiquity Aristotle's school at the Lyceum in Athens was known simply as the Peripatos, the 'walkway'. Says exactly what the game is: a walk through the city. Easy in both languages. | Not self-explanatory to non-Greek speakers; needs a subtitle ("a walk through Athens"). |
| **Ostraka** | Memorable, tied to the signature mechanic, unusual word. | Sounds punitive; describes one mechanic, not the whole game. |
| **Kleos** | Short; names the second score; elegant. | Abstract; there may be existing games with this name. |
| **Agora** | Instantly Greek, means market and gathering. | Very common name for products and existing board games: weak trademark. |
| **Drachma** | Clear money game. | Sounds like a finance app; little sense of place. |

Chosen: **Peripatos**, subtitled "A walk through Athens / Ένας περίπατος στην
Αθήνα". A trademark search (EUIPO, USPTO, the Greek registry, app stores) has not been
done and should be before anything is published.

## 9. Decisions for the owner

1. **Name**: parked. Peripatos is red; see `docs/game/brand/README.md` (§8).
2. **Kleos value** (₯50). Higher makes the cultural route a real alternative strategy;
   lower makes it seasoning. Simulation: 13–25% of the winner's score at ₯50 (more than in
   the fixed-round game: the finish bonus, the sunset and the arrival events all add Kleos).
3. **Ostracism strength.** As shipped it is a mild brake (2 turns, −1 Kleos, keep rent).
   Historically exile was 10 years; if playtests show runaway leaders, make it 3 turns
   (the 2-turn cap on holds would then need an exception).
4. **The finish (designer default, 2026-12-04).** Start at Syntagma, finish at the
   Acropolis at sunset after 9 / 7 / 6 / 5 / 5 circuits; the first arrival (+4 Kleos) gives
   everyone else one last turn. Alternatives: a different finish space (any space id works
   in `board.json`), "play until everyone has finished" (longer tail, finished players
   idle), or fewer circuits for a shorter game (`finish.circuits_by_players`).
7. **Hot-seat length.** The circuit counts are set for one human against bots (25–30
   minutes). Everyone-human games at one device take 53–87 minutes at these counts; the UI
   should offer a shorter walk (3 circuits: 27–50 minutes). Which modes should the game offer?
8. **Thiseio & Monastiraki** wins more than its share at 6 players (§6). Leave it for
   playtests, or cut its prices by ₯20 now?
5. **2-player rules.** Votes and juries degenerate with two players; RULES.md gives
   2-player fallbacks (dice trial, trailing-player-only ostracism). Is 2-player a priority?
6. **Seat bonus** (₯100 per seat) or a different equaliser (e.g. later seats start one
   space ahead).
