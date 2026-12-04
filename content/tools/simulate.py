#!/usr/bin/env python3
"""Monte-Carlo balance simulator for Peripatos, the Athens board game.

It is a reference implementation of docs/game/RULES.md driven by simple bot
players, reading content/board.json and content/cards.json. It is a tuning tool,
not the game engine: where RULES.md and this file disagree, RULES.md wins and
this file has a bug.

    python3 content/tools/simulate.py                 # 2,000 games per player count (2-6)
    python3 content/tools/simulate.py --games 500 --players 4 --seed 7
    python3 content/tools/simulate.py --json out.json # also dump raw aggregates

Only the Python standard library is used.
"""
import argparse, json, math, os, random, statistics, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
CONTENT = os.path.dirname(HERE)

# Seconds of table time attributed to each kind of moment, for the game-length model.
TIME = dict(turn=22, held_turn=6, buy=10, rent=4, card=15, choice=8, vote=45, race=20,
            ride=8, upgrade=6, trade=30, pledge=5, market=15)
# One human (seat 0) against bots (the main mode): see DESIGN.md §6. Bots take about 9 s a turn
# (dice, walk animation, cards: measured in the real UI, 2026-12-04).
SOLO = dict(human_turn=25, bot_turn=9, human_held=5, bot_held=3, human_buy=5, human_choice=6,
            human_card=8, bot_card=3, vote=10, race=5)


class Bankrupt(Exception):
    pass


