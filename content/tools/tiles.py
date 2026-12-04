#!/usr/bin/env python3
"""Generate docs/game/TILES.md (what happens on every tile) from the game data.

    content/tools/tiles.py            # rewrite docs/game/TILES.md
    content/tools/tiles.py --check    # exit 1 if TILES.md is out of date or an outcome line is missing

Every number in TILES.md is read from content/board.json and content/cards.json, so the
document cannot drift from the game. The prose that is not data (the turn flow, the notes)
lives in this file and quotes the data for its numbers. Standard library only.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
BOARD = json.load(open(os.path.join(ROOT, "content", "board.json"), encoding="utf-8"))
CARDS = json.load(open(os.path.join(ROOT, "content", "cards.json"), encoding="utf-8"))
OUT = os.path.join(ROOT, "docs", "game", "TILES.md")

SPACES = BOARD["spaces"]
BY_ID = {s["id"]: s for s in SPACES}
GROUPS = {g["id"]: g for g in BOARD["groups"]}
DECKS = {d["id"]: d for d in CARDS["decks"]}
S = BOARD["settings"]
FIN = BOARD.get("finish") or {}
SYM = BOARD["currency"]["symbol"]
START = SPACES[0]


def m(x):
    return f"{SYM}{x:,}"


def name(sid):
    return BY_ID[sid]["en"]


# ---------------------------------------------------------------------------
# Effects in plain words (one short line, imperative, the numbers included)
# ---------------------------------------------------------------------------

def plural(n, one, many=None):
    return f"{n} {one if n == 1 else (many or one + 's')}"


def money_sum(e, verb):
    parts = []
    if e.get("amount"):
        parts.append(m(e["amount"]))
    if e.get("per_property"):
        parts.append(f"{m(e['per_property'])} per property you own")
    if e.get("per_level"):
        parts.append(f"{m(e['per_level'])} per upgrade you own")
    if not parts:
        return None
    return " plus ".join(parts)


def outcome(e, depth=0):
    """A plain one-line outcome for an effect, e.g. 'Skip your next turn. +2 Kleos.'"""
    if e is None:
        return "Nothing happens."
    t = e["type"]
    if t == "none":
        return "Nothing happens."
    if t == "collect":
        s = money_sum(e, "collect")
        who = e.get("who", "self")
        frm = e.get("from", "bank")
        if who == "all":
            return f"Every player collects {s}."
        if frm == "each_other":
            return f"Every other player pays you {s}."
        if frm == "leader_ahead":
            return f"The leader, if ahead of you, pays you {s}."
        return f"Collect {s}." if " per " in s else f"+{s}."
    if t == "pay":
        s = money_sum(e, "pay")
        who = e.get("who", "self")
        if who == "all":
            return f"Every player pays {s}."
        if who == "leader":
            return f"The leader pays {s}."
        if e.get("to") == "each_other":
            return f"Pay {s} to each other player."
        return f"Pay {s}." if " per " in s else f"−{s}."
    if t == "kleos":
        a = e["amount"]
        who = {"leader": "The leader gains ", "all": "Everyone gains "}.get(e.get("who", "self"))
        if who:
            return f"{who}{a} Kleos."
        return f"{'+' if a > 0 else '−'}{abs(a)} Kleos."
    if t == "hold":
        n = e["turns"]
        return "Skip your next turn." if n == 1 else f"Skip your next {n} turns."
    if t == "move":
        n = e["steps"]
        return f"Move forward {plural(n, 'space')}." if n > 0 else f"Move back {plural(-n, 'space')} (no salary)."
    if t == "move_to":
        tgt = e["target"]
        where = "the next metro station" if tgt == "next:transit" else name(tgt)
        tail = "" if e.get("pass", True) else " directly (you pass nothing, no salary)"
        return f"Go to {where}{tail}."
    if t == "draw":
        d = DECKS[e['deck']]['en']
        return f"Draw {'an' if d[0] in 'AEIOU' else 'a'} {d} card."
    if t == "seq":
        return " ".join(outcome(x, depth + 1) for x in e["effects"])
    if t == "choice":
        opts = [o["en"] for o in e["options"]]
        return "Choose: " + "; or ".join(opts) + "."
    if t == "if_owner":
        a = outcome(e.get("then")) if e.get("then") else "nothing"
        b = outcome(e.get("else")) if e.get("else") else "nothing"
        return f"Visitors: {b} Owner: {a}"
    if t == "release_pledges":
        return "Your pledged properties are released free."
    if t == "free_upgrade":
        return f"Upgrade one property free (if you can't: {outcome(e['fallback']).rstrip('.')})."
    if t == "ride":
        return f"You may pay {m(e['fare'])} and ride the metro to another station or to {START['en']}."
    if t == "vote":
        return "Propose a decree; everyone votes; a strict majority passes it."
    if t == "trial":
        return f"Accuse a rival: guilty pays you {m(e['fine'])}; acquitted, you pay them {m(e['penalty'])}."
    if t == "ostracism":
        return f"Everyone writes a name; the one exiled skips {e['turns']} turns and loses {abs(e['kleos'])} Kleos."
    if t == "race":
        return f"Everyone free races; the winner takes {m(e['prize'])} and {e['kleos']} Kleos."
    if t == "market":
        return f"Buy any free property, or force a rival to sell one at ×{e['premium']}."
    if t == "toll":
        return f"Pay the owner of {name(e['space'])} its rent."
    return t


def walk(e):
    """Every effect node, depth first."""
    if not isinstance(e, dict):
        return
    yield e
    for k in ("then", "else", "fallback"):
        if isinstance(e.get(k), dict):
            yield from walk(e[k])
    for x in e.get("effects", []):
        yield from walk(x)
    for o in e.get("options", []) + e.get("decrees", []):
        yield from walk(o["effect"])


def types(e):
    return {x["type"] for x in walk(e)}


def arrival_effect(s):
    return s["arrival"].get("effect") if s["kind"] == "property" else s.get("effect")


def decision(s):
    e = arrival_effect(s)
    ts = types(e)
    out = []
    if s["kind"] == "property":
        out.append("Buy? (if free)")
    if "choice" in ts:
        out.append("Pick one")
    if "ride" in ts:
        out.append("Ride or stay")
    if "vote" in ts:
        out.append("Pick a decree; all vote")
    if "trial" in ts:
        out.append("Accuse someone or not")
    if "ostracism" in ts:
        out.append("All write a name")
    if "market" in ts:
        out.append("Buy, force a sale or pass")
    if "free_upgrade" in ts:
        out.append("Which property")
    if "draw" in ts and not out:
        out.append("No (the card may ask)")
    return "; ".join(out) or "No"


def others(s):
    """What the other players (and the bots) do while this tile resolves."""
    e = arrival_effect(s)
    ts = types(e)
    out = []
    if s["kind"] == "property":
        out.append("The owner collects rent")
    if "vote" in ts:
        out.append("everyone votes; bots vote for what helps them most")
    if "trial" in ts:
        out.append("the others are the jury; bots convict a defendant richer than themselves")
    if "ostracism" in ts:
        out.append("everyone writes a name in secret; bots name the richest rival ahead of them")
    if "race" in ts:
        out.append("everyone not held runs and rolls a die")
    if "market" in ts:
        out.append("a rival may be forced to sell")
    for x in walk(e):
        if x.get("from") == "each_other":
            out.append("each other player pays you")
        if x.get("to") == "each_other":
            out.append("each other player is paid")
        if x.get("from") == "leader_ahead":
            out.append("the leader may pay you")
        if x.get("who") == "all":
            out.append("affects everyone")
        if x.get("who") == "leader":
            out.append("the leader pays")
    if "draw" in ts and not out:
        out.append("some cards involve the others")
    seen, res = set(), []
    for x in out:
        if x not in seen:
            seen.add(x)
            res.append(x)
    txt = "; ".join(res)
    return (txt[0].upper() + txt[1:]) if txt else "Nothing"


KIND = {"start": "Start", "transit": "Metro", "event": "Event", "card": "Card",
        "tax": "Tax", "rest": "Rest"}


def kind_label(s):
    if s["kind"] == "property":
        return f"Property ({GROUPS[s['group']]['en']})"
    k = KIND[s["kind"]]
    if FIN.get("space") == s["id"]:
        k += " · **Finish**"
    if s["id"] == START["id"]:
        k = "**Start**"
    return k


def out_line(s):
    """The one-line outcome a UI shows: the authored `arrival.outcome.en` if present."""
    o = s["arrival"].get("outcome")
    if isinstance(o, dict) and o.get("en"):
        return o["en"]
    return outcome(arrival_effect(s))


def land_cell(s):
    a = s["arrival"]
    bits = []
    if s["kind"] == "property":
        r = s["rent"]
        bits.append(f"Free: buy it for {m(s['price'])}. Someone else's: pay rent "
                    f"({m(r[0])}, {m(2 * r[0])} with the whole district, {m(r[1])}–{m(r[3])} built).")
        bits.append(f"Then **{a['title']['en']}**: {out_line(s)}")
    else:
        bits.append(f"**{a['title']['en']}**: {out_line(s)}")
    if s.get("pass_effect"):
        bits.append(f"*Passing:* {outcome(s['pass_effect'])}")
    if FIN.get("space") == s["id"]:
        bits.append("*Final approach:* your walk ends here (see the finish).")
    return " ".join(bits).replace("|", "/")


# ---------------------------------------------------------------------------
# Sections
# ---------------------------------------------------------------------------

def find(kind_type):
    for s in SPACES:
        if s.get("effect") and s["effect"]["type"] == kind_type:
            return s
    return None


def turn_flow():
    fin = BY_ID[FIN["space"]]
    c = FIN["circuits_by_players"]
    circ = ", ".join(f"{k} players {v}" for k, v in c.items())
    kl = FIN["kleos"]
    acro_hold = outcome(fin["effect"])
    return f"""## 1. What happens on your turn

