/**
 * Simple bots and a headless game driver.
 *
 * - `randomBot`: picks uniformly among legal actions (ends MANAGE with probability ½,
 *   occasionally proposes a random legal trade). Useful for fuzzing.
 * - `heuristicBot`: the policy of content/tools/simulate.py (buy with a ₯80 reserve, build
 *   on majorities, trade to complete districts, vote by self-interest, ostracise and accuse
 *   the leader, choose options by rough value), so statistics are comparable to DESIGN.md.
 *
 * Bots use their own PRNG; they never touch the game's.
 */
import type { Effect } from './content';
import { legalActions, reduce, waitingFor } from './engine';
import {
  canUpgrade,
  ceil10,
  finishTarget,
  hasMajority,
  levelsOf,
  othersAfter,
  ownsDistrict,
  pledgeValue,
  propertiesOf,
  scoreOf,
  spaceById,
  targetsOf,
  tradeable,
  unpledgeCost,
  upgradeCost,
} from './queries';
import { Random } from './rng';
import type { Action, GameEvent, GameState, Pending, Seat, TradeOffer } from './types';

export interface Bot {
  readonly name: string;
  act(state: GameState, seat: Seat): Action;
}

// ---------------------------------------------------------------------------
// Random bot
// ---------------------------------------------------------------------------

export function randomBot(seed: number | string = 0, opts: { tradeRate?: number } = {}): Bot {
  const rng = new Random(seed);
  const tradeRate = opts.tradeRate ?? 0.05;
  return {
    name: 'random',
    act(s, seat) {
      const p = s.pending!;
      const acts = legalActions(s, seat);
      if (p.kind === 'manage') {
        if (rng.next() < tradeRate) {
          const t = randomTrade(s, seat, rng);
          if (t) return t;
        }
        const others = acts.filter((a) => a.type !== 'done');
        if (!others.length || rng.next() < 0.5) return { type: 'done', seat };
        return rng.pick(others);
      }
      return rng.pick(acts);
    },
  };
}

function randomTrade(s: GameState, seat: Seat, rng: Random): Action | null {
  const partners = (s.pending as Extract<Pending, { kind: 'manage' }>).tradePartners;
  if (!partners.length) return null;
  const to = rng.pick(partners);
  const mine = tradeable(s, seat);
  const theirs = tradeable(s, to);
  const give = { cash: rng.next() < 0.5 ? rng.int(Math.min(s.players[seat].cash, 300) + 1) : 0, spaces: [] as string[] };
  const get = { cash: rng.next() < 0.3 ? rng.int(Math.min(s.players[to].cash, 300) + 1) : 0, spaces: [] as string[] };
  if (mine.length && rng.next() < 0.5) give.spaces.push(rng.pick(mine));
  if (theirs.length && rng.next() < 0.7) get.spaces.push(rng.pick(theirs));
  if (!give.cash && !get.cash && !give.spaces.length && !get.spaces.length) return null;
  return { type: 'propose_trade', seat, to, give, get };
}

// ---------------------------------------------------------------------------
// Heuristic bot
// ---------------------------------------------------------------------------

const RESERVE_BUY = 80;
const RESERVE_BUILD = 150;
const RESERVE_MARKET = 100;

function late(s: GameState, seat?: Seat): boolean {
  const target = finishTarget(s);
  if (target !== null) {
    const q = s.players[seat ?? s.current];
    return q.steps > 0.6 * target || s.finale !== null;
  }
  return s.options.rounds !== null && s.round > 0.6 * s.options.rounds;
}

