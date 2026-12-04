/**
 * Read-only queries over game state: ownership, rent, majority, score, legality checks.
 * Public: the UI uses these to display numbers consistent with the engine.
 */
import type { RuleSpace, Who } from './content';
import type { GameState, Player, Progress, Seat } from './types';

/** RULES.md §8: whole drachmas; any fraction rounds up to the next ₯10. */
export function roundAmount(x: number): number {
  const r = Math.round(x * 1e6) / 1e6;
  if (Number.isInteger(r)) return r;
  return Math.ceil(r / 10) * 10;
}

/** Round up to the next ₯10 (explicit "rounded up to ₯10" rules). */
export function ceil10(x: number): number {
  const r = Math.round(x * 1e6) / 1e6;
  return Math.ceil(r / 10) * 10;
}

/** Round down to ₯10. */
export function floor10(x: number): number {
  const r = Math.round(x * 1e6) / 1e6;
  return Math.floor(r / 10) * 10;
}

export function spaceById(s: GameState, id: string): RuleSpace {
  const i = s.rules.index[id];
  if (i === undefined) throw new Error(`unknown space ${id}`);
  return s.rules.spaces[i];
}

export function boardSize(s: GameState): number {
  return s.rules.spaces.length;
}

export function isActive(p: Player): boolean {
  return !p.bankrupt;
}

export function activeSeats(s: GameState): Seat[] {
  return s.players.filter((p) => !p.bankrupt).map((p) => p.seat);
}

/** Active players other than `seat`, in seat order starting after `seat`. */
export function othersAfter(s: GameState, seat: Seat): Seat[] {
  const n = s.players.length;
  const out: Seat[] = [];
  for (let k = 1; k < n; k++) {
    const q = (seat + k) % n;
    if (!s.players[q].bankrupt) out.push(q);
  }
  return out;
}

export function propertiesOf(s: GameState, seat: Seat): string[] {
  const out: string[] = [];
  for (const sp of s.rules.spaces) if (sp.kind === 'property' && s.props[sp.id].owner === seat) out.push(sp.id);
  return out;
}

export function levelsOf(s: GameState, seat: Seat): number {
  let n = 0;
  for (const id of propertiesOf(s, seat)) n += s.props[id].level;
  return n;
}

export function upgradeCost(s: GameState, space: string): number {
  const g = spaceById(s, space).group;
  return g ? s.rules.groups[g].upgradeCost : 0;
}

export function upgradeRefund(s: GameState, space: string): number {
  return roundAmount(upgradeCost(s, space) * s.rules.settings.upgrade_refund_rate);
}

export function pledgeValue(s: GameState, space: string): number {
  return roundAmount((spaceById(s, space).price ?? 0) * s.rules.settings.pledge_rate);
}

/** RULES.md §9: 55% of the price, rounded up to ₯10. */
export function unpledgeCost(s: GameState, space: string): number {
  return ceil10((spaceById(s, space).price ?? 0) * s.rules.settings.unpledge_rate);
}

export function ownsDistrict(s: GameState, seat: Seat, group: string): boolean {
  return s.rules.groups[group].members.every((id) => s.props[id].owner === seat);
}

/** RULES.md §6: more than half of the district's properties. */
export function hasMajority(s: GameState, seat: Seat, group: string): boolean {
  const m = s.rules.groups[group].members;
  return 2 * m.filter((id) => s.props[id].owner === seat).length > m.length;
}

/** Current rent of a property (ignores pledge/ownership checks). */
export function rentOf(s: GameState, space: string): number {
  const sp = spaceById(s, space);
  const ps = s.props[space];
  if (!sp.rent) return 0;
  if (ps.level > 0) return sp.rent[ps.level];
  if (ps.owner !== null && sp.group && ownsDistrict(s, ps.owner, sp.group)) return sp.rent[0] * 2;
  return sp.rent[0];
}

/** Rent a lander would pay right now (0 if unowned, own, pledged or owner bankrupt). */
export function rentDue(s: GameState, space: string, payer: Seat): number {
  const ps = s.props[space];
  if (ps.owner === null || ps.owner === payer || ps.pledged || s.players[ps.owner].bankrupt) return 0;
  return rentOf(s, space);
}

/**
 * §9 upgrade legality, ignoring cash and exile (shared with `free_upgrade`): owned, majority
 * of the district, none of the owner's properties in the district pledged, below max level.
 */
export function canUpgradeIgnoringCash(s: GameState, seat: Seat, space: string): boolean {
  const sp = spaceById(s, space);
  const ps = s.props[space];
  if (sp.kind !== 'property' || !sp.group || ps.owner !== seat) return false;
  if (ps.level >= s.rules.settings.max_level) return false;
  if (!hasMajority(s, seat, sp.group)) return false;
  return !s.rules.groups[sp.group].members.some((id) => s.props[id].owner === seat && s.props[id].pledged);
}

export function canUpgrade(s: GameState, seat: Seat, space: string): boolean {
  return canUpgradeIgnoringCash(s, seat, space) && s.players[seat].cash >= upgradeCost(s, space);
}

