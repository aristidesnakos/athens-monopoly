# Peripatos — game design

**Peripatos** (Περίπατος), *A walk through Athens / Ένας περίπατος στην Αθήνα*, is the
working title; the final name is still open (§8). This document is the
design rationale; `RULES.md` is the implementable specification and `content/board.json`
and `content/cards.json` are the data.

## 1. The concept in one paragraph

Two to six players walk a 44-stop circuit through real central Athens, starting and ending
at Syntagma Square. Along the way they buy streets and squares in nine real districts,
from student Exarcheia to the marble pavements under the Acropolis, and build on them.
But Athens was the city that invented the assembly vote, the jury and the ostracism, and
here those institutions *are* the board: land on the Pnyx and you put a decree to the
vote of everyone at the table; land at the Areopagus and you can drag a rival to trial;
land in the Kerameikos and the table writes names on potsherds to send the leader into
exile. Money is not the only score: **Kleos**, glory, is earned by walking under the
Acropolis, accepting Socrates' fate, winning at the Panathenaic Stadium or staging a
tragedy, and it counts at the end. The game ends after a fixed number of rounds and the
richest-and-most-glorious citizen wins, in 45 to 60 minutes.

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
- *End.* With a fixed round count, the last laps are a race for score: hoarding cash,
  grabbing Kleos at the Acropolis and the Theatre, and choosing between the safety of
  Socrates' prison and the risk of the streets.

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
3. **Fixed length and a score, not elimination.** The game ends after R rounds (16 to 38
   depending on player count), so it reliably fits an evening slot. Bankruptcy still
   happens (0.2–0.7 per game), but the usual ending is a count.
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
| **Acropolis** (Propylaea) | **Passing** gives 1 Kleos; **landing** gives 2. | The Panathenaic procession carried Athena's robe up through the Propylaea. You share the glory just by walking past. |
| **Prison of Socrates** | You are held. Choose: *accept the verdict* (2 turns, +2 Kleos) or *Crito's offer* (bribe the guards ₯60, 1 turn). | Socrates refused Crito's plan to bribe the guards and escape. Lore says plainly that the attribution of these rock-cut rooms is traditional. |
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

Decks: **Mythos** (16 cards: myth, history, philosophy), **Polis** (16 cards: modern city
life, from the laiki and name days to Ochi Day and the Authentic Marathon), **Anemoi**
(8 cards, the winds).

## 5. Holds: fun, short, chosen

The owner asked that the Prison of Socrates hold a player for a number of turns. Being
removed from play is the least fun thing a board game can do, so:

- Every hold is at most 2 turns (prison *accept*: 2; Crito: 1; plague card: 1; exile: 2).
- A held player still collects rent, still votes and still trades (except in exile), so
  they stay in the game.
- A player just back from a hold cannot be ostracised before their next real turn. This
  rule was added after simulation found rare cases of 4 consecutive lost turns (released
  from exile, then immediately ostracised again).

Measured (2,000 games each): no player was ever held more than **2 turns in a row**. Mean
turns held per player per game: 2.4 (2 players, 38 rounds), 1.8 (4p), 1.3 (6p), i.e.
about 6–8% of a player's turns.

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

**Game-length model.** Minutes are estimated from what happens in each simulated game:
22 s per normal turn, 6 s per held turn, +10 s per purchase decision, +15 s per card
read aloud, +8 s per choice, +45 s per table-wide vote (Pnyx, Areopagus, ostracism),
+20 s per race, +30 s per trade, small amounts for building and pledging. These are
assumptions for a hot-seat game on one device, to be checked in a real playtest.

### Results (seed 1, 2,000 games per player count; simulator aligned with the engine, 2026-12-04)

