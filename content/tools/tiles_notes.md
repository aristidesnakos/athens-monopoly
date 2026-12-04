## 5. Designer's notes: the events as a game

*Written by hand (in `content/tools/tiles_notes.md`); the numbers above come from the data.*

**What was wrong.** The first pass gave every street an event, which was right, but 14 of the 23
were a toll or a gift of ₯10 to ₯30: about the price of one bad roll, landed on roughly once per
player per game. Nobody remembers paying ₯10 for a bougatsa, nobody plans around it, and nothing
on screen changes. Meanwhile the owner's own example, being stuck at the Acropolis for the
sunset, is the opposite: you can see it coming, it costs you something real, and it is
unmistakably *that* place. The only visible action in a turn was the money trade button, so
the game read as "roll, pay, trade".

**What an event should be.** Something a player can *anticipate* ("don't stop on Athinas, it
throws you past the Agora"), with a consequence that changes the board or the plan, rooted in
what the real place is, and said in one line. Not every tile can be dramatic, and they should
not be: the table needs quiet stops between the big ones. But each should be one of a small,
learnable set of kinds.

**The street events now (23):**

| Kind | Streets | Why |
|---|---|---|
| **It moves you** (5) | Neapoli → back up the steps to Lycabettus; Athinas → down the street to Monastiraki station; Apostolou Pavlou → into the Agora; Anafiotika → lost, back to the Tower of the Winds; Varnava → the Stadium | Every one lands you on an event tile, so a move is a chain: one landing becomes two things happening. Each follows real geography (Athinas does run from Omonia to Monastiraki; Neapoli does climb Lycabettus). |
| **A metro station** (1) | Gazi (Kerameikos station, opened 2007) | A real decision with no extra rules to learn. |
| **A card** (2) | Exarcheia (bookshops: Mythos), Makrygianni (the Memoirs: Mythos) | Surprise, from decks that are already curated. |
| **It builds for you** (1) | Adrianou (Hadrian the builder: one free upgrade, else +1 Kleos) | The biggest gift on the board, and the most Hadrian thing to do. |
| **A held turn, if you want it** (1) | Dexameni (stay for the late show: skip a turn, **+2** Kleos, raised from 1 so that staying is a real temptation) | Holds stay rare and chosen (see below). |
| **A choice** (1) | Voukourestiou (buy a gold owl, ₯100 for 2 Kleos, or just look; the owner collects ₯100) | Cash now or glory later: the choice gets sharper as the finish nears. |
| **The other players** (4) | Kolonaki Sq (treat the table: ₯30 each, +2 Kleos); Kallidromiou (Saturday market: everyone pays you ₯30); Tripodon (the choregia: the leader pays ₯150, +1 Kleos); Kydathineon (Aristophanes: the leader, if ahead, pays you ₯80) | Things that happen *between* players, not just to you. Two of them pull the leader back, as Athens did to its rich. |
| **Glory** (3) | Persefonis (Technopolis, +2 Kleos); Mets (the First Cemetery, +2 Kleos); Dionysiou Areopagitou (the Acropolis Museum, ₯50 for +2 Kleos) | Worth ₯100 of score each, and Kleos is permanent: it cannot be lost to rent or bankruptcy. |
| **Money worth noticing** (5) | Ifestou (a flea-market find, +₯60; it was a card, changed to end a 4-landing chain Anafiotika → Tower of the Winds → Boreas → Ifestou → a moving card); Psyrri (₯60, owner +₯100); Veikou (rooms for visitors: ₯20 per property you own); Dimitrakopoulou (Friday market, +₯80); Spyrou Merkouri (the mayor's grant, +₯100) | Half a salary or more: enough to buy a street or to hurt. Two scale with what you own or favour the owner. |

**Prompts.** A turn asks the human at most one or two questions. Street events with a prompt:
Voukourestiou, Dexameni, Gazi (ride or not), Adrianou (which property, only when you can
build). Everything else resolves on its own and is shown as a card with its one-line outcome.

**Holds.** Only four things hold a player: the Acropolis sunset (forced, and the reason the
game exists), the Prison of Socrates (chosen), the Dexameni late show (chosen) and the Plague
card. Lycabettus's "Athena's rock" can send you to the sunset, but you choose it. The engine's
returning rule keeps exile from stacking, and every hold is one turn.

**What is deliberately quiet.** The National Garden, just before Syntagma, does nothing: one
breather after the Stadium race. The owner confirmed it should stay quiet.

**Facts and their limits.** The Prison of Socrates is a traditional attribution, not a proven
one (its lore says so). Kydathenaion as Aristophanes' deme and the choregia as a duty of the
rich are standard; the "gold owl" and the street performer are game fiction set on real
ground. Every new fact carries a source in `board.json`.

**Size.** The owner asked for bigger events, not ₯10 tolls. Every street event is now worth at
least about ₯60 of score to someone (₯50 per Kleos): sums of ₯60 to ₯150, swings of 2 Kleos,
a move onto another event, a card or a choice. Against a ₯1,300 start and a ₯150 salary they
are felt, but none can bankrupt a player on its own.

**Balance.** Averaged over the table, street events now add about ₯2 per player per circuit from
the bank (before: about ₯0) and about 1.5 Kleos (before: 0.6), so Kleos weighs more in the final
score: the engine's re-simulation gives Kleos 16% (6 players) to 28% (2 players) of the winner's score. If playtests find the glory route too strong, the lever is trimming the +2 Kleos street events to +1. The swings are larger both ways; the
free upgrade at Adrianou and the moves (Athinas skips 8 tiles) change rent flow. The engine
session should re-run the simulation (see `TILES_STATUS.md`).
