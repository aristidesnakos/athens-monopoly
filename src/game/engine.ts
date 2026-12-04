/**
 * The rules engine: a pure, deterministic state machine for docs/game/RULES.md.
 *
 *   createGame(board, cards, { players, seed, options }) → GameState
 *   reduce(state, action) → { state, events }
 *   legalActions(state) → Action[]
 *
 * Internally the engine runs a continuation stack (`state.stack`) of small tasks, so that
 * any effect can stop half-way for a human decision (`state.pending`) and resume after the
 * next action, while the whole state stays plain JSON.
 */
import { loadContent, type ChoiceOption, type Effect, type Rules } from './content';
import {
  activeSeats,
  boardSize,
  canPledge,
  canSellUpgrade,
  canUnpledge,
  canUpgrade,
  canUpgradeIgnoringCash,
  ceil10,
  citizens,
  finishTarget,
  floor10,
  leaders,
  levelsOf,
  liquidationValue,
  ostracismCandidates,
  othersAfter,
  ownsDistrict,
  pledgeValue,
  propertiesOf,
  rentDue,
  roundAmount,
  scoreOf,
  spaceById,
  targetsOf,
  tradePartners,
  unpledgeCost,
  upgradeCost,
  upgradeRefund,
} from './queries';
import { rollDie, seedRng, shuffleInPlace } from './rng';
import type {
  Action,
  DebtInfo,
  EffectCtx,
  GameEvent,
  GameOptions,
  GameResult,
  GameState,
  ManageStage,
  MoneyReason,
  Party,
  Pending,
  PropState,
  RankEntry,
  Seat,
  StepResult,
  Task,
  TradeOffer,
  TradeSide,
  WalkMode,
} from './types';

export class IllegalActionError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'IllegalActionError';
  }
}

export interface PlayerSetup {
  name?: string;
}

export interface CreateGameConfig {
  /** Number of players (2–6) or one entry per seat. */
  players: number | PlayerSetup[];
  seed: number | string;
  options?: GameOptions;
}

type Ev = GameEvent[];

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function newGame(board: unknown, cards: unknown, cfg: CreateGameConfig): StepResult {
  const rules: Rules = loadContent(board, cards);
  const setups: PlayerSetup[] =
    typeof cfg.players === 'number' ? Array.from({ length: cfg.players }, () => ({})) : cfg.players.map((p) => ({ ...p }));
  const n = setups.length;
  if (!Number.isInteger(n) || n < 2 || n > 6) throw new RangeError(`players must be 2 to 6 (got ${n})`);
  const opt = cfg.options ?? {};
  const rng = seedRng(cfg.seed);
  const names = setups.map((p, i) => p.name ?? `Player ${i + 1}`);
  if (opt.shuffleSeats) shuffleInPlace(rng, names);
  const decks: Record<string, string[]> = {};
  for (const d of rules.deckIds) decks[d] = shuffleInPlace(rng, [...rules.deckCards[d]]);
  const st = rules.settings;
  const props: Record<string, PropState> = {};
  for (const sp of rules.spaces) if (sp.kind === 'property') props[sp.id] = { owner: null, level: 0, pledged: false };
  const fin = rules.finish;
  const circuits = !fin ? null : opt.circuits !== undefined ? opt.circuits : fin.circuits[String(n)];
  if (circuits !== null && (!Number.isInteger(circuits) || circuits < 0)) throw new RangeError('options.circuits must be a non-negative integer or null');
  const defaultRounds = circuits !== null ? fin!.maxRounds : (st.rounds_by_players?.[String(n)] ?? fin?.maxRounds ?? null);
  const rounds = opt.rounds !== undefined ? opt.rounds : defaultRounds;
  if (rounds !== null && (!Number.isInteger(rounds) || rounds < 1)) throw new RangeError('options.rounds must be a positive integer or null');
  const s: GameState = {
    schema: 2,
    rules,
    seed: cfg.seed,
    rng,
    options: { rounds, circuits, maxNesting: opt.maxNesting ?? 3 },
    round: 1,
    turn: 0,
    current: 0,
    turnKind: 'normal',
    players: names.map((name, seat) => ({
      seat,
      name,
      cash: st.starting_cash + st.seat_bonus * seat,
      pos: 0,
      kleos: 0,
      hold: 0,
      exiled: false,
      bankrupt: false,
      returning: false,
      bankruptOrder: null,
      steps: 0,
      finished: null,
    })),
    props,
    decks,
    stack: [{ t: 'start_turn' }],
    pending: null,
    bankruptcies: 0,
    finale: null,
    result: null,
  };
  const ev: Ev = [{ type: 'game_started', players: n, rounds, circuits, seed: cfg.seed }, { type: 'round_started', round: 1 }];
  run(s, ev);
  return { state: s, events: ev };
}