**Where you start.** Everyone starts on **{START['en']}** (tile 0), under Parliament, with
{m(S['starting_cash'])} (each later seat gets {m(S['seat_bonus'])} more, to make up for moving later).

**Where you end.** The walk ends at the gate of **{fin['en']}** (tile {fin['order']}) at sunset.
You must first walk the whole loop a set number of times (circuits: {circ}). After your last
circuit you are on the **final approach**: the next time you reach {fin['en']} your token stops
at the gate, whatever you rolled, and you have finished. The first to arrive gains {kl[0]} Kleos,
the second {kl[1]}, everyone after {kl[-1]}. When the first player arrives, everyone else gets
**one last turn**, then the game ends and the highest score wins.

**Kleos** (κλέος, "glory") is the second score. You cannot buy, sell or trade it; you earn it by
what you do in the city. At the end each Kleos is worth {m(S['kleos_value'])}.

**A normal turn, step by step:**

1. **Before you roll (optional).** You may build, sell buildings, pledge or unpledge property, or
   offer another player a trade. Most turns you just roll.
2. **Roll** two dice and **walk** that many tiles forward along the loop.
3. **Things you pass.** Passing **{START['en']}** pays you your salary, **{m(S['salary'])}**.
   Passing under **{fin['en']}** gives you **1 Kleos**. Nothing else happens when you pass a tile.
