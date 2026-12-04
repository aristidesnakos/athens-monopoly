/**
 * Invariant checks shared by the simulation and fuzz tests. `Tracker` follows a game
 * step by step and throws on the first violated invariant.
 */
import { deserialize, legalActions, serialize, type GameEvent, type GameState } from '../../src/game';

export class Tracker {
  /** Expected cash per seat, from `money` events only. */
  expected: number[];
  /** Net drachmas created by the bank (bank → players minus players → bank). */
  bankNet = 0;
  heldStreak: number[];
  maxHeldStreak = 0;
  steps = 0;
  readonly initialTotal: number;

  constructor(s: GameState) {
    this.expected = s.players.map((p) => p.cash);
    this.heldStreak = s.players.map(() => 0);
    this.initialTotal = this.expected.reduce((a, b) => a + b, 0);
  }

  events(evs: GameEvent[]): void {
    for (const e of evs) {
      if (e.type === 'money') {
        if (!Number.isInteger(e.amount) || e.amount <= 0) throw new Error(`bad money amount ${JSON.stringify(e)}`);
        if (e.from !== 'bank') this.expected[e.from] -= e.amount;
        else this.bankNet += e.amount;
        if (e.to !== 'bank') this.expected[e.to] += e.amount;
        else this.bankNet -= e.amount;
      } else if (e.type === 'turn_started') {
        if (e.held) {
          this.heldStreak[e.seat] += 1;
          this.maxHeldStreak = Math.max(this.maxHeldStreak, this.heldStreak[e.seat]);
        } else this.heldStreak[e.seat] = 0;
      }
    }
  }

  check(s: GameState): void {
    this.steps++;
    const R = s.options.rounds;
    const max = s.rules.settings.max_level;
    s.players.forEach((p, i) => {
      if (p.cash !== this.expected[i]) throw new Error(`seat ${i} cash ${p.cash} but money events say ${this.expected[i]}`);
      if (!Number.isInteger(p.cash) || p.cash < 0) throw new Error(`seat ${i} has cash ${p.cash}`);
      if (p.kleos < 0 || !Number.isInteger(p.kleos)) throw new Error(`seat ${i} kleos ${p.kleos}`);
      if (p.hold < 0 || p.hold > 2) throw new Error(`seat ${i} hold ${p.hold}`);
      if (p.exiled && p.hold === 0) throw new Error(`seat ${i} exiled with hold 0`);
      if (p.bankrupt && (p.hold || p.exiled)) throw new Error(`bankrupt seat ${i} still held`);
      if (p.pos < 0 || p.pos >= s.rules.spaces.length) throw new Error(`seat ${i} pos ${p.pos}`);
    });
    const total = s.players.reduce((a, p) => a + p.cash, 0);
    if (total !== this.initialTotal + this.bankNet) throw new Error(`money not conserved: ${total} vs ${this.initialTotal + this.bankNet}`);
    for (const [id, ps] of Object.entries(s.props)) {
      if (ps.level < 0 || ps.level > max) throw new Error(`${id} level ${ps.level}`);
      if (ps.level > 0 && ps.pledged) throw new Error(`${id} upgraded and pledged`);
      if (ps.owner === null && (ps.level || ps.pledged)) throw new Error(`${id} unowned but level/pledged`);
      if (ps.owner !== null && s.players[ps.owner].bankrupt) throw new Error(`${id} owned by bankrupt seat ${ps.owner}`);
    }
    if (R !== null && s.round > R) throw new Error(`round ${s.round} beyond limit ${R}`);
    if (this.maxHeldStreak > 2) throw new Error(`a player was held ${this.maxHeldStreak} turns in a row`);
    if (s.result) {
      if (s.pending) throw new Error('pending after game over');
      return;
    }
    const p = s.pending;
    if (!p) throw new Error('no pending decision and game not over');
    if (!p.seats.length) throw new Error(`pending ${p.kind} with nobody to act`);
    for (const q of p.seats) {
      if (s.players[q].bankrupt) throw new Error(`bankrupt seat ${q} asked to act`);
      if (!legalActions(s, q).length) throw new Error(`stuck prompt ${p.kind} for seat ${q}`);
    }
    if (p.kind === 'manage' && s.players[p.seats[0]].exiled) throw new Error('exiled player in MANAGE');
    // decks keep all their cards
    for (const d of s.rules.deckIds) if (s.decks[d].length !== s.rules.deckCards[d].length) throw new Error(`deck ${d} lost cards`);
  }

  /** Save/restore must round-trip exactly. */
  roundTrip(s: GameState): void {
    const t = serialize(s);
    const r = deserialize(t);
    if (serialize(r) !== t) throw new Error('serialize/deserialize is not lossless');
  }
}