export function canSellUpgrade(s: GameState, seat: Seat, space: string): boolean {
  const ps = s.props[space];
  return !!ps && ps.owner === seat && ps.level > 0;
}

export function canPledge(s: GameState, seat: Seat, space: string): boolean {
  const ps = s.props[space];
  return !!ps && ps.owner === seat && ps.level === 0 && !ps.pledged;
}

export function canUnpledge(s: GameState, seat: Seat, space: string): boolean {
  const ps = s.props[space];
  return !!ps && ps.owner === seat && ps.pledged && s.players[seat].cash >= unpledgeCost(s, space);
}

/** Cash a player could raise by selling every upgrade and pledging every property. */
export function liquidationValue(s: GameState, seat: Seat): number {
  let v = 0;
  for (const id of propertiesOf(s, seat)) {
    const ps = s.props[id];
    v += ps.level * upgradeRefund(s, id);
    if (!ps.pledged) v += pledgeValue(s, id);
  }
  return v;
}

/** RULES.md §11. Bankrupt players score −1 (they rank below every active player). */
export function scoreOf(s: GameState, seat: Seat): number {
  const p = s.players[seat];
  if (p.bankrupt) return -1;
  let v = p.cash + p.kleos * s.rules.settings.kleos_value;
  for (const id of propertiesOf(s, seat)) {
    const sp = spaceById(s, id);
    const ps = s.props[id];
    v += (sp.price ?? 0) - (ps.pledged ? pledgeValue(s, id) : 0);
    v += ps.level * upgradeCost(s, id);
  }
  return v;
}

export function scores(s: GameState): number[] {
  return s.players.map((p) => scoreOf(s, p.seat));
}

/** Every active player whose score equals the highest (ties: all), in seat order. */
export function leaders(s: GameState): Seat[] {
  const act = activeSeats(s);
  if (!act.length) return [];
  const sc = act.map((q) => scoreOf(s, q));
  const m = Math.max(...sc);
  return act.filter((_, i) => sc[i] === m);
}

/** RULES.md §8 targets. */
export function targetsOf(s: GameState, who: Who | undefined, actor: Seat, boundLeaders?: Seat[]): Seat[] {
  switch (who ?? 'self') {
    case 'self':
      return s.players[actor].bankrupt ? [] : [actor];
    case 'all':
      return [...(s.players[actor].bankrupt ? [] : [actor]), ...othersAfter(s, actor)];
    case 'others':
      return othersAfter(s, actor);
    case 'leader':
      return (boundLeaders ?? leaders(s)).filter((q) => !s.players[q].bankrupt);
  }
}

/** Players who may vote / sit on juries / take part in ostracism votes: active, not exiled. */
export function citizens(s: GameState): Seat[] {
  return s.players.filter((p) => !p.bankrupt && !p.exiled).map((p) => p.seat);
}

/** RULES.md §8.5 ostracism candidates. */
export function ostracismCandidates(s: GameState, actor: Seat): Seat[] {
  return s.players
    .filter((p) => !p.bankrupt && !p.exiled && !p.returning && p.finished === null && (p.hold === 0 || p.seat === actor))
    .map((p) => p.seat);
}

/** Trade partners for `seat` (RULES.md §12): active, not exiled, not `seat`. */
export function tradePartners(s: GameState, seat: Seat): Seat[] {
  return s.players.filter((p) => p.seat !== seat && !p.bankrupt && !p.exiled).map((p) => p.seat);
}

/** Properties a player could put in a trade: own, level 0. */
export function tradeable(s: GameState, seat: Seat): string[] {
  return propertiesOf(s, seat).filter((id) => s.props[id].level === 0);
}

// ---------------------------------------------------------------------------
// The walk: circuits, final approach, finish (ENGINE_NOTES.md §4)
// ---------------------------------------------------------------------------

/** Total `steps` at which a player reaches the finish, or null when the game has no finish. */
export function finishTarget(s: GameState): number | null {
  const f = s.rules.finish;
  if (!f || s.options.circuits === null) return null;
  return s.options.circuits * boardSize(s) + f.order;
}

export function progressOf(s: GameState, seat: Seat): Progress {
  const p = s.players[seat];
  const N = boardSize(s);
  const target = finishTarget(s);
  const circuits = Math.max(0, Math.floor(p.steps / N));
  const req = target === null ? null : s.options.circuits;
  const done = p.finished !== null;
  return {
    seat,
    circuits: req === null ? circuits : Math.min(circuits, req),
    circuitsRequired: req,
    finalApproach: req !== null && !done && circuits >= req,
    stepsToFinish: target === null || done || p.bankrupt ? null : Math.max(0, target - p.steps),
    finished: p.finished,
    lastTurn: !!s.finale && s.finale.toPlay.includes(seat),
  };
}

export function progress(s: GameState): Progress[] {
  return s.players.map((p) => progressOf(s, p.seat));
}

/** Seats that have finished, in order of arrival. */
export function finishOrder(s: GameState): Seat[] {
  return s.players
    .filter((p) => p.finished !== null)
    .sort((a, b) => (a.finished as number) - (b.finished as number))
    .map((p) => p.seat);
}