class Game:
    def __init__(self, board, decks, n, rng, stats):
        self.b, self.rng, self.st = board, rng, stats
        self.S = board["spaces"]
        self.N = len(self.S)
        self.idx = {s["id"]: s["order"] for s in self.S}
        self.cfg = board["settings"]
        self.groups = {g["id"]: g for g in board["groups"]}
        self.gprops = defaultdict(list)
        for s in self.S:
            if s["kind"] == "property":
                self.gprops[s["group"]].append(s["order"])
        self.decks = {d["id"]: [c for c in d["cards"]] for d in decks}
        for d in self.decks.values():
            rng.shuffle(d)
        self.n = n
        bonus = self.cfg.get("seat_bonus", 0)
        self.P = [dict(seat=i, cash=self.cfg["starting_cash"] + bonus * i, pos=0, hold=0, exiled=False, kleos=0,
                       bankrupt=False, out_turn=None, held_turns=0, max_hold=0, streak=0, steps=0, finished=None,
                       turns=0, hist=[]) for i in range(n)]
        fin = board.get("finish")
        if fin:
            self.circuits = int(fin["circuits_by_players"][str(n)])
            self.target = self.circuits * self.N + self.idx[fin["space"]]
            self.finish_kleos = fin["kleos"]
            self.finish_order = self.idx[fin["space"]]
        else:
            self.circuits = self.target = None
        self.finale = None
        self.solo = 0.0
        self.src_space = None
        self.reason = None
        self.owner, self.level, self.pledged = {}, defaultdict(int), set()
        self.rounds = int(board["finish"]["max_rounds"]) if board.get("finish") else int(self.cfg["rounds_by_players"][str(n)])
        self.round, self.turns, self.secs = 1, 0, 0.0
        self.depth = 0
        self.bound_leaders = None

    # ---------------- helpers ----------------
    def active(self):
        return [p for p in self.P if not p["bankrupt"]]

    def others(self, p):
        """Active players other than p, in seat order starting after p."""
        order = [self.P[(p["seat"] + k) % self.n] for k in range(1, self.n)]
        return [q for q in order if not q["bankrupt"]]

    def props_of(self, p):
        return [i for i, o in self.owner.items() if o == p["seat"]]

    def levels_of(self, p):
        return sum(self.level[i] for i in self.props_of(p))

    def gcost(self, i):
        return self.groups[self.S[i]["group"]]["upgrade_cost"]

    def pledge_value(self, i):
        return int(self.S[i]["price"] * self.cfg["pledge_rate"])

    def unpledge_cost(self, i):
        return int(math.ceil(self.S[i]["price"] * self.cfg["unpledge_rate"] / 10.0) * 10)

    def score(self, p):
        if p["bankrupt"]:
            return -1
        v = p["cash"] + p["kleos"] * self.cfg["kleos_value"]
        for i in self.props_of(p):
            v += self.S[i]["price"] - (self.pledge_value(i) if i in self.pledged else 0)
            v += self.level[i] * self.gcost(i)
        return v

    def leaders(self):
        act = self.active()
        m = max(self.score(q) for q in act)
        return [q for q in act if self.score(q) == m]

    def owns_group(self, p, g):
        return all(self.owner.get(i) == p["seat"] for i in self.gprops[g])

    def majority(self, p, g):
        """RULES.md §7: a player holds a majority of a district when they own more than half of it."""
        ids = self.gprops[g]
        return 2 * sum(1 for j in ids if self.owner.get(j) == p["seat"]) > len(ids)

    def can_upgrade(self, p, i):
        g = self.S[i]["group"]
        mine = [j for j in self.gprops[g] if self.owner.get(j) == p["seat"]]
        return (self.owner.get(i) == p["seat"] and self.majority(p, g)
                and not any(j in self.pledged for j in mine)
                and self.level[i] < self.cfg["max_level"] and not p["exiled"])

    def rent(self, i):
        s, lv = self.S[i], self.level[i]
        if lv > 0:
            return s["rent"][lv]
        o = self.P[self.owner[i]]
        return s["rent"][0] * (2 if self.owns_group(o, s["group"]) else 1)

    def roll(self, k=1):
        return sum(self.rng.randint(1, 6) for _ in range(k))

    # ---------------- money ----------------
    def raise_funds(self, p, amount):
        """Auto-liquidation order of RULES.md §9: sell upgrades (highest level first,
        cheapest group first), then pledge level-0 properties (cheapest first)."""
        while p["cash"] < amount:
            ups = [i for i in self.props_of(p) if self.level[i] > 0]
            if ups:
                i = max(ups, key=lambda j: (self.level[j], -self.gcost(j)))
                self.level[i] -= 1
                p["cash"] += int(self.gcost(i) * self.cfg["upgrade_refund_rate"])
                continue
            pl = [i for i in self.props_of(p) if i not in self.pledged and self.level[i] == 0]
            if pl:
                i = min(pl, key=lambda j: self.S[j]["price"])
                self.pledged.add(i)
                p["cash"] += self.pledge_value(i)
                self.secs += TIME["pledge"]
                continue
            return False
        return True

    def pay(self, p, amount, creditor=None):
        if amount <= 0 or p["bankrupt"]:
            return
        if p["cash"] < amount and not self.raise_funds(p, amount):
            self.go_bankrupt(p, creditor)
            return
        p["cash"] -= amount
        if creditor is not None:
            creditor["cash"] += amount

    def pay_many(self, p, amount, creditors):
        """Pay `amount` to each creditor; if p cannot cover the total, RULES.md §10.2:
        cash is split equally among them and properties go back to the bank."""
        total = amount * len(creditors)
        if total <= 0 or p["bankrupt"]:
            return
        if p["cash"] < total and not self.raise_funds(p, total):
            share = p["cash"] // len(creditors)
            for c in creditors:
                c["cash"] += share
            p["cash"] = 0
            self.go_bankrupt(p, None)
            return
        for c in creditors:
            p["cash"] -= amount
            c["cash"] += amount

    def go_bankrupt(self, p, creditor):
        st = self.st
        st["bankruptcies"] += 1
        if creditor is not None:
            creditor["cash"] += p["cash"]
        p["cash"] = 0
        for i in self.props_of(p):
            self.level[i] = 0
            if creditor is not None:
                self.owner[i] = creditor["seat"]
            else:
                del self.owner[i]
                self.pledged.discard(i)
        p["bankrupt"], p["hold"], p["exiled"], p["out_turn"] = True, 0, False, self.turns
        if p is self.cur:
            raise Bankrupt()

    def collect(self, p, amount):
        p["cash"] += amount

    # ---------------- movement ----------------
    def step_forward(self, p, steps, mode):
        """mode: 'all' = pass effects apply; 'salary' = only the start's pass effect; 'none'.
        Returns True when the walk was cut at the finish (the final approach, ENGINE_NOTES §4.5)."""
        finish = False
        if self.target is not None and p["finished"] is None and p["steps"] < self.target <= p["steps"] + steps:
            steps = self.target - p["steps"]
            finish = True
        for k in range(steps):
            p["pos"] = (p["pos"] + 1) % self.N
            p["steps"] += 1
            if k == steps - 1:
                break
            s = self.S[p["pos"]]
            pe = s.get("pass_effect")
            if pe and (mode == "all" or (mode == "salary" and s["kind"] == "start")):
                self.apply(pe, p)
        return finish

    def finish_walk(self, p):
        place = sum(1 for q in self.P if q["finished"] is not None) + 1
        p["finished"] = place
        p["hold"], p["exiled"], p["returned"] = 0, False, False
        p["kleos"] += self.finish_kleos[min(place, len(self.finish_kleos)) - 1]
        self.st["finish_place"][place] += 1
        if self.finale is None:
            self.finale = [q for q in self.others(p) if q["finished"] is None]

    def arrive(self, p, finish):
        if finish:
            self.finish_walk(p)
        else:
            self.land(p)

    def land(self, p):
        if self.depth > 3:  # dice landing = depth 0; effect-caused landings 1..3 resolve (RULES.md §4)
            self.st["nesting_ignored"] += 1
            return
        self.depth += 1
        try:
            i = p["pos"]
            s = self.S[i]
            self.st["land"][s["id"]] += 1
            if s["kind"] == "property":
                o = self.owner.get(i)
                if o is None:
                    self.secs += TIME["buy"]
                    if p is self.P[0]:
                        self.solo += SOLO["human_buy"]
                    if self.bot_buy(p, i):
                        p["cash"] -= s["price"]
                        self.owner[i] = p["seat"]
                elif o != p["seat"] and i not in self.pledged and not self.P[o]["bankrupt"]:
                    r = self.rent(i)
                    self.st["rent_group"][s["group"]] += r
                    self.secs += TIME["rent"]
                    self.pay(p, r, self.P[o])
                # ENGINE_NOTES §4.5: business first, then the arrival event (for everyone)
                arr = (s.get("arrival") or {}).get("effect")
                if arr and not p["bankrupt"]:
                    outer, self.src_space = self.src_space, i
                    try:
                        self.st["arrivals"][s["id"]] += 1
                        self.apply(arr, p)
                    finally:
                        self.src_space = outer
            elif s.get("effect"):
                self.apply(s["effect"], p)
        finally:
            self.depth -= 1

    # ---------------- effects ----------------
    def who(self, eff, p):
        w = eff.get("who", "self")
        if w == "self":
            return [p]
        if w == "all":
            return [p] + self.others(p)
        if w == "leader":
            return self.bound_leaders if self.bound_leaders is not None else self.leaders()
        if w == "others":
            return self.others(p)
        raise ValueError(w)

    def apply(self, e, p):
        t = e["type"]
        st = self.st
        st["effects"][t] += 1
        if t == "none":
            return
        if t == "collect":
            frm = e.get("from", "bank")
            for q in self.who(e, p):
                amt = e.get("amount", 0) + e.get("per_property", 0) * len(self.props_of(q))
                if frm == "bank":
                    self.collect(q, amt)
                elif frm == "each_other":
                    for o in self.others(q):
                        self.pay(o, amt, q)
                elif frm == "leader_ahead":
                    oth = self.others(q)
                    if oth:
                        L = max(oth, key=lambda o: self.score(o))  # first in seat order on ties
                        if self.score(L) > self.score(q):
                            self.pay(L, amt, q)
            return
        if t == "pay":
            to = e.get("to", "bank")
            for q in self.who(e, p):
                amt = (e.get("amount", 0) + e.get("per_property", 0) * len(self.props_of(q))
                       + e.get("per_level", 0) * self.levels_of(q))
                if to == "bank":
                    self.pay(q, amt)
                elif to == "each_other":
                    self.pay_many(q, amt, self.others(q))
            return
        if t == "kleos":
            for q in self.who(e, p):
                q["kleos"] = max(0, q["kleos"] + e["amount"])
                st["kleos_gained"] += max(0, e["amount"])
            return
        if t == "hold":
            p["hold"] = max(p["hold"], e["turns"])
            self.st["holds"][self.S[p["pos"]]["id"]] += 1
            return
        if t == "if_owner":
            owns = self.src_space is not None and self.owner.get(self.src_space) == p["seat"]
            nxt = e.get("then") if owns else e.get("else")
            if nxt:
                self.apply(nxt, p)
            return
        if t == "move":
            n = e["steps"]
            if n >= 0:
                self.arrive(p, self.step_forward(p, n, "all"))
            else:
                p["pos"] = (p["pos"] + n) % self.N
                p["steps"] += n
                self.land(p)
            return
        if t == "move_to":
            tgt = e["target"]
            if tgt.startswith("next:"):
                kind = tgt.split(":")[1]
                d = next(k for k in range(1, self.N + 1) if self.S[(p["pos"] + k) % self.N]["kind"] == kind)
            else:
                d = (self.idx[tgt] - p["pos"]) % self.N or self.N
            self.arrive(p, self.step_forward(p, d, "all" if e.get("pass", True) else "none"))
            return
        if t == "draw":
            deck = self.decks[e["deck"]]
            c = deck.pop(0)
            deck.append(c)
            st["cards"][c["id"]] += 1
            self.secs += TIME["card"]
            self.solo += SOLO["human_card"] if p is self.P[0] else SOLO["bot_card"]
            outer, self.src_space = self.src_space, None
            try:
                self.apply(c["effect"], p)
            finally:
                self.src_space = outer
            return
        if t == "seq":
            # RULES.md §8.2: "leader" targets are bound once when a seq starts (ENGINE_NOTES #1)
            outer = self.bound_leaders
            if outer is None:
                self.bound_leaders = self.leaders()
            try:
                for x in e["effects"]:
                    if p["bankrupt"]:
                        break
                    self.apply(x, p)
            finally:
                self.bound_leaders = outer
            return
        if t == "choice":
            self.secs += TIME["choice"]
            if p is self.P[0]:
                self.solo += SOLO["human_choice"]
            opt = self.bot_choice(p, e["options"])
            st["choices"][opt["id"]] += 1
            self.apply(opt["effect"], p)
            return
        if t == "toll":
            i = self.idx[e["space"]]
            o = self.owner.get(i)
            if o is not None and o != p["seat"] and i not in self.pledged:
                self.pay(p, self.rent(i) * e.get("multiplier", 1), self.P[o])
            return
        if t == "release_pledges":
            for q in self.who(e, p):
                for i in self.props_of(q):
                    self.pledged.discard(i)
            return
        if t == "free_upgrade":
            el = [i for i in self.props_of(p) if self.can_upgrade(p, i)]
            if el:
                i = max(el, key=lambda j: (self.S[j]["rent"][min(self.level[j] + 1, 3)]))
                self.level[i] += 1
            elif e.get("fallback"):
                self.apply(e["fallback"], p)
            return
        if t == "ride":
            self.secs += TIME["ride"]
            dest = self.bot_ride(p, e["fare"])
            if dest is not None:
                st["rides"] += 1
                p["cash"] -= e["fare"]
                d = (dest - p["pos"]) % self.N
                if self.step_forward(p, d, "salary"):
                    self.finish_walk(p)
                elif self.S[dest]["kind"] == "start":
                    self.apply(self.S[dest]["effect"], p)
            return
        if t == "vote":
            self.secs += TIME["vote"]
            self.solo += SOLO["vote"]
            self.do_vote(p, e)
            return
        if t == "trial":
            self.secs += TIME["vote"]
            self.solo += SOLO["vote"]
            self.do_trial(p, e)
            return
        if t == "ostracism":
            self.secs += TIME["vote"]
            self.solo += SOLO["vote"]
            self.do_ostracism(p, e)
            return
        if t == "race":
            self.secs += TIME["race"]
            self.solo += SOLO["race"]
            self.do_race(p, e)
            return
        if t == "market":
            self.secs += TIME["market"]
            self.do_market(p, e)
            return
        raise ValueError("unknown effect " + t)

    # ---------------- civic events ----------------
    def voters(self):
        return [q for q in self.active() if not q["exiled"]]

    def do_vote(self, p, e):
        best, bestv = None, None
        for d in e["decrees"]:
            dv = self.decree_delta(d["effect"])
            v = dv[p["seat"]] - statistics.mean([dv[q["seat"]] for q in self.others(p)] or [0])
            if bestv is None or v > bestv:
                best, bestv = d, v
        dv = self.decree_delta(best["effect"])
        yes = no = 0
        for q in self.voters():
            rel = dv[q["seat"]] - statistics.mean([dv[o["seat"]] for o in self.others(q)] or [0])
            if rel >= 0 and (dv[q["seat"]] >= 0 or rel > 0):
                yes += 1
            else:
                no += 1
        self.st["decrees"][best["id"] + (":pass" if yes > no else ":fail")] += 1
        if yes > no:
            self.apply(best["effect"], p)

    def decree_delta(self, eff):
        """Estimated score change per seat if a decree passes (bot evaluation only)."""
        d = defaultdict(float)
        effs = eff["effects"] if eff["type"] == "seq" else [eff]
        for x in effs:
            tg = self.who(x, self.cur) if x.get("who") else [self.cur]
            for q in tg:
                if x["type"] == "collect":
                    d[q["seat"]] += x.get("amount", 0)
                elif x["type"] == "pay":
                    d[q["seat"]] -= x.get("amount", 0) + x.get("per_level", 0) * self.levels_of(q)
                elif x["type"] == "kleos":
                    d[q["seat"]] += x["amount"] * self.cfg["kleos_value"]
                elif x["type"] == "release_pledges":
                    d[q["seat"]] += sum(self.pledge_value(i) for i in self.props_of(q) if i in self.pledged)
        return d

    def do_trial(self, p, e):
        oth = [q for q in self.others(p)]
        if not oth:
            return
        d = max(oth, key=lambda q: self.score(q))
        if self.score(d) <= self.score(p) + 100:
            self.st["trial"]["declined"] += 1
            return
        jurors = [q for q in self.voters() if q is not p and q is not d]
        if not jurors:
            guilty = self.roll() > self.roll()
        else:
            g = sum(1 for j in jurors if self.score(d) > self.score(j))
            guilty = g > len(jurors) - g
        self.st["trial"]["guilty" if guilty else "acquitted"] += 1
        if guilty:
            self.pay(d, e["fine"], p)
        else:
            self.pay(p, e["penalty"], d)

    def do_ostracism(self, p, e):
        V = self.voters()
        cands = [q for q in self.active()
                 if not q["exiled"] and not q.get("returned") and q["finished"] is None and (q["hold"] == 0 or q is p)]
        target = None
        if len(V) <= 2:
            oth = [q for q in cands if q is not p]
            if oth:
                L = max(oth, key=lambda q: self.score(q))
                if self.score(L) > self.score(p):
                    target = L
        else:
            votes = Counter()
            for v in V:
                oth = [q for q in cands if q is not v]
                if not oth:
                    continue
                L = max(oth, key=lambda q: self.score(q))
                if self.score(L) > self.score(v):
                    votes[L["seat"]] += 1
            if votes:
                top = votes.most_common()
                need = math.ceil(len(V) / 2)
                if top[0][1] >= need and (len(top) == 1 or top[1][1] < top[0][1]):
                    target = self.P[top[0][0]]
        if target is None:
            self.st["ostracism"]["none"] += 1
            return
        self.st["ostracism"]["leader" if target in self.leaders() else "other"] += 1
        target["hold"] = max(target["hold"], e["turns"])
        target["exiled"] = True
        target["kleos"] = max(0, target["kleos"] + e.get("kleos", 0))

    def do_race(self, p, e):
        field = [q for q in self.active() if (q["hold"] == 0 and not q["exiled"] and q["finished"] is None) or q is p]
        rolls = {q["seat"]: self.roll() + (1 if q is p else 0) for q in field}
        for _ in range(3):
            m = max(rolls.values())
            top = [s for s, r in rolls.items() if r == m]
            if len(top) == 1:
                w = self.P[top[0]]
                self.collect(w, e["prize"])
                w["kleos"] += e.get("kleos", 0)
                self.st["race"]["lander" if w is p else "other"] += 1
                return
            rolls = {s: self.roll() for s in top}
        self.st["race"]["tie"] += 1
        share = (e["prize"] // len(rolls)) // 10 * 10
        for s in rolls:
            self.collect(self.P[s], share)

    def do_market(self, p, e):
        res = 100
        # (b) compulsory purchase completing a district
        for g, ids in self.gprops.items():
            mine = [i for i in ids if self.owner.get(i) == p["seat"]]
            if len(mine) == len(ids) - 1:
                i = next(j for j in ids if self.owner.get(j) != p["seat"])
                o = self.owner.get(i)
                if o is None:
                    if p["cash"] - self.S[i]["price"] >= res:
                        p["cash"] -= self.S[i]["price"]
                        self.owner[i] = p["seat"]
                        self.st["market"]["buy_unowned"] += 1
                        return
                else:
                    q = self.P[o]
                    price = int(math.ceil(self.S[i]["price"] * e["premium"] / 10.0) * 10)
                    if (self.level[i] == 0 and i not in self.pledged and not self.owns_group(q, g) and not q["exiled"]
                            and p["cash"] - price >= res):
                        self.pay(p, price, q)
                        self.owner[i] = p["seat"]
                        self.st["market"]["compulsory"] += 1
                        return
        # (a) buy any unowned property, preferring districts where p already owns most
        free = [i for i in range(self.N) if self.S[i]["kind"] == "property" and i not in self.owner]
        if free:
            def key(i):
                g = self.S[i]["group"]
                return (sum(1 for j in self.gprops[g] if self.owner.get(j) == p["seat"]), -self.S[i]["price"])
            i = max(free, key=key)
            if p["cash"] - self.S[i]["price"] >= res:
                p["cash"] -= self.S[i]["price"]
                self.owner[i] = p["seat"]
                self.st["market"]["buy_unowned"] += 1
                return
        self.st["market"]["pass"] += 1

    # ---------------- bot policy ----------------
    def bot_buy(self, p, i):
        price = self.S[i]["price"]
        if p["cash"] < price:
            return False
        g = self.S[i]["group"]
        completes = all(self.owner.get(j) == p["seat"] for j in self.gprops[g] if j != i)
        return completes or p["cash"] - price >= 80

    def late(self, p):
        if self.target is not None:
            return p["steps"] > 0.6 * self.target or self.finale is not None
        return self.round > 0.6 * self.rounds

    def bot_choice(self, p, options):
        late = self.late(p)
        hold = 20 if late else -10
        def val(o):
            oid = o["id"]
            base = {"chapel": 50, "rock": 0.6 * (100 + hold), "bread": 60, "education": 40, "freedom": 50,
                    "accept": 100 + hold, "crito": -60,
                    "stay": 100 + hold, "walk_on": 0,   # Cine Dexameni: hold 1, +2 Kleos
                    "owl": 0, "look": 0,                 # Voukourestiou: pay 100, +2 Kleos (as the engine bot values it)
                    "tragedy": 50, "share": 100, "fleet": 100}.get(oid, 0)
            if oid == "comedy":
                oth = self.others(p)
                base = 80 if oth and max(self.score(o) for o in oth) > self.score(p) else 0
            if oid == "share" and p["cash"] < 250:
                base += 60
            return base + self.rng.uniform(-30, 30)
        return max(options, key=val)

    def bot_ride(self, p, fare=20):
        if fare <= p["cash"] < 300:
            return self.idx[self.b["start"]]
        return None

    def trade_gain(self, q, give_cash, give, get):
        """Value of a trade to the responder q (positive = good for q): cash and list prices,
        plus half a district's price for a majority gained, minus it for a majority lost.
        Same rule as tradeGain() in src/game/bots.ts. `give` goes to q, `get` leaves q."""
        gain = give_cash + sum(self.S[i]["price"] for i in give) - sum(self.S[i]["price"] for i in get)
        for g in {self.S[i]["group"] for i in give + get}:
            ids = self.gprops[g]
            before = 2 * sum(1 for i in ids if self.owner.get(i) == q["seat"]) > len(ids)
            after = 2 * sum(1 for i in ids if (i in give) or (i not in get and self.owner.get(i) == q["seat"])) > len(ids)
            worth = sum(self.S[i]["price"] for i in ids) * 0.5
            if after and not before:
                gain += worth
            if before and not after:
                gain -= worth
        return gain

    def manage(self, p):
        if p["exiled"] or p["bankrupt"]:
            return
        res = 150
        # unpledge
        for i in sorted([i for i in self.props_of(p) if i in self.pledged], key=lambda j: self.S[j]["price"]):
            c = self.unpledge_cost(i)
            if p["cash"] - c >= res + 100:
                p["cash"] -= c
                self.pledged.discard(i)
        # trade to complete a district: buy the single missing property from another player
        for g, ids in self.gprops.items():
            mine = [i for i in ids if self.owner.get(i) == p["seat"]]
            if len(mine) == len(ids) - 1:
                i = next(j for j in ids if self.owner.get(j) != p["seat"])
                o = self.owner.get(i)
                if o is None or self.level[i] or i in self.pledged:
                    continue
                q = self.P[o]
                if q["exiled"] or self.owns_group(q, g):
                    continue
                offer = int(math.ceil(self.S[i]["price"] * 1.6 / 10) * 10)
                if (p["cash"] - offer >= res and self.score(p) < self.score(q) + 400 and self.rng.random() < 0.5
                        and self.trade_gain(q, give_cash=offer, give=[], get=[i]) >= 0):
                    p["cash"] -= offer
                    q["cash"] += offer
                    self.owner[i] = p["seat"]
                    self.st["trades"] += 1
                    self.secs += TIME["trade"]
        # swap: each side hands over the property that completes the other's majority/district
        for g, ids in self.gprops.items():
            if self.majority(p, g) or not any(self.owner.get(i) == p["seat"] for i in ids):
                continue
            for i in ids:
                o = self.owner.get(i)
                if o is None or o == p["seat"] or self.level[i] or i in self.pledged or self.P[o]["exiled"]:
                    continue
                q = self.P[o]
                give = [j for j in self.props_of(p) if self.S[j]["group"] != g and self.level[j] == 0
                        and j not in self.pledged and not self.majority(p, self.S[j]["group"])
                        and abs(self.S[j]["price"] - self.S[i]["price"]) <= 80]
                give = [j for j in give if self.trade_gain(q, give_cash=0, give=[j], get=[i]) >= 0]
                if give and self.rng.random() < 0.3:
                    j = max(give, key=lambda k: self.S[k]["price"])
                    self.owner[i], self.owner[j] = p["seat"], q["seat"]
                    self.st["trades"] += 1
                    self.secs += TIME["trade"]
                    break
        # upgrade: cheapest level first
        while True:
            el = [i for i in self.props_of(p) if self.can_upgrade(p, i)]
            if not el:
                break
            i = min(el, key=lambda j: (self.level[j], self.gcost(j)))
            if p["cash"] - self.gcost(i) < res:
                break
            p["cash"] -= self.gcost(i)
            self.level[i] += 1
            self.secs += TIME["upgrade"]

    # ---------------- turn loop ----------------
    def play(self):
        while True:
            for p in self.P:
                if p["bankrupt"] or p["finished"] is not None:
                    continue
                if self.finale is not None and p not in self.finale:
                    continue
                self.cur = p
                self.turns += 1
                p["turns"] += 1
                try:
                    self.turn(p)
                except Bankrupt:
                    pass
                if len(self.active()) <= 1:
                    self.reason = "last_player"
                    return self.finish()
                if self.finale is not None:
                    if p in self.finale:
                        self.finale.remove(p)
                    self.finale = [q for q in self.finale if not q["bankrupt"] and q["finished"] is None]
                    if not self.finale:
                        self.reason = "finish"
                        return self.finish()
            if self.round >= self.rounds:
                self.reason = "rounds"
                return self.finish()
            self.round += 1

    def turn(self, p):
        human = p is self.P[0]
        if p["hold"] > 0:
            self.secs += TIME["held_turn"]
            self.solo += SOLO["human_held"] if human else SOLO["bot_held"]
            p["hist"].append(1)
            p["held_turns"] += 1
            p["streak"] += 1
            p["max_hold"] = max(p["max_hold"], p["streak"])
            if not p["exiled"]:
                self.manage(p)
            p["hold"] -= 1
            if p["hold"] == 0:
                p["exiled"] = False
                p["returned"] = True  # RULES.md §8.5: cannot be ostracised until after their next turn
            return
        self.secs += TIME["turn"]
        self.solo += SOLO["human_turn"] if human else SOLO["bot_turn"]
        p["hist"].append(0)
        p["streak"] = 0
        self.manage(p)
        self.arrive(p, self.step_forward(p, self.roll(self.cfg["dice"]), "all"))
        if not p["bankrupt"]:
            self.manage(p)
        p["returned"] = False

    def finish(self):
        sc = sorted(self.P, key=lambda q: (q["bankrupt"] is False, self.score(q), q["kleos"]), reverse=True)
        return dict(rounds=self.round, turns=self.turns, minutes=self.secs / 60.0, winner=sc[0]["seat"],
                    solo_minutes=self.solo / 60.0, reason=self.reason, player_turns=[q["turns"] for q in self.P],
                    first_finisher=next((q["seat"] for q in self.P if q["finished"] == 1), None),
                    finishers=sum(1 for q in self.P if q["finished"] is not None),
                    dull=[max([sum(q["hist"][i:i + 4]) for i in range(max(1, len(q["hist"]) - 3))] or [0]) >= 3 for q in self.P],
                    scores=[self.score(q) for q in self.P], kleos=[q["kleos"] for q in self.P],
                    cash=[q["cash"] for q in self.P],
                    held=[q["held_turns"] for q in self.P], streak=[q["max_hold"] for q in self.P],
                    bankrupt=sum(q["bankrupt"] for q in self.P),
                    groups_complete=[g for g in self.gprops if any(self.owns_group(q, g) for q in self.active())],
                    winner_groups=[g for g in self.gprops if self.owns_group(sc[0], g)],
                    winner_props=len(self.props_of(sc[0])),
                    majority={g: next((q["seat"] for q in self.active() if self.majority(q, g)), None)
                              for g in self.gprops})


def new_stats():
    return dict(land=Counter(), rent_group=Counter(), effects=Counter(), cards=Counter(), choices=Counter(),
                decrees=Counter(), trial=Counter(), ostracism=Counter(), race=Counter(), market=Counter(),
                bankruptcies=0, trades=0, rides=0, kleos_gained=0, nesting_ignored=0,
                arrivals=Counter(), holds=Counter(), finish_place=Counter())


def pct(xs, q):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(q * len(xs)))]