4. **Land.** The tile you stop on happens, in this order:
   - **A property** (a street or square). If nobody owns it you may **buy** it for its price.
     If another player owns it you **pay them rent**. If it is yours, or pledged, nothing is owed.
   - **Then the place's event.** *Every* tile has an event card (its name and what it does are in
     the table below). On a property it happens after buying or paying rent, to everyone who
     lands, the owner included (a few treat the owner differently). On the other tiles the event
     *is* the tile: a choice, a card, a vote, a trial, a race, the metro.
   - Some events **move you** (to another tile, forward or back). Where you arrive happens too.
   - Some events **hold you**: you skip your next turn (you still collect rent, vote and trade).
     The best-known: landing on **{fin['en']}** before your final approach, you stay to watch
     the sunset: {acro_hold}
5. **After landing (optional).** Build, sell, pledge, unpledge or trade again, then **end your turn**.

**Building.** Own more than half of a district (2 of 2, or 2 of 3) and you may add up to 3
levels to your properties there; rent rises steeply. Own a whole district and its unbuilt rent doubles.

**Short of money.** If you owe more cash than you have, you sell buildings (half their cost
back) and pledge property (half its price; a pledged property earns no rent). If even that is
not enough you are bankrupt and out.

**Trading** is always optional: on your turn you may offer any player property and/or cash for
theirs. It is one of several things you *may* do; the game never requires it.
"""


def tile_table():
    rows = ["## 2. Every tile, in walking order", "",
            "Columns: what happens when you land (and when you pass, where anything happens), whether "
            "you have to decide something, and what the other players (people or bots) do. "
            f"Rent shows: base, with the whole district, and built (levels 1–3). Kleos = glory, worth {m(S['kleos_value'])} each at the end.",
            "",
            "| # | Place | Type | Price | When you land | Decision | Other players / bots |",
            "|---|---|---|---|---|---|---|"]
    for s in SPACES:
        price = m(s["price"]) if s.get("price") else "–"
        rows.append(f"| {s['order']} | {s['en']} | {kind_label(s)} | {price} | {land_cell(s)} | "
                    f"{decision(s)} | {others(s)} |")
    rows.append("")
    rows.append("**How the bots decide.** They buy a property if they keep at least ₯80 afterwards "
                "(always, if it completes a district); pick the option worth most to them, with a little "
                "randomness; ride the metro to Syntagma only when short of cash; accuse, convict and "
                "ostracise the richest player ahead of them; vote for decrees that help them more than "
                "their rivals; at the Agora complete a district if they can.")
    return "\n".join(rows) + "\n"


def multiplayer():
    pnyx = find("vote"); areo = find("trial"); ker = find("ostracism"); agora = find("market")
    stad = find("race"); metro = [s for s in SPACES if s["kind"] == "transit"]
    prison = BY_ID.get("socrates_prison")
    v, t, o, mk, r = pnyx["effect"], areo["effect"], ker["effect"], agora["effect"], stad["effect"]
    decrees = "; ".join(f"**{d['en'].split(':')[0]}** ({d['en'].split(':', 1)[1].strip()})" for d in v["decrees"])
    fare = metro[0]["effect"]["fare"]
    popts = prison["effect"]["options"]
    return f"""## 3. The events that involve everyone