/** Rough value of an effect to `seat` (bot evaluation only). */
function effectValue(s: GameState, seat: Seat, e: Effect, depth = 0): number {
  const me = s.players[seat];
  const props = propertiesOf(s, seat).length;
  const kv = s.rules.settings.kleos_value;
  switch (e.type) {
    case 'collect': {
      let v = (e.amount ?? 0) + (e.per_property ?? 0) * props;
      if (e.from === 'each_other') v *= othersAfter(s, seat).length;
      if (e.from === 'leader_ahead') v = othersAfter(s, seat).some((o) => scoreOf(s, o) > scoreOf(s, seat)) ? v : 0;
      return me.cash < 250 ? v * 1.6 : v;
    }
    case 'pay': {
      let v = (e.amount ?? 0) + (e.per_property ?? 0) * props + (e.per_level ?? 0) * levelsOf(s, seat);
      if (e.to === 'each_other') v *= othersAfter(s, seat).length;
      return -v;
    }
    case 'kleos':
      return e.amount * kv;
    case 'hold':
      return (late(s, seat) ? 20 : -10) * e.turns;
    case 'if_owner':
      return 0;
    case 'move_to': {
      if (depth > 1 || e.target.startsWith('next:')) return 20;
      const t = spaceById(s, e.target);
      return t.effect ? 0.6 * effectValue(s, seat, t.effect, depth + 1) : 20;
    }
    case 'move':
      return 0;
    case 'draw':
      return 40;
    case 'seq':
      return e.effects.reduce((a, x) => a + effectValue(s, seat, x, depth), 0);
    case 'choice':
      return Math.max(...e.options.map((o) => effectValue(s, seat, o.effect, depth + 1)));
    case 'free_upgrade':
      return 80;
    case 'release_pledges':
      return propertiesOf(s, seat)
        .filter((id) => s.props[id].pledged)
        .reduce((a, id) => a + pledgeValue(s, id), 0);
    default:
      return 0;
  }
}

/** Estimated score change per seat if an effect is applied with `actor` acting (decrees). */
function effectDelta(s: GameState, actor: Seat, e: Effect, bound?: Seat[]): number[] {
  const d = s.players.map(() => 0);
  const kv = s.rules.settings.kleos_value;
  const visit = (x: Effect, leadersBound?: Seat[]) => {
    if (x.type === 'seq') {
      const lb = leadersBound ?? targetsOf(s, 'leader', actor);
      x.effects.forEach((y) => visit(y, lb));
      return;
    }
    if (!('who' in x) && x.type !== 'collect' && x.type !== 'pay' && x.type !== 'kleos' && x.type !== 'release_pledges') return;
    const who = (x as { who?: 'self' | 'all' | 'others' | 'leader' }).who;
    for (const q of targetsOf(s, who, actor, leadersBound)) {
      if (x.type === 'collect') d[q] += x.amount ?? 0;
      else if (x.type === 'pay') d[q] -= (x.amount ?? 0) + (x.per_level ?? 0) * levelsOf(s, q) + (x.per_property ?? 0) * propertiesOf(s, q).length;
      else if (x.type === 'kleos') d[q] += x.amount * kv;
      else if (x.type === 'release_pledges')
        d[q] += propertiesOf(s, q)
          .filter((id) => s.props[id].pledged)
          .reduce((a, id) => a + pledgeValue(s, id), 0);
    }
  };
  visit(e, bound);
  return d;
}

function relative(s: GameState, d: number[], seat: Seat): number {
  const others = othersAfter(s, seat);
  const mean = others.length ? others.reduce((a, q) => a + d[q], 0) / others.length : 0;
  return d[seat] - mean;
}

function topBy<T>(xs: T[], key: (x: T) => number): T | undefined {
  let best: T | undefined;
  let bk = -Infinity;
  for (const x of xs) {
    const k = key(x);
    if (k > bk) {
      bk = k;
      best = x;
    }
  }
  return best;
}

/** Score-weighted value of a trade to the responder (positive = good for them). */
function tradeGain(s: GameState, o: TradeOffer): number {
  const me = o.to;
  let gain = o.give.cash - o.get.cash;
  for (const id of o.give.spaces) gain += spaceById(s, id).price ?? 0;
  for (const id of o.get.spaces) gain -= spaceById(s, id).price ?? 0;
  // majority effects
  const groups = new Set([...o.give.spaces, ...o.get.spaces].map((id) => spaceById(s, id).group!));
  for (const g of groups) {
    const members = s.rules.groups[g].members;
    const before = 2 * members.filter((id) => s.props[id].owner === me).length > members.length;
    const after =
      2 *
        members.filter((id) => (o.give.spaces.includes(id) ? true : o.get.spaces.includes(id) ? false : s.props[id].owner === me))
          .length >
      members.length;
    const worth = members.reduce((a, id) => a + (spaceById(s, id).price ?? 0), 0) * 0.5;
    if (after && !before) gain += worth;
    if (before && !after) gain -= worth;
  }
  return gain;
}