| Players | Rounds R | Median minutes (p10–p90) | Ended by bankruptcy | Bankruptcies/game | Win rate by seat | Kleos share of winner's score |
|---|---|---|---|---|---|---|
| 2 | 38 | 42 (33–45) | 22% | 0.23 | 49 / 51 | 15% |
| 3 | 27 | 45 (41–48) | 4% | 0.44 | 32 / 36 / 32 | 12% |
| 4 | 22 | 49 (46–53) | 1% | 0.61 | 24 / 26 / 25 / 25 | 9% |
| 5 | 19 | 54 (50–57) | 0% | 0.72 | 20 / 21 / 22 / 21 / 17 | 8% |
| 6 | 16 | 55 (52–58) | 0% | 0.71 | 15 / 16 / 18 / 19 / 17 / 16 | 7% |

These agree with the engine's own bot run (`ENGINE_NOTES.md` §2: 1,000 games, bankruptcies
0.24 / 0.38 / 0.65 / 0.75 / 0.67 per game for 2–6 players) to within sampling noise.

**District dominance.** Probability that the player holding a district's majority at the
end wins, with the fair share (1/players) for comparison:

| District | 2p (50%) | 3p (33%) | 4p (25%) | 5p (20%) | 6p (17%) | majority held by end, 4p | rent collected/game, 4p |
|---|---|---|---|---|---|---|---|
| Exarcheia & Neapoli | 65% | 51% | 42% | 33% | 27% | 95% | ₯606 |
| Central Market & Psyrri | 68% | 48% | 38% | 32% | 28% | 66% | ₯296 |
| Gazi | 64% | 47% | 38% | 32% | 28% | 61% | ₯318 |
| Mets & Pangrati | 70% | 49% | 39% | 36% | 28% | 69% | ₯284 |
| Koukaki | 64% | 49% | 40% | 36% | 27% | 49% | ₯225 |
| Thiseio & Monastiraki | 66% | 53% | 44% | 38% | 35% | 80% | ₯554 |
| Plaka | 67% | 51% | 42% | 37% | 33% | 64% | ₯343 |
| Makrygianni | 71% | 52% | 38% | 34% | 28% | 42% | ₯246 |
| Kolonaki | 66% | 51% | 42% | 37% | 36% | 50% | ₯273 |

Holding any majority roughly doubles your chances (that is the point of building), but no
district stands out: in a 4-player game the spread is 38% to 44%. Thiseio & Monastiraki
and Plaka are a little stronger, because they sit right before the Acropolis and Areopagus
cluster where many tokens slow down; Exarcheia is the cheapest and the most often
consolidated. None exceeds about twice the fair share.

**Landing frequency** (4 players) is close to uniform, 1.8% to 4.1% per space against
2.3% for perfect uniformity. The most-landed spaces are the Acropolis (4.1%, reached
from Lycabettus by Athena's rock) and the Exarcheia stretch (3.1%: positions 5–8 are the
most likely first rolls from Syntagma). The least-landed are Voukourestiou, the Zappeion,
Mets and Varnava (1.8–1.9%).

**Civic events (4p, per 2,000 games):** ostracism exiled the leader 3,137 times, another
player 397, nobody 85; trials went guilty 2,347, acquitted 33, declined 1,168 (bots are
envious jurors; people will acquit more); Pnyx decrees passed: Trierarchy 1,238 (failed
21), Eisphora 660 (failed 624), Theorikon 579, Seisachtheia 4 (failed 188); the Agora was
used for 2,346 purchases and 105 compulsory purchases. Trades: 4.1 per game.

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
   lower makes it seasoning. Simulation: 7–15% of the winner's score at ₯50.
3. **Ostracism strength.** As shipped it is a mild brake (2 turns, −1 Kleos, keep rent).
   Historically exile was 10 years; if playtests show runaway leaders, make it 3 turns
   (the 2-turn cap on holds would then need an exception).
4. **Round counts vs. play to the end.** We chose a fixed length for the 45–60 minute
   target. An optional "play until one remains" mode is easy (ignore R).
5. **2-player rules.** Votes and juries degenerate with two players; RULES.md gives
   2-player fallbacks (dice trial, trailing-player-only ostracism). Is 2-player a priority?
6. **Seat bonus** (₯100 per seat) or a different equaliser (e.g. later seats start one
   space ahead).