def run(board, decks, n, games, seed):
    st = new_stats()
    res = []
    for g in range(games):
        rng = random.Random(seed * 100003 + n * 1009 + g)
        res.append(Game(board, decks, n, rng, st).play())
    return st, res


def report(board, n, st, res, out):
    G = len(res)
    mins = [r["minutes"] for r in res]
    rounds = [r["rounds"] for r in res]
    held = [h for r in res for h in r["held"]]
    print(f"\n=== {n} players, {G} games ===")
    smins = [r["solo_minutes"] for r in res]
    print(f"modelled minutes, all at one table (hot seat): median {statistics.median(mins):.0f}, p10 {pct(mins,.1):.0f}, p90 {pct(mins,.9):.0f}")
    print(f"modelled minutes, 1 human + {n-1} bot(s): median {statistics.median(smins):.0f}, p10 {pct(smins,.1):.0f}, p90 {pct(smins,.9):.0f}")
    ends = Counter(r["reason"] for r in res)
    print(f"rounds: median {statistics.median(rounds)}; turns per player: mean {statistics.mean(t for r in res for t in r['player_turns']):.1f}; "
          f"ended by: " + ", ".join(f"{k} {v/G:.1%}" for k, v in sorted(ends.items())))
    ff = [r for r in res if r["first_finisher"] is not None]
    if ff:
        print(f"first finisher wins {sum(1 for r in ff if r['winner'] == r['first_finisher'])/len(ff):.1%} of games with a finisher; "
              f"finishers per game {statistics.mean(r['finishers'] for r in res):.2f}")
    dull = [d for r in res for d in r["dull"]]
    print(f"players held in 3 or more of 4 consecutive turns at least once: {sum(dull)/len(dull):.1%}")
    hs = st["holds"]
    print("holds started by space:", ", ".join(f"{k} {v/G:.2f}" for k, v in hs.most_common()))
    print(f"bankruptcies per game {st['bankruptcies']/G:.2f}; trades/game {st['trades']/G:.2f}; rides/game {st['rides']/G:.2f}")
    wins = Counter(r["winner"] for r in res)
    print("win rate by seat:", " ".join(f"{s}:{wins[s]/G:.0%}" for s in range(n)))
    streak = Counter(x for r in res for x in r["streak"])
    print(f"turns held per player per game: mean {statistics.mean(held):.2f}, max {max(held)}; "
          "longest consecutive hold per player: " + ", ".join(f"{k}:{v/sum(streak.values()):.1%}" for k, v in sorted(streak.items())))
    ks = [r["kleos"][r["winner"]] * board["settings"]["kleos_value"] / max(1, r["scores"][r["winner"]]) for r in res]
    print(f"Kleos share of winner's score: mean {statistics.mean(ks):.1%}")
    spread = [(sorted(r['scores'])[-1] - sorted(r['scores'])[-2]) for r in res]
    print(f"winner's margin over runner-up: median ₯{statistics.median(spread):.0f}")
    gc = Counter(g for r in res for g in r["groups_complete"])
    wg = Counter(g for r in res for g in r["winner_groups"])
    held_maj = Counter(g for r in res for g, s in r["majority"].items() if s is not None)
    won_maj = Counter(g for r in res for g, s in r["majority"].items() if s == r["winner"])
    print(f"district: whole% | majority% | P(win | majority holder) [fair share {1/n:.0%}] | rent/game")
    for g in board["groups"]:
        gid = g["id"]
        pw = won_maj[gid] / held_maj[gid] if held_maj[gid] else 0
        print(f"  {gid:12s} {gc[gid]/G:6.1%} {held_maj[gid]/G:8.1%} {pw:10.1%} {st['rent_group'][gid]/G:12.0f}")
    print("ostracism:", dict(st["ostracism"]), "trial:", dict(st["trial"]), "race:", dict(st["race"]))
    print("decrees:", dict(st["decrees"]), "market:", dict(st["market"]))
    tot = sum(st["land"].values())
    land = sorted(((st["land"][s["id"]] / tot, s["id"]) for s in board["spaces"]), reverse=True)
    print("landing share top 6:", ", ".join(f"{i} {v:.2%}" for v, i in land[:6]))
    print("landing share bottom 4:", ", ".join(f"{i} {v:.2%}" for v, i in land[-4:]))
    out[str(n)] = dict(minutes_median=statistics.median(mins), minutes_p10=pct(mins, .1), minutes_p90=pct(mins, .9),
                       solo_minutes_median=statistics.median(smins), solo_minutes_p10=pct(smins, .1), solo_minutes_p90=pct(smins, .9),
                       ended_by={k: v / G for k, v in ends.items()},
                       rounds_median=statistics.median(rounds), bankruptcies=st["bankruptcies"] / G,
                       win_by_seat={s: wins[s] / G for s in range(n)}, held_mean=statistics.mean(held),
                       held_max=max(held), longest_hold=dict(sorted(streak.items())), landing={i: v for v, i in land},
                       completed={g["id"]: gc[g["id"]] / G for g in board["groups"]},
                       winner_holds={g["id"]: wg[g["id"]] / G for g in board["groups"]},
                       majority_held={g["id"]: held_maj[g["id"]] / G for g in board["groups"]},
                       p_win_given_majority={g["id"]: (won_maj[g["id"]] / held_maj[g["id"]] if held_maj[g["id"]] else 0)
                                             for g in board["groups"]},
                       rent={g["id"]: st["rent_group"][g["id"]] / G for g in board["groups"]})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", type=int, default=2000)
    ap.add_argument("--players", type=int, nargs="*", default=[2, 3, 4, 5, 6])
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--board", default=os.path.join(CONTENT, "board.json"))
    ap.add_argument("--cards", default=os.path.join(CONTENT, "cards.json"))
    ap.add_argument("--json")
    a = ap.parse_args()
    board = json.load(open(a.board, encoding="utf-8"))
    decks = json.load(open(a.cards, encoding="utf-8"))["decks"]
    out = {}
    for n in a.players:
        st, res = run(board, decks, n, a.games, a.seed)
        report(board, n, st, res, out)
    if a.json:
        json.dump(out, open(a.json, "w"), indent=1)


if __name__ == "__main__":
    main()