export function heuristicBot(seed: number | string = 0): Bot {
  const rng = new Random(seed);
  // trades already attempted in the current MANAGE phase (bots must not loop)
  let phaseKey = '';
  const tried = new Set<string>();

  function manage(s: GameState, seat: Seat, stage: string): Action {
    const key = `${s.turn}:${stage}`;
    if (key !== phaseKey) {
      phaseKey = key;
      tried.clear();
    }
    const me = s.players[seat];
    const mine = propertiesOf(s, seat);
    // unpledge, cheapest first
    const pledged = mine.filter((id) => s.props[id].pledged).sort((a, b) => (spaceById(s, a).price ?? 0) - (spaceById(s, b).price ?? 0));
    for (const id of pledged) if (me.cash - unpledgeCost(s, id) >= RESERVE_BUILD + 100) return { type: 'unpledge', seat, space: id };

    const partners = (s.pending as Extract<Pending, { kind: 'manage' }>).tradePartners;
    // buy the single missing property of a district
    for (const g of s.rules.groupIds) {
      const ids = s.rules.groups[g].members;
      const own = ids.filter((id) => s.props[id].owner === seat);
      if (own.length !== ids.length - 1) continue;
      const tk = `buy:${g}`;
      if (tried.has(tk)) continue;
      tried.add(tk);
      const id = ids.find((x) => s.props[x].owner !== seat)!;
      const ps = s.props[id];
      if (ps.owner === null || ps.level || ps.pledged || !partners.includes(ps.owner)) continue;
      if (ownsDistrict(s, ps.owner, g)) continue;
      const offer = ceil10((spaceById(s, id).price ?? 0) * 1.6);
      if (me.cash - offer >= RESERVE_BUILD && scoreOf(s, seat) < scoreOf(s, ps.owner) + 400 && rng.next() < 0.5)
        return { type: 'propose_trade', seat, to: ps.owner, give: { cash: offer, spaces: [] }, get: { cash: 0, spaces: [id] } };
    }
    // swap: hand over a property for one that builds towards a majority
    for (const g of s.rules.groupIds) {
      const ids = s.rules.groups[g].members;
      if (hasMajority(s, seat, g) || !ids.some((id) => s.props[id].owner === seat)) continue;
      const tk = `swap:${g}`;
      if (tried.has(tk)) continue;
      tried.add(tk);
      for (const id of ids) {
        const ps = s.props[id];
        if (ps.owner === null || ps.owner === seat || ps.level || ps.pledged || !partners.includes(ps.owner)) continue;
        const price = spaceById(s, id).price ?? 0;
        const give = mine.filter((j) => {
          const sj = spaceById(s, j);
          return (
            sj.group !== g && s.props[j].level === 0 && !s.props[j].pledged && !hasMajority(s, seat, sj.group!) && Math.abs((sj.price ?? 0) - price) <= 80
          );
        });
        if (give.length && rng.next() < 0.3) {
          const j = topBy(give, (k) => spaceById(s, k).price ?? 0)!;
          return { type: 'propose_trade', seat, to: ps.owner, give: { cash: 0, spaces: [j] }, get: { cash: 0, spaces: [id] } };
        }
        break;
      }
    }
    // upgrade, cheapest level first
    const el = mine.filter((id) => canUpgrade(s, seat, id));
    if (el.length) {
      el.sort((a, b) => s.props[a].level - s.props[b].level || upgradeCost(s, a) - upgradeCost(s, b));
      if (me.cash - upgradeCost(s, el[0]) >= RESERVE_BUILD) return { type: 'upgrade', seat, space: el[0] };
    }
    return { type: 'done', seat };
  }

  return {
    name: 'heuristic',
    act(s, seat) {
      const p = s.pending!;
      const me = s.players[seat];
      const my = scoreOf(s, seat);
      switch (p.kind) {
        case 'manage':
          return manage(s, seat, p.stage);
        case 'liquidate':
          return { type: 'auto_liquidate', seat };
        case 'trade_response':
          return tradeGain(s, p.offer) >= 0 ? { type: 'accept_trade', seat } : { type: 'reject_trade', seat };
        case 'buy': {
          const sp = spaceById(s, p.space);
          const completes = s.rules.groups[sp.group!].members.every((id) => id === p.space || s.props[id].owner === seat);
          return completes || me.cash - p.price >= RESERVE_BUY ? { type: 'buy', seat } : { type: 'decline', seat };
        }
        case 'choice': {
          const o = topBy(p.options, (x) => effectValue(s, seat, x.effect) + (rng.next() * 60 - 30))!;
          return { type: 'choose', seat, option: o.id };
        }
        case 'ride': {
          const start = s.rules.spaces[0].id;
          return { type: 'ride', seat, to: me.cash < 300 && p.destinations.includes(start) ? start : null };
        }
        case 'decree': {
          const d = topBy(p.decrees, (x) => relative(s, effectDelta(s, seat, x.effect), seat))!;
          return { type: 'decree', seat, decree: d.id };
        }
        case 'vote': {
          const d = effectDelta(s, p.ctx.actor, p.decree.effect);
          const rel = relative(s, d, seat);
          return { type: 'vote', seat, yes: rel >= 0 && (d[seat] >= 0 || rel > 0) };
        }
        case 'defendant': {
          const d = topBy(p.candidates, (q) => scoreOf(s, q))!;
          return { type: 'accuse', seat, defendant: scoreOf(s, d) > my + 100 ? d : null };
        }
        case 'jury':
          return { type: 'verdict', seat, guilty: scoreOf(s, p.defendant) > my };
        case 'ostracism': {
          const c = topBy(
            p.candidates.filter((q) => q !== seat),
            (q) => scoreOf(s, q),
          );
          return { type: 'ostracize', seat, name: c !== undefined && scoreOf(s, c) > my ? c : null };
        }
        case 'ostracism_pick':
          return { type: 'ostracize', seat, name: topBy(p.candidates, (q) => scoreOf(s, q)) ?? null };
        case 'market': {
          // complete a district: buy the missing property (unowned or compulsory)
          for (const g of s.rules.groupIds) {
            const ids = s.rules.groups[g].members;
            const own = ids.filter((id) => s.props[id].owner === seat);
            if (own.length !== ids.length - 1) continue;
            const id = ids.find((x) => s.props[x].owner !== seat)!;
            if (p.buy.includes(id) && me.cash - (spaceById(s, id).price ?? 0) >= RESERVE_MARKET) return { type: 'market_buy', seat, space: id };
            const c = p.compel.find((x) => x.space === id);
            if (c && me.cash - c.price >= RESERVE_MARKET) return { type: 'market_compel', seat, space: id };
          }
          const best = topBy(p.buy, (id) => {
            const g = spaceById(s, id).group!;
            return s.rules.groups[g].members.filter((x) => s.props[x].owner === seat).length * 10000 - (spaceById(s, id).price ?? 0);
          });
          if (best && me.cash - (spaceById(s, best).price ?? 0) >= RESERVE_MARKET) return { type: 'market_buy', seat, space: best };
          return { type: 'market_pass', seat };
        }
        case 'free_upgrade': {
          const id = topBy(p.spaces, (x) => spaceById(s, x).rent![Math.min(s.props[x].level + 1, s.rules.settings.max_level)])!;
          return { type: 'free_upgrade', seat, space: id };
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Driver
// ---------------------------------------------------------------------------

export interface PlayOptions {
  maxSteps?: number;
  onStep?: (next: GameState, events: GameEvent[], action: Action, prev: GameState) => void;
}

/** Drive a game to the end with one bot per seat. Returns the final state and step count. */
export function playGame(state: GameState, bots: Bot[], opts: PlayOptions = {}): { state: GameState; steps: number } {
  const maxSteps = opts.maxSteps ?? 200_000;
  let s = state;
  let steps = 0;
  while (!s.result) {
    const seats = waitingFor(s);
    if (!seats.length) throw new Error('game is stuck: no pending decision and not over');
    const seat = seats[0];
    const action = bots[seat].act(s, seat);
    const r = reduce(s, action);
    opts.onStep?.(r.state, r.events, action, s);
    s = r.state;
    if (++steps > maxSteps) throw new Error(`game did not finish within ${maxSteps} steps`);
  }
  return { state: s, steps };
}