/** Create a game, advanced to its first prompt. */
export function createGame(board: unknown, cards: unknown, cfg: CreateGameConfig): GameState {
  return newGame(board, cards, cfg).state;
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

function cloneState(s: GameState): GameState {
  const { rules, ...rest } = s;
  const c = structuredClone(rest) as GameState;
  c.rules = rules;
  return c;
}

/** Apply one action. Never mutates `state`. Throws IllegalActionError for illegal actions. */
export function reduce(state: GameState, action: Action): StepResult {
  if (state.result) throw new IllegalActionError('the game is over');
  const p = state.pending;
  if (!p) throw new IllegalActionError('the engine is not waiting for a decision');
  if (!action || typeof action !== 'object') throw new IllegalActionError('action must be an object');
  if (!p.seats.includes(action.seat)) throw new IllegalActionError(`seat ${action.seat} is not asked to act (waiting for ${p.seats.join(', ')})`);
  const s = cloneState(state);
  const ev: Ev = [];
  applyAction(s, action, ev);
  run(s, ev);
  return { state: s, events: ev };
}

// ---------------------------------------------------------------------------
// Interpreter loop
// ---------------------------------------------------------------------------

function run(s: GameState, ev: Ev): void {
  let guard = 0;
  while (!s.pending && !s.result) {
    if (++guard > 1_000_000) throw new Error('engine loop did not settle');
    const task = s.stack.pop();
    if (!task) throw new Error('engine stack empty without a pending decision');
    exec(s, task, ev);
  }
}

function push(s: GameState, ...tasks: Task[]): void {
  // Tasks are given in execution order; the stack's top is its end.
  for (let i = tasks.length - 1; i >= 0; i--) s.stack.push(tasks[i]);
}

function exec(s: GameState, t: Task, ev: Ev): void {
  switch (t.t) {
    case 'start_turn':
      return startTurn(s, ev);
    case 'end_turn':
      return endTurn(s, ev);
    case 'manage': {
      const p = s.players[t.seat];
      if (p.bankrupt || p.exiled) return;
      s.pending = { kind: 'manage', seats: [t.seat], stage: t.stage, tradePartners: tradePartners(s, t.seat) };
      ev.push({ type: 'manage_opened', seat: t.seat, stage: t.stage });
      return;
    }
    case 'roll': {
      const dice: number[] = [];
      for (let i = 0; i < s.rules.settings.dice; i++) dice.push(rollDie(s.rng));
      const total = dice.reduce((a, b) => a + b, 0);
      ev.push({ type: 'rolled', seat: t.seat, dice, total });
      startWalk(s, ev, t.seat, total, 'all', 'land', 0, 'dice');
      return;
    }
    case 'held_end': {
      const p = s.players[t.seat];
      if (p.bankrupt) return;
      p.hold = Math.max(0, p.hold - 1);
      ev.push({ type: 'hold_served', seat: p.seat, remaining: p.hold });
      if (p.hold === 0) {
        if (p.exiled) {
          p.exiled = false;
          ev.push({ type: 'exile_ended', seat: p.seat });
        }
        p.returning = true;
      }
      return;
    }
    case 'walk':
      return walk(s, t, ev);
    case 'land':
      return land(s, t.seat, t.depth, ev);
    case 'finish':
      return finishWalk(s, t.seat, ev);
    case 'effect':
      return execEffect(s, t.e, t.ctx, ev);
    case 'target':
      return execTarget(s, t.e, t.target, t.ctx, ev);
    case 'seq': {
      if (s.players[t.ctx.actor].bankrupt) return;
      if (t.i >= t.effects.length) return;
      push(s, { t: 'effect', e: t.effects[t.i], ctx: t.ctx }, { ...t, i: t.i + 1 });
      return;
    }
    case 'pay':
      return execPay(s, t, ev);
  }
}

// ---------------------------------------------------------------------------
// Turns
// ---------------------------------------------------------------------------

function startTurn(s: GameState, ev: Ev): void {
  const p = s.players[s.current];
  s.turn += 1;
  if (p.hold > 0) {
    s.turnKind = 'held';
    ev.push({ type: 'turn_started', seat: p.seat, round: s.round, held: true, exiled: p.exiled });
    push(s, { t: 'manage', seat: p.seat, stage: 'held' }, { t: 'held_end', seat: p.seat }, { t: 'end_turn' });
  } else {
    s.turnKind = 'normal';
    ev.push({ type: 'turn_started', seat: p.seat, round: s.round, held: false, exiled: false });
    push(
      s,
      { t: 'manage', seat: p.seat, stage: 'before_roll' },
      { t: 'roll', seat: p.seat },
      { t: 'manage', seat: p.seat, stage: 'after_land' },
      { t: 'end_turn' },
    );
  }
}

function endTurn(s: GameState, ev: Ev): void {
  const p = s.players[s.current];
  if (s.turnKind === 'normal' && !p.bankrupt) p.returning = false;
  ev.push({ type: 'turn_ended', seat: p.seat });
  const act = activeSeats(s);
  if (act.length <= 1) return finish(s, ev, 'last_player');
  const n = s.players.length;
  let next = -1;
  if (s.finale) {
    // ENGINE_NOTES §4.5: everyone who has not finished gets exactly one last turn.
    s.finale.toPlay = s.finale.toPlay.filter((q) => q !== s.current && !s.players[q].bankrupt && s.players[q].finished === null);
    if (!s.finale.toPlay.length) return finish(s, ev, 'finish');
    next = s.finale.toPlay[0];
  } else {
    for (let k = 1; k <= n; k++) {
      const q = (s.current + k) % n;
      if (!s.players[q].bankrupt && s.players[q].finished === null) {
        next = q;
        break;
      }
    }
    if (next < 0) return finish(s, ev, 'finish');
  }
  if (next <= s.current) {
    // round complete
    if (s.options.rounds !== null && s.round >= s.options.rounds) return finish(s, ev, 'rounds');
    s.round += 1;
    ev.push({ type: 'round_started', round: s.round });
  }
  s.current = next;
  push(s, { t: 'start_turn' });
}

function finish(s: GameState, ev: Ev, reason: GameResult['reason']): void {
  const entries = s.players.map((p) => ({ p, score: scoreOf(s, p.seat) }));
  entries.sort((a, b) => {
    if (a.p.bankrupt !== b.p.bankrupt) return a.p.bankrupt ? 1 : -1;
    if (a.p.bankrupt) return (b.p.bankruptOrder ?? 0) - (a.p.bankruptOrder ?? 0);
    if (b.score !== a.score) return b.score - a.score;
    if (b.p.kleos !== a.p.kleos) return b.p.kleos - a.p.kleos;
    return a.p.seat - b.p.seat;
  });
  const ranking: RankEntry[] = [];
  entries.forEach((e, i) => {
    const prev = ranking[i - 1];
    const tied = prev && !e.p.bankrupt && !prev.bankrupt && prev.score === e.score && prev.kleos === e.p.kleos;
    ranking.push({
      seat: e.p.seat,
      name: e.p.name,
      rank: tied ? prev.rank : i + 1,
      score: e.score,
      kleos: e.p.kleos,
      cash: e.p.cash,
      bankrupt: e.p.bankrupt,
    });
  });
  const winners = ranking.filter((r) => r.rank === 1 && !r.bankrupt).map((r) => r.seat);
  s.result = { reason, round: s.round, ranking, winners };
  s.pending = null;
  s.stack = [];
  ev.push({ type: 'game_over', result: s.result });
}

// ---------------------------------------------------------------------------
// Movement and landing
// ---------------------------------------------------------------------------

function startWalk(
  s: GameState,
  ev: Ev,
  seat: Seat,
  steps: number,
  mode: WalkMode,
  arrive: 'land' | 'land_if_start',
  depth: number,
  via: 'dice' | 'move' | 'move_to' | 'ride',
): void {
  const N = boardSize(s);
  const me = s.players[seat];
  const from = me.pos;
  // The final approach: the token stops at the finish whatever would carry it further.
  const target = finishTarget(s);
  let toFinish = false;
  if (target !== null && me.finished === null && steps > 0 && me.steps < target && me.steps + steps >= target) {
    steps = target - me.steps;
    toFinish = true;
  }
  const path: number[] = [];
  for (let k = 1; k <= steps; k++) path.push((from + k) % N);
  const mv: GameEvent = { type: 'moved', seat, from, to: path[path.length - 1] ?? from, path, via, backward: false };
  if (toFinish) mv.finish = true;
  ev.push(mv);
  if (steps <= 0) {
    push(s, { t: 'land', seat, depth });
    return;
  }
  push(s, { t: 'walk', seat, remaining: steps, mode, arrive, depth, ...(toFinish ? { finish: true } : {}) });
}

function walk(s: GameState, t: Extract<Task, { t: 'walk' }>, ev: Ev): void {
  const p = s.players[t.seat];
  if (p.bankrupt) return;
  const N = boardSize(s);
  let remaining = t.remaining;
  while (remaining > 0) {
    p.pos = (p.pos + 1) % N;
    p.steps += 1;
    remaining -= 1;
    if (p.steps > 0 && p.steps % N === 0) {
      const c = p.steps / N;
      const req = finishTarget(s) === null ? null : s.options.circuits;
      ev.push({ type: 'circuit_completed', seat: t.seat, circuits: c, required: req, finalApproach: req !== null && c >= req });
    }
    const sp = s.rules.spaces[p.pos];
    if (remaining === 0) {
      if (t.finish) push(s, { t: 'finish', seat: t.seat });
      else if (t.arrive === 'land' || sp.kind === 'start') push(s, { t: 'land', seat: t.seat, depth: t.depth });
      else ev.push({ type: 'arrived', seat: t.seat, space: sp.id });
      return;
    }
    if (sp.passEffect && (t.mode === 'all' || (t.mode === 'start_only' && sp.kind === 'start'))) {
      ev.push({ type: 'passed', seat: t.seat, space: sp.id });
      push(
        s,
        { t: 'effect', e: sp.passEffect, ctx: { actor: t.seat, depth: t.depth, source: { space: sp.id } } },
        { ...t, remaining },
      );
      return;
    }
  }
}

function land(s: GameState, seat: Seat, depth: number, ev: Ev): void {
  const p = s.players[seat];
  if (p.bankrupt) return;
  const sp = s.rules.spaces[p.pos];
  if (depth > s.options.maxNesting) {
    ev.push({ type: 'landed', seat, space: sp.id, depth, ignored: true });
    return;
  }
  ev.push({ type: 'landed', seat, space: sp.id, depth, ignored: false });
  const arr = sp.arrival;
  const actx: EffectCtx = { actor: seat, depth, source: { space: sp.id, arrival: arr.id } };
  ev.push({ type: 'arrival', seat, space: sp.id, card: arr.id, owner: sp.kind === 'property' ? s.props[sp.id].owner : null });
  if (sp.kind === 'property') {
    const ps = s.props[sp.id];
    // ENGINE_NOTES §4.5: business first (buy or rent), then the arrival effect.
    if (arr.effect) push(s, { t: 'effect', e: arr.effect, ctx: actx });
    if (ps.owner === null) {
      const price = sp.price ?? 0;
      if (p.cash >= price) s.pending = { kind: 'buy', seats: [seat], space: sp.id, price };
      else ev.push({ type: 'skipped', seat, what: 'buy', reason: 'cannot_afford', space: sp.id });
      return;
    }
    const r = rentDue(s, sp.id, seat);
    if (r > 0) push(s, { t: 'pay', payer: seat, amount: r, to: [ps.owner], reason: 'rent', space: sp.id });
    return;
  }
  if (arr.effect) push(s, { t: 'effect', e: arr.effect, ctx: actx });
}

/** The player's walk reaches the finish (ENGINE_NOTES §4.5). */
function finishWalk(s: GameState, seat: Seat, ev: Ev): void {
  const p = s.players[seat];
  if (p.bankrupt || p.finished !== null) return;
  const f = s.rules.finish!;
  ev.push({ type: 'landed', seat, space: f.space, depth: 0, ignored: false });
  const place = s.players.filter((q) => q.finished !== null).length + 1;
  const kleos = f.kleos[Math.min(place, f.kleos.length) - 1];
  p.finished = place;
  p.hold = 0;
  p.exiled = false;
  p.returning = false;
  ev.push({ type: 'finished', seat, place, space: f.space, kleos });
  if (kleos) changeKleos(s, ev, seat, kleos);
  if (!s.finale) {
    const toPlay = othersAfter(s, seat).filter((q) => s.players[q].finished === null);
    s.finale = { by: seat, round: s.round, toPlay };
    ev.push({ type: 'finale_started', by: seat, lastTurns: [...toPlay] });
  }
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

function transfer(s: GameState, ev: Ev, from: Party, to: Party, amount: number, reason: MoneyReason, space?: string): void {
  if (amount <= 0) return;
  if (from !== 'bank') {
    const p = s.players[from];
    if (p.cash < amount) throw new Error(`internal: seat ${from} cannot cover ${amount}`);
    p.cash -= amount;
  }
  if (to !== 'bank') s.players[to].cash += amount;
  const e: GameEvent = { type: 'money', from, to, amount, reason };
  if (space) e.space = space;
  ev.push(e);
}

function execPay(s: GameState, t: Extract<Task, { t: 'pay' }>, ev: Ev): void {
  const payer = s.players[t.payer];
  if (payer.bankrupt || t.amount <= 0) return;
  const creditors = t.to === 'bank' ? 'bank' : t.to.filter((q) => !s.players[q].bankrupt && q !== t.payer);
  if (creditors !== 'bank' && creditors.length === 0) return;
  const total = creditors === 'bank' ? t.amount : t.amount * creditors.length;
  if (payer.cash >= total) {
    if (creditors === 'bank') transfer(s, ev, t.payer, 'bank', total, t.reason, t.space);
    else for (const c of creditors) transfer(s, ev, t.payer, c, t.amount, t.reason, t.space);
    return;
  }
  if (payer.cash + liquidationValue(s, t.payer) >= total) {
    // RULES.md §10.1: the debtor raises money, then the payment is retried.
    push(s, { ...t, to: creditors });
    const debt: DebtInfo = { owed: total, to: creditors, reason: t.reason };
    s.pending = { kind: 'liquidate', seats: [t.payer], debt };
    ev.push({ type: 'debt', seat: t.payer, owed: total, to: creditors, cash: payer.cash });
    return;
  }
  bankrupt(s, ev, t.payer, creditors);
}

function sellUpgrade(s: GameState, ev: Ev, seat: Seat, space: string, reason: MoneyReason = 'upgrade_sale'): void {
  const ps = s.props[space];
  ps.level -= 1;
  ev.push({ type: 'upgrade_sold', seat, space, level: ps.level });
  transfer(s, ev, 'bank', seat, upgradeRefund(s, space), reason, space);
}

function pledge(s: GameState, ev: Ev, seat: Seat, space: string, reason: MoneyReason = 'pledge'): void {
  s.props[space].pledged = true;
  ev.push({ type: 'pledged', seat, space });
  transfer(s, ev, 'bank', seat, pledgeValue(s, space), reason, space);
}

/** RULES.md §10.1 "auto": sell upgrades highest level first, cheapest district first, then pledge cheapest first. */
function autoLiquidate(s: GameState, ev: Ev, seat: Seat, target: number, reason: MoneyReason): void {
  const p = s.players[seat];
  while (p.cash < target) {
    const mine = propertiesOf(s, seat);
    const ups = mine.filter((id) => s.props[id].level > 0);
    if (ups.length) {
      ups.sort((a, b) => s.props[b].level - s.props[a].level || upgradeCost(s, a) - upgradeCost(s, b) || s.rules.index[a] - s.rules.index[b]);
      sellUpgrade(s, ev, seat, ups[0], reason === 'bankruptcy' ? 'liquidation' : 'upgrade_sale');
      continue;
    }
    const pl = mine.filter((id) => canPledge(s, seat, id));
    if (pl.length) {
      pl.sort((a, b) => (spaceById(s, a).price ?? 0) - (spaceById(s, b).price ?? 0) || s.rules.index[a] - s.rules.index[b]);
      pledge(s, ev, seat, pl[0], reason === 'bankruptcy' ? 'liquidation' : 'pledge');
      continue;
    }
    return;
  }
}

function bankrupt(s: GameState, ev: Ev, seat: Seat, creditors: Seat[] | 'bank'): void {
  const p = s.players[seat];
  // §10.2: with every upgrade sold and every property pledged they still cannot pay.
  autoLiquidate(s, ev, seat, Number.POSITIVE_INFINITY, 'bankruptcy');
  const mine = propertiesOf(s, seat);
  if (creditors !== 'bank' && creditors.length === 1) {
    const c = creditors[0];
    transfer(s, ev, seat, c, p.cash, 'bankruptcy');
    for (const id of mine) {
      s.props[id].owner = c;
      ev.push({ type: 'property_transferred', space: id, from: seat, to: c, reason: 'bankruptcy' });
    }
  } else {
    if (creditors === 'bank' || creditors.length === 0) transfer(s, ev, seat, 'bank', p.cash, 'bankruptcy');
    else {
      const share = Math.floor(p.cash / creditors.length);
      for (const c of creditors) transfer(s, ev, seat, c, share, 'bankruptcy');
      transfer(s, ev, seat, 'bank', p.cash, 'bankruptcy');
    }
    for (const id of mine) {
      s.props[id] = { owner: null, level: 0, pledged: false };
      ev.push({ type: 'property_transferred', space: id, from: seat, to: null, reason: 'bankruptcy' });
    }
  }
  p.bankrupt = true;
  p.hold = 0;
  p.exiled = false;
  p.returning = false;
  s.bankruptcies += 1;
  p.bankruptOrder = s.bankruptcies;
  ev.push({ type: 'bankrupt', seat, creditors });
  if (seat === s.current) {
    // §10.3: if it was their turn, the turn ends at once.
    s.stack = [{ t: 'end_turn' }];
    s.pending = null;
  }
}

function changeKleos(s: GameState, ev: Ev, seat: Seat, delta: number): void {
  const p = s.players[seat];
  const before = p.kleos;
  p.kleos = Math.max(0, p.kleos + delta);
  if (p.kleos !== before || delta !== 0) ev.push({ type: 'kleos', seat, delta: p.kleos - before, total: p.kleos });
}

// ---------------------------------------------------------------------------
// Effect interpreter (RULES.md §8)
// ---------------------------------------------------------------------------

function execEffect(s: GameState, e: Effect, ctx: EffectCtx, ev: Ev): void {
  const actor = ctx.actor;
  const me = s.players[actor];
  if (me.bankrupt) return;
  const N = boardSize(s);
  switch (e.type) {
    case 'none':
      return;
    case 'collect':
    case 'pay':
    case 'kleos':
    case 'release_pledges': {
      const targets = targetsOf(s, e.who, actor, ctx.leaders);
      push(s, ...targets.map((target): Task => ({ t: 'target', e, target, ctx })));
      return;
    }
    case 'hold': {
      me.hold = Math.max(me.hold, e.turns);
      ev.push({ type: 'held', seat: actor, turns: e.turns, total: me.hold });
      return;
    }
    case 'move_to': {
      let d: number;
      if (e.target.startsWith('next:')) {
        const kind = e.target.slice(5);
        d = N;
        for (let k = 1; k <= N; k++) {
          if (s.rules.spaces[(me.pos + k) % N].kind === kind) {
            d = k;
            break;
          }
        }
      } else {
        d = (s.rules.index[e.target] - me.pos + N) % N || N;
      }
      startWalk(s, ev, actor, d, e.pass === false ? 'none' : 'all', 'land', ctx.depth + 1, 'move_to');
      return;
    }
    case 'move': {
      if (e.steps > 0) {
        startWalk(s, ev, actor, e.steps, 'all', 'land', ctx.depth + 1, 'move');
      } else {
        const from = me.pos;
        const path: number[] = [];
        for (let k = 1; k <= -e.steps; k++) path.push((((from - k) % N) + N) % N);
        me.pos = path[path.length - 1];
        me.steps += e.steps;
        ev.push({ type: 'moved', seat: actor, from, to: me.pos, path, via: 'move', backward: true });
        push(s, { t: 'land', seat: actor, depth: ctx.depth + 1 });
      }
      return;
    }
    case 'draw': {
      const deck = s.decks[e.deck];
      const card = deck.shift()!;
      deck.push(card);
      ev.push({ type: 'card_drawn', seat: actor, deck: e.deck, card });
      push(s, { t: 'effect', e: s.rules.cards[card].effect, ctx: { ...ctx, source: { card, deck: e.deck } } });
      return;
    }
    case 'toll': {
      const ps = s.props[e.space];
      const r = rentDue(s, e.space, actor);
      if (r > 0 && ps.owner !== null) {
        push(s, { t: 'pay', payer: actor, amount: roundAmount(r * (e.multiplier ?? 1)), to: [ps.owner], reason: 'toll', space: e.space });
      } else ev.push({ type: 'skipped', seat: actor, what: 'toll', reason: 'no_rent_due', space: e.space });
      return;
    }
    case 'choice':
      s.pending = { kind: 'choice', seats: [actor], options: e.options, ctx };
      return;
    case 'seq': {
      const c2: EffectCtx = ctx.leaders ? ctx : { ...ctx, leaders: leaders(s) };
      push(s, { t: 'seq', effects: e.effects, i: 0, ctx: c2 });
      return;
    }
    case 'free_upgrade': {
      const spaces = propertiesOf(s, actor).filter((id) => canUpgradeIgnoringCash(s, actor, id));
      if (spaces.length) s.pending = { kind: 'free_upgrade', seats: [actor], spaces, ctx };
      else if (e.fallback) push(s, { t: 'effect', e: e.fallback, ctx });
      return;
    }
    case 'ride': {
      if (me.cash < e.fare) {
        ev.push({ type: 'skipped', seat: actor, what: 'ride', reason: 'cannot_afford' });
        return;
      }
      const destinations = s.rules.spaces
        .filter((sp) => (sp.kind === 'transit' && sp.order !== me.pos) || sp.kind === 'start')
        .map((sp) => sp.id);
      if (!destinations.length) return;
      s.pending = { kind: 'ride', seats: [actor], fare: e.fare, destinations, ctx };
      return;
    }
    case 'vote':
      s.pending = { kind: 'decree', seats: [actor], decrees: e.decrees, ctx };
      return;
    case 'trial': {
      const candidates = othersAfter(s, actor);
      if (!candidates.length) {
        ev.push({ type: 'skipped', seat: actor, what: 'trial', reason: 'no_defendant' });
        return;
      }
      s.pending = { kind: 'defendant', seats: [actor], candidates, fine: e.fine, penalty: e.penalty, ctx };
      return;
    }
    case 'ostracism':
      return openOstracism(s, ev, e.turns, e.kleos, ctx);
    case 'race':
      return race(s, ev, e.prize, e.kleos, ctx);
    case 'if_owner': {
      const sp = ctx.source?.space;
      const owns = !!sp && !!s.props[sp] && s.props[sp].owner === actor;
      const next = owns ? e.then : e.else;
      if (next) push(s, { t: 'effect', e: next, ctx });
      return;
    }
    case 'market': {
      const buy: string[] = [];
      const compel: { space: string; price: number }[] = [];
      for (const sp of s.rules.spaces) {
        if (sp.kind !== 'property') continue;
        const ps = s.props[sp.id];
        const price = sp.price ?? 0;
        if (ps.owner === null) {
          if (me.cash >= price) buy.push(sp.id);
        } else if (ps.owner !== actor) {
          const o = s.players[ps.owner];
          const cp = ceil10(price * e.premium);
          if (!o.bankrupt && !o.exiled && ps.level === 0 && !ps.pledged && !ownsDistrict(s, ps.owner, sp.group!) && me.cash >= cp)
            compel.push({ space: sp.id, price: cp });
        }
      }
      if (!buy.length && !compel.length) {
        ev.push({ type: 'skipped', seat: actor, what: 'market', reason: 'nothing_available' });
        return;
      }
      s.pending = { kind: 'market', seats: [actor], premium: e.premium, buy, compel, ctx };
      return;
    }
  }
}

function execTarget(s: GameState, e: Effect, target: Seat, ctx: EffectCtx, ev: Ev): void {
  const q = s.players[target];
  if (q.bankrupt) return;
  switch (e.type) {
    case 'collect': {
      const amt = roundAmount((e.amount ?? 0) + (e.per_property ?? 0) * propertiesOf(s, target).length);
      if (amt <= 0) return;
      const from = e.from ?? 'bank';
      if (from === 'bank') transfer(s, ev, 'bank', target, amt, 'effect');
      else if (from === 'each_other') {
        push(s, ...othersAfter(s, target).map((o): Task => ({ t: 'pay', payer: o, amount: amt, to: [target], reason: 'effect' })));
      } else {
        // leader_ahead: the other active player with the highest score, ties → first in seat order after the target
        const others = othersAfter(s, target);
        if (!others.length) return;
        let L = others[0];
        let best = scoreOf(s, L);
        for (const o of others.slice(1)) {
          const sc = scoreOf(s, o);
          if (sc > best) {
            best = sc;
            L = o;
          }
        }
        if (best > scoreOf(s, target)) push(s, { t: 'pay', payer: L, amount: amt, to: [target], reason: 'effect' });
        else ev.push({ type: 'skipped', seat: target, what: 'collect', reason: 'no_leader_ahead' });
      }
      return;
    }
    case 'pay': {
      const amt = roundAmount(
        (e.amount ?? 0) + (e.per_property ?? 0) * propertiesOf(s, target).length + (e.per_level ?? 0) * levelsOf(s, target),
      );
      if (amt <= 0) return;
      if ((e.to ?? 'bank') === 'bank') push(s, { t: 'pay', payer: target, amount: amt, to: 'bank', reason: 'effect' });
      else push(s, { t: 'pay', payer: target, amount: amt, to: othersAfter(s, target), reason: 'effect' });
      return;
    }
    case 'kleos':
      changeKleos(s, ev, target, e.amount);
      return;
    case 'release_pledges': {
      const spaces = propertiesOf(s, target).filter((id) => s.props[id].pledged);
      for (const id of spaces) {
        s.props[id].pledged = false;
        ev.push({ type: 'unpledged', seat: target, space: id, free: true });
      }
      ev.push({ type: 'pledges_released', seat: target, spaces });
      return;
    }
    default:
      throw new Error(`internal: ${e.type} is not a targeted effect`);
  }
}

function openOstracism(s: GameState, ev: Ev, turns: number, kleos: number, ctx: EffectCtx): void {
  const actor = ctx.actor;
  const voters = citizens(s);
  const candidates = ostracismCandidates(s, actor);
  if (voters.length >= 3) {
    ev.push({ type: 'ostracism_opened', seat: actor, voters, candidates, mode: 'ballot' });
    const ballots: Record<string, Seat | null> = {};
    const waiting: Seat[] = [];
    for (const v of voters) {
      if (candidates.some((c) => c !== v)) waiting.push(v);
      else ballots[v] = null; // nobody to name: abstains automatically
    }
    if (!waiting.length) return resolveOstracism(s, ev, voters, ballots, turns, kleos, ctx);
    s.pending = { kind: 'ostracism', seats: waiting, voters, candidates, ballots, turns, kleos, ctx };
    return;
  }
  // §8.5.3: 2 voters or fewer — you alone may ostracise a candidate with a strictly higher score.
  const mine = scoreOf(s, actor);
  const eligible = candidates.filter((c) => c !== actor && scoreOf(s, c) > mine);
  ev.push({ type: 'ostracism_opened', seat: actor, voters, candidates: eligible, mode: 'trailing' });
  if (!eligible.length || s.players[actor].exiled) {
    ev.push({ type: 'ostracism_result', seat: actor, tally: {}, exiled: null, ballots: {} });
    return;
  }
  s.pending = { kind: 'ostracism_pick', seats: [actor], candidates: eligible, turns, kleos, ctx };
}

function ostracise(s: GameState, ev: Ev, seat: Seat, turns: number, kleos: number): void {
  const p = s.players[seat];
  p.hold = Math.max(p.hold, turns);
  p.exiled = true;
  ev.push({ type: 'ostracised', seat, turns: p.hold });
  if (kleos) changeKleos(s, ev, seat, kleos);
}

function resolveOstracism(
  s: GameState,
  ev: Ev,
  voters: Seat[],
  ballots: Record<string, Seat | null>,
  turns: number,
  kleos: number,
  ctx: EffectCtx,
): void {
  const tally: Record<string, number> = {};
  for (const v of voters) {
    const b = ballots[v];
    if (b !== null && b !== undefined) tally[b] = (tally[b] ?? 0) + 1;
  }
  const ranked = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  let exiled: Seat | null = null;
  const need = Math.ceil(voters.length / 2);
  if (ranked.length && ranked[0][1] >= need && (ranked.length === 1 || ranked[1][1] < ranked[0][1])) exiled = Number(ranked[0][0]);
  ev.push({ type: 'ostracism_result', seat: ctx.actor, tally, exiled, ballots });
  if (exiled !== null) ostracise(s, ev, exiled, turns, kleos);
}

function race(s: GameState, ev: Ev, prize: number, kleos: number, ctx: EffectCtx): void {
  const actor = ctx.actor;
  const order = [actor, ...othersAfter(s, actor)];
  let field = order.filter((q) => q === actor || (s.players[q].hold === 0 && !s.players[q].exiled && s.players[q].finished === null));
  for (let heat = 0; heat < 3; heat++) {
    const rolls = field.map((q) => {
      const roll = rollDie(s.rng);
      const bonus = heat === 0 && q === actor ? 1 : 0;
      return { seat: q, roll, bonus, total: roll + bonus };
    });
    ev.push({ type: 'race_rolls', heat, rolls });
    const m = Math.max(...rolls.map((r) => r.total));
    const top = rolls.filter((r) => r.total === m).map((r) => r.seat);
    if (top.length === 1) {
      ev.push({ type: 'race_result', winners: top, prize, kleos });
      transfer(s, ev, 'bank', top[0], prize, 'race');
      if (kleos) changeKleos(s, ev, top[0], kleos);
      return;
    }
    field = top;
  }
  const share = floor10(prize / field.length);
  ev.push({ type: 'race_result', winners: field, prize: share, kleos: 0 });
  for (const q of field) transfer(s, ev, 'bank', q, share, 'race');
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function bad(msg: string): never {
  throw new IllegalActionError(msg);
}

function expectKind<K extends Pending['kind']>(p: Pending, kind: K, a: Action): Extract<Pending, { kind: K }> {
  if (p.kind !== kind) bad(`action ${a.type} is not valid while waiting for ${p.kind}`);
  return p as Extract<Pending, { kind: K }>;
}

function isSpaceId(s: GameState, id: unknown): id is string {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(s.props, id);
}

function validTradeSide(x: unknown): x is TradeSide {
  if (!x || typeof x !== 'object') return false;
  const t = x as TradeSide;
  return Number.isInteger(t.cash) && t.cash >= 0 && Array.isArray(t.spaces) && new Set(t.spaces).size === t.spaces.length;
}

/** Why a trade is not allowed, or null if it is. */
export function tradeProblem(s: GameState, o: TradeOffer): string | null {
  if (!validTradeSide(o.give) || !validTradeSide(o.get)) return 'malformed trade';
  if (o.from === o.to) return 'cannot trade with yourself';
  const a = s.players[o.from];
  const b = s.players[o.to];
  if (!a || !b) return 'unknown seat';
  if (a.bankrupt || b.bankrupt) return 'bankrupt players cannot trade';
  if (a.exiled || b.exiled) return 'exiled players cannot trade';
  if (o.give.cash > a.cash) return 'proposer lacks the cash';
  if (o.get.cash > b.cash) return 'partner lacks the cash';
  for (const [side, owner] of [
    [o.give, o.from],
    [o.get, o.to],
  ] as const) {
    for (const id of side.spaces) {
      if (!isSpaceId(s, id)) return `unknown property ${String(id)}`;
      const ps = s.props[id];
      if (ps.owner !== owner) return `${id} is not owned by seat ${owner}`;
      if (ps.level > 0) return `${id} is upgraded (sell the upgrades first)`;
    }
  }
  if (!o.give.cash && !o.get.cash && !o.give.spaces.length && !o.get.spaces.length) return 'empty trade';
  return null;
}

function applyAction(s: GameState, a: Action, ev: Ev): void {
  const p = s.pending!;
  const seat = a.seat;
  switch (a.type) {
    // ----- manage / liquidation -----
    case 'done':
      expectKind(p, 'manage', a);
      s.pending = null;
      return;
    case 'upgrade': {
      expectKind(p, 'manage', a);
      if (!isSpaceId(s, a.space) || !canUpgrade(s, seat, a.space)) bad(`cannot upgrade ${a.space}`);
      transfer(s, ev, seat, 'bank', upgradeCost(s, a.space), 'upgrade', a.space);
      s.props[a.space].level += 1;
      ev.push({ type: 'upgraded', seat, space: a.space, level: s.props[a.space].level, free: false });
      return;
    }
    case 'sell_upgrade': {
      if (p.kind !== 'manage' && p.kind !== 'liquidate') bad(`cannot sell upgrades while waiting for ${p.kind}`);
      if (!isSpaceId(s, a.space) || !canSellUpgrade(s, seat, a.space)) bad(`cannot sell an upgrade on ${a.space}`);
      sellUpgrade(s, ev, seat, a.space);
      if (p.kind === 'liquidate') s.pending = null; // retry the payment
      return;
    }
    case 'pledge': {
      if (p.kind !== 'manage' && p.kind !== 'liquidate') bad(`cannot pledge while waiting for ${p.kind}`);
      if (!isSpaceId(s, a.space) || !canPledge(s, seat, a.space)) bad(`cannot pledge ${a.space}`);
      pledge(s, ev, seat, a.space);
      if (p.kind === 'liquidate') s.pending = null;
      return;
    }
    case 'unpledge': {
      expectKind(p, 'manage', a);
      if (!isSpaceId(s, a.space) || !canUnpledge(s, seat, a.space)) bad(`cannot unpledge ${a.space}`);
      transfer(s, ev, seat, 'bank', unpledgeCost(s, a.space), 'unpledge', a.space);
      s.props[a.space].pledged = false;
      ev.push({ type: 'unpledged', seat, space: a.space, free: false });
      return;
    }
    case 'auto_liquidate': {
      const lp = expectKind(p, 'liquidate', a);
      autoLiquidate(s, ev, seat, lp.debt.owed, lp.debt.reason);
      s.pending = null;
      return;
    }
    case 'propose_trade': {
      const mp = expectKind(p, 'manage', a);
      const offer: TradeOffer = {
        from: seat,
        to: a.to,
        give: { cash: a.give?.cash ?? 0, spaces: [...(a.give?.spaces ?? [])] },
        get: { cash: a.get?.cash ?? 0, spaces: [...(a.get?.spaces ?? [])] },
      };
      const why = tradeProblem(s, offer);
      if (why) bad(`illegal trade: ${why}`);
      ev.push({ type: 'trade_proposed', offer });
      s.stack.push({ t: 'manage', seat, stage: mp.stage });
      s.pending = { kind: 'trade_response', seats: [a.to], offer };
      return;
    }
    case 'accept_trade':
    case 'reject_trade': {
      const tp = expectKind(p, 'trade_response', a);
      const o = tp.offer;
      if (a.type === 'accept_trade') {
        const why = tradeProblem(s, o);
        if (why) bad(`trade no longer valid: ${why}`);
        transfer(s, ev, o.from, o.to, o.give.cash, 'trade');
        transfer(s, ev, o.to, o.from, o.get.cash, 'trade');
        for (const id of o.give.spaces) {
          s.props[id].owner = o.to;
          ev.push({ type: 'property_transferred', space: id, from: o.from, to: o.to, reason: 'trade' });
        }
        for (const id of o.get.spaces) {
          s.props[id].owner = o.from;
          ev.push({ type: 'property_transferred', space: id, from: o.to, to: o.from, reason: 'trade' });
        }
        ev.push({ type: 'trade_accepted', offer: o });
      } else ev.push({ type: 'trade_rejected', offer: o });
      s.pending = null;
      return;
    }
    // ----- landing -----
    case 'buy': {
      const bp = expectKind(p, 'buy', a);
      transfer(s, ev, seat, 'bank', bp.price, 'buy', bp.space);
      s.props[bp.space].owner = seat;
      ev.push({ type: 'bought', seat, space: bp.space, price: bp.price, via: 'landing' });
      s.pending = null;
      return;
    }
    case 'decline': {
      const bp = expectKind(p, 'buy', a);
      ev.push({ type: 'declined', seat, space: bp.space });
      s.pending = null;
      return;
    }
    case 'choose': {
      const cp = expectKind(p, 'choice', a);
      const opt = cp.options.find((o) => o.id === a.option) ?? bad(`unknown option ${a.option}`);
      ev.push({ type: 'choice_made', seat, option: opt.id });
      s.pending = null;
      push(s, { t: 'effect', e: opt.effect, ctx: cp.ctx });
      return;
    }
    case 'ride': {
      const rp = expectKind(p, 'ride', a);
      s.pending = null;
      if (a.to === null) {
        ev.push({ type: 'ride_declined', seat });
        return;
      }
      if (!rp.destinations.includes(a.to)) bad(`cannot ride to ${a.to}`);
      const me = s.players[seat];
      const fromId = s.rules.spaces[me.pos].id;
      transfer(s, ev, seat, 'bank', rp.fare, 'fare');
      ev.push({ type: 'rode', seat, from: fromId, to: a.to, fare: rp.fare });
      const N = boardSize(s);
      const d = (s.rules.index[a.to] - me.pos + N) % N || N;
      startWalk(s, ev, seat, d, 'start_only', 'land_if_start', rp.ctx.depth + 1, 'ride');
      return;
    }
    // ----- Pnyx -----
    case 'decree': {
      const dp = expectKind(p, 'decree', a);
      const decree = dp.decrees.find((d) => d.id === a.decree) ?? bad(`unknown decree ${a.decree}`);
      const voters = citizens(s);
      ev.push({ type: 'decree_proposed', seat, decree: decree.id, voters });
      if (!voters.length) {
        ev.push({ type: 'vote_result', seat, decree: decree.id, yes: 0, no: 0, passed: false, ballots: {} });
        s.pending = null;
        return;
      }
      s.pending = { kind: 'vote', seats: [...voters], decree, voters, ballots: {}, ctx: dp.ctx };
      return;
    }
    case 'vote': {
      const vp = expectKind(p, 'vote', a);
      if (typeof a.yes !== 'boolean') bad('vote needs yes: boolean');
      vp.ballots[seat] = a.yes;
      vp.seats = vp.seats.filter((q) => q !== seat);
      ev.push({ type: 'ballot_cast', seat, ballot: 'vote' });
      if (vp.seats.length) return;
      const yes = vp.voters.filter((q) => vp.ballots[q]).length;
      const no = vp.voters.length - yes;
      const passed = yes > no;
      ev.push({ type: 'vote_result', seat: vp.ctx.actor, decree: vp.decree.id, yes, no, passed, ballots: { ...vp.ballots } });
      s.pending = null;
      if (passed) push(s, { t: 'effect', e: vp.decree.effect, ctx: { ...vp.ctx, leaders: undefined, source: { ...vp.ctx.source } } });
      return;
    }
    // ----- Areopagus -----
    case 'accuse': {
      const dp = expectKind(p, 'defendant', a);
      s.pending = null;
      if (a.defendant === null) {
        ev.push({ type: 'trial_declined', seat });
        return;
      }
      if (!dp.candidates.includes(a.defendant)) bad(`seat ${a.defendant} cannot be accused`);
      const d = a.defendant;
      const jurors = citizens(s).filter((q) => q !== seat && q !== d);
      ev.push({ type: 'trial_opened', prosecutor: seat, defendant: d, jurors });
      if (!jurors.length) {
        const pr = rollDie(s.rng);
        const dr = rollDie(s.rng);
        ev.push({ type: 'trial_dice', prosecutor: seat, defendant: d, prosecutorRoll: pr, defendantRoll: dr });
        resolveTrial(s, ev, seat, d, pr > dr, pr > dr ? 1 : 0, pr > dr ? 0 : 1, {}, dp.fine, dp.penalty);
        return;
      }
      s.pending = { kind: 'jury', seats: [...jurors], prosecutor: seat, defendant: d, jurors, ballots: {}, fine: dp.fine, penalty: dp.penalty, ctx: dp.ctx };
      return;
    }
    case 'verdict': {
      const jp = expectKind(p, 'jury', a);
      if (typeof a.guilty !== 'boolean') bad('verdict needs guilty: boolean');
      jp.ballots[seat] = a.guilty;
      jp.seats = jp.seats.filter((q) => q !== seat);
      ev.push({ type: 'ballot_cast', seat, ballot: 'jury' });
      if (jp.seats.length) return;
      const g = jp.jurors.filter((q) => jp.ballots[q]).length;
      const i = jp.jurors.length - g;
      s.pending = null;
      resolveTrial(s, ev, jp.prosecutor, jp.defendant, g > i, g, i, { ...jp.ballots }, jp.fine, jp.penalty);
      return;
    }
    // ----- Kerameikos -----
    case 'ostracize': {
      if (p.kind === 'ostracism') {
        if (a.name !== null && (!p.candidates.includes(a.name) || a.name === seat)) bad(`seat ${seat} cannot name ${a.name}`);
        p.ballots[seat] = a.name;
        p.seats = p.seats.filter((q) => q !== seat);
        ev.push({ type: 'ballot_cast', seat, ballot: 'ostracism' });
        if (p.seats.length) return;
        s.pending = null;
        resolveOstracism(s, ev, p.voters, p.ballots, p.turns, p.kleos, p.ctx);
        return;
      }
      const op = expectKind(p, 'ostracism_pick', a);
      s.pending = null;
      if (a.name === null) {
        ev.push({ type: 'ostracism_result', seat, tally: {}, exiled: null, ballots: { [seat]: null } });
        return;
      }
      if (!op.candidates.includes(a.name)) bad(`seat ${a.name} cannot be ostracised`);
      ev.push({ type: 'ostracism_result', seat, tally: { [a.name]: 1 }, exiled: a.name, ballots: { [seat]: a.name } });
      ostracise(s, ev, a.name, op.turns, op.kleos);
      return;
    }
    // ----- Agora -----
    case 'market_buy': {
      const mp = expectKind(p, 'market', a);
      if (!mp.buy.includes(a.space)) bad(`cannot buy ${a.space} at the market`);
      const price = spaceById(s, a.space).price ?? 0;
      transfer(s, ev, seat, 'bank', price, 'market', a.space);
      s.props[a.space].owner = seat;
      ev.push({ type: 'bought', seat, space: a.space, price, via: 'market' });
      s.pending = null;
      return;
    }
    case 'market_compel': {
      const mp = expectKind(p, 'market', a);
      const c = mp.compel.find((x) => x.space === a.space) ?? bad(`cannot compulsorily purchase ${a.space}`);
      const owner = s.props[a.space].owner!;
      transfer(s, ev, seat, owner, c.price, 'compulsory_purchase', a.space);
      s.props[a.space].owner = seat;
      ev.push({ type: 'property_transferred', space: a.space, from: owner, to: seat, reason: 'compulsory' });
      ev.push({ type: 'bought', seat, space: a.space, price: c.price, via: 'compulsory', from: owner });
      s.pending = null;
      return;
    }
    case 'market_pass':
      expectKind(p, 'market', a);
      ev.push({ type: 'market_passed', seat });
      s.pending = null;
      return;
    // ----- cards -----
    case 'free_upgrade': {
      const fp = expectKind(p, 'free_upgrade', a);
      s.pending = null;
      if (a.space === null) {
        ev.push({ type: 'skipped', seat, what: 'free_upgrade', reason: 'declined' });
        return;
      }
      if (!fp.spaces.includes(a.space)) bad(`cannot upgrade ${a.space} for free`);
      s.props[a.space].level += 1;
      ev.push({ type: 'upgraded', seat, space: a.space, level: s.props[a.space].level, free: true });
      return;
    }
    default:
      bad(`unknown action ${(a as { type: string }).type}`);
  }
}

function resolveTrial(
  s: GameState,
  ev: Ev,
  prosecutor: Seat,
  defendant: Seat,
  guilty: boolean,
  guiltyVotes: number,
  innocentVotes: number,
  ballots: Record<string, boolean>,
  fine: number,
  penalty: number,
): void {
  ev.push({ type: 'verdict', prosecutor, defendant, guilty, guiltyVotes, innocentVotes, ballots });
  if (guilty) push(s, { t: 'pay', payer: defendant, amount: fine, to: [prosecutor], reason: 'fine' });
  else push(s, { t: 'pay', payer: prosecutor, amount: penalty, to: [defendant], reason: 'penalty' });
}

// ---------------------------------------------------------------------------
// Legal actions, defaults
// ---------------------------------------------------------------------------

/**
 * Every enumerable legal action for every seat currently asked to act (or only `seat`).
 * `propose_trade` is not enumerated (the space of offers is unbounded): `pending.tradePartners`
 * lists who can be offered a trade, and `tradeProblem`/`isLegal` validate a concrete offer.
 */
export function legalActions(s: GameState, seat?: Seat): Action[] {
  const p = s.pending;
  if (!p || s.result) return [];
  const out: Action[] = [];
  const seats = seat === undefined ? p.seats : p.seats.filter((q) => q === seat);
  for (const q of seats) {
    switch (p.kind) {
      case 'manage': {
        out.push({ type: 'done', seat: q });
        for (const id of propertiesOf(s, q)) {
          if (canUpgrade(s, q, id)) out.push({ type: 'upgrade', seat: q, space: id });
          if (canSellUpgrade(s, q, id)) out.push({ type: 'sell_upgrade', seat: q, space: id });
          if (canPledge(s, q, id)) out.push({ type: 'pledge', seat: q, space: id });
          if (canUnpledge(s, q, id)) out.push({ type: 'unpledge', seat: q, space: id });
        }
        break;
      }
      case 'liquidate':
        out.push({ type: 'auto_liquidate', seat: q });
        for (const id of propertiesOf(s, q)) {
          if (canSellUpgrade(s, q, id)) out.push({ type: 'sell_upgrade', seat: q, space: id });
          if (canPledge(s, q, id)) out.push({ type: 'pledge', seat: q, space: id });
        }
        break;
      case 'trade_response':
        out.push({ type: 'accept_trade', seat: q }, { type: 'reject_trade', seat: q });
        break;
      case 'buy':
        out.push({ type: 'buy', seat: q }, { type: 'decline', seat: q });
        break;
      case 'choice':
        for (const o of p.options) out.push({ type: 'choose', seat: q, option: o.id });
        break;
      case 'ride':
        out.push({ type: 'ride', seat: q, to: null });
        for (const d of p.destinations) out.push({ type: 'ride', seat: q, to: d });
        break;
      case 'decree':
        for (const d of p.decrees) out.push({ type: 'decree', seat: q, decree: d.id });
        break;
      case 'vote':
        out.push({ type: 'vote', seat: q, yes: true }, { type: 'vote', seat: q, yes: false });
        break;
      case 'defendant':
        out.push({ type: 'accuse', seat: q, defendant: null });
        for (const d of p.candidates) out.push({ type: 'accuse', seat: q, defendant: d });
        break;
      case 'jury':
        out.push({ type: 'verdict', seat: q, guilty: true }, { type: 'verdict', seat: q, guilty: false });
        break;
      case 'ostracism':
        out.push({ type: 'ostracize', seat: q, name: null });
        for (const c of p.candidates) if (c !== q) out.push({ type: 'ostracize', seat: q, name: c });
        break;
      case 'ostracism_pick':
        out.push({ type: 'ostracize', seat: q, name: null });
        for (const c of p.candidates) out.push({ type: 'ostracize', seat: q, name: c });
        break;
      case 'market':
        out.push({ type: 'market_pass', seat: q });
        for (const id of p.buy) out.push({ type: 'market_buy', seat: q, space: id });
        for (const c of p.compel) out.push({ type: 'market_compel', seat: q, space: c.space });
        break;
      case 'free_upgrade':
        out.push({ type: 'free_upgrade', seat: q, space: null });
        for (const id of p.spaces) out.push({ type: 'free_upgrade', seat: q, space: id });
        break;
    }
  }
  return out;
}

/** True if `reduce(state, action)` would accept the action. */
export function isLegal(s: GameState, a: Action): boolean {
  try {
    reduce(s, a);
    return true;
  } catch (e) {
    if (e instanceof IllegalActionError) return false;
    throw e;
  }
}

/** RULES.md §13: the action to take for `seat` if a timer expires. */
export function defaultAction(s: GameState, seat: Seat): Action | null {
  const p = s.pending;
  if (!p || !p.seats.includes(seat)) return null;
  switch (p.kind) {
    case 'manage':
      return { type: 'done', seat };
    case 'liquidate':
      return { type: 'auto_liquidate', seat };
    case 'trade_response':
      return { type: 'reject_trade', seat };
    case 'buy':
      return { type: 'decline', seat };
    case 'choice':
      return { type: 'choose', seat, option: p.options[0].id };
    case 'ride':
      return { type: 'ride', seat, to: null };
    case 'decree':
      return { type: 'decree', seat, decree: p.decrees[0].id };
    case 'vote':
      return { type: 'vote', seat, yes: false };
    case 'defendant':
      return { type: 'accuse', seat, defendant: null };
    case 'jury':
      return { type: 'verdict', seat, guilty: false };
    case 'ostracism':
    case 'ostracism_pick':
      return { type: 'ostracize', seat, name: null };
    case 'market':
      return { type: 'market_pass', seat };
    case 'free_upgrade':
      return { type: 'free_upgrade', seat, space: null };
  }
}

/** The seats the engine is waiting for (empty when the game is over). */
export function waitingFor(s: GameState): Seat[] {
  return s.pending && !s.result ? [...s.pending.seats] : [];
}

export type { ChoiceOption, ManageStage };

/**
 * Scenario/debug helper (tests, tutorials, a UI sandbox): while `seat` (default: the seat
 * in MANAGE) is at a MANAGE prompt, apply `effect` as if that player had caused it, then
 * return to the same MANAGE prompt. Not part of normal play.
 */
export function debugApplyEffect(state: GameState, effect: Effect, seat?: Seat): StepResult {
  const p = state.pending;
  if (!p || p.kind !== 'manage') throw new IllegalActionError('debugApplyEffect needs a MANAGE prompt');
  const s = cloneState(state);
  const ev: Ev = [];
  const actor = seat ?? p.seats[0];
  s.stack.push({ t: 'manage', seat: p.seats[0], stage: p.stage });
  s.stack.push({ t: 'effect', e: effect, ctx: { actor, depth: 0 } });
  s.pending = null;
  run(s, ev);
  return { state: s, events: ev };
}