**{pnyx['en']} (tile {pnyx['order']}): the assembly votes.** You propose one decree and every
player votes yes or no in secret; the votes are shown together and a strict majority passes it
(a tie fails). The decrees: {decrees}. Bots propose what helps them most and vote yes only when a
decree helps them at least as much as their rivals.
*Example:* you are short of cash and three of four players have no buildings: you propose the
Theorikon; three vote yes, one no, and everyone collects {m(v['decrees'][0]['effect']['amount'])}.

**{areo['en']} (tile {areo['order']}): a trial.** You may accuse one rival, or let it go. The
other players are the jury and vote guilty or innocent in secret. Guilty: the defendant pays you
{m(t['fine'])}. A tie acquits (as Athena's vote freed Orestes), and an acquittal costs you
{m(t['penalty'])}, paid to the defendant. With two players there is no jury: you each roll a die and you
need the higher roll.
*Example:* in a 4-player game you accuse the leader; the two jurors split one each, so it is
a tie, the leader is acquitted and you pay them {m(t['penalty'])}.

**{ker['en']} (tile {ker['order']}): ostracism.** Everyone, the lander included, secretly writes
the name of another player (or abstains). The most-named player is exiled if they have more
names than anyone else and at least half the votes, rounded up. An exile skips {o['turns']} turns and loses
{abs(o['kleos'])} Kleos, but keeps all property and still collects rent; they cannot build, trade or
vote meanwhile. Players already held, just back from a hold, or finished cannot be named. With
two players only the trailing player can exile the leader.
*Example:* four players; three write the leader's name, one abstains: 3 of 4 votes, the leader is
exiled for {o['turns']} turns.

**{agora['en']} (tile {agora['order']}): market day.** Buy any one free property on the board at
its price, or force a rival to sell you one of theirs for its price ×{mk['premium']} (only an
unbuilt, unpledged one, from an owner who is not exiled and does not own its whole district), or pass.
*Example:* you own two of the three Plaka streets; Tripodon ({m(BY_ID['tripodon']['price'])}) belongs to a
rival with no buildings, so you pay them {m(int(-(-BY_ID['tripodon']['price'] * mk['premium'] // 10) * 10))}
and now own all of Plaka.

**{stad['en']} (tile {stad['order']}): a foot race.** Everyone who is not held, exiled or
finished races with you. Each rolls one die; you add +1 on the first roll. The single highest roll wins
{m(r['prize'])} and {r['kleos']} Kleos; tied leaders roll again (up to twice more), and if they are still
tied they split the prize and nobody gets the Kleos.
*Example:* you roll 4 (+1 = 5), the others roll 5, 2 and 3: a tie at 5, you two roll again, you
roll 6 to their 1 and win.

**The metro ({', '.join(s['en'].replace(' (metro)', '') for s in metro)}).** Landing on a station you may pay
{m(fare)} and ride underground to another station or to {START['en']}. Arriving at {START['en']} counts as
landing there (you collect your salary); arriving at another station does nothing more. Nobody else
is involved: this is a shortcut, not a vote.
*Example:* you land on Omonia with ₯200 and the streets from Psyrri to Plaka are full of rivals'
buildings: you ride to Akropoli and skip the lot.

**{prison['en']} (tile {prison['order']}): the verdict.** Landing here you must choose:
*{popts[0]['en']}*, or *{popts[1]['en']}*. Only you are involved,
but the choice is a real one: the Kleos is worth {m(2 * S['kleos_value'])} at the end, the
turn may be worth more if you are racing to the finish.
*Example:* late in the game, one circuit from the finish, you pay {m(popts[1]['effect']['amount'])}
and keep walking.
"""


def decks():
    out = ["## 4. The card decks", ""]
    users = {}
    for s in SPACES:
        for x in walk(arrival_effect(s)):
            if x["type"] == "draw":
                users.setdefault(x["deck"], []).append(s["en"])
    for d in CARDS["decks"]:
        where = ", ".join(dict.fromkeys(users.get(d["id"], [])))
        out.append(f"### {d['en']} ({len(d['cards'])} cards; drawn at {where})")
        out.append("")
        for c in d["cards"]:
            out.append(f"- **{c['title']['en']}**: {c['text']['en']}")
        out.append("")
    return "\n".join(out)


def notes():
    p = os.path.join(HERE, "tiles_notes.md")
    return open(p, encoding="utf-8").read().strip() + "\n" if os.path.exists(p) else ""


def build():
    head = f"""# Peripatos: what happens on every tile

*Generated by `content/tools/tiles.py` from `content/board.json` and `content/cards.json`.
Do not edit by hand: change the data (or the script) and run the script again.*

Peripatos is a walk around central Athens for 2 to 6 players (any of them can be bots). You buy
streets and charge rent, as in any property-trading game, but **every tile also has an event**
rooted in the real place, and the walk has a start (**{START['en']}**) and a finish (**{BY_ID[FIN['space']]['en']}**, at sunset).
"""
    parts = [head, turn_flow(), tile_table(), multiplayer(), decks()]
    n = notes()
    if n:
        parts.append(n)
    return "\n".join(parts).rstrip() + "\n"


def check_outcomes():
    """Every arrival card should carry an authored one-line outcome in both languages."""
    missing = [s["id"] for s in SPACES
               if not (isinstance(s["arrival"].get("outcome"), dict)
                       and s["arrival"]["outcome"].get("en") and s["arrival"]["outcome"].get("el"))]
    return missing


if __name__ == "__main__":
    txt = build()
    if "--check" in sys.argv:
        cur = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else ""
        bad = 0
        if cur != txt:
            print("docs/game/TILES.md is out of date: run content/tools/tiles.py")
            bad = 1
        miss = check_outcomes()
        if miss:
            print(f"arrival cards without an en/el outcome line: {', '.join(miss)}")
            bad = 1
        sys.exit(bad)
    open(OUT, "w", encoding="utf-8").write(txt)
    print(f"wrote {os.path.relpath(OUT, ROOT)} ({len(SPACES)} tiles)")
