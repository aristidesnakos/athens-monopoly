/**
 * Headless simulation (stands in for an `npm run sim` script): 1,000 full games of the
 * heuristic bots across 2–6 players, checking invariants after every action, then printing
 * game-length and seat-win statistics comparable with docs/game/DESIGN.md §6.
 *
 * Also 300 random-bot games as a fuzz test over random legal action sequences.
 */
import { describe, expect, it } from 'vitest';
import { heuristicBot, playGame, randomBot, scoreOf, type GameEvent, type GameState } from '../../src/game';
import { game } from './helpers';
import { Tracker } from './invariants';

// DESIGN.md §6 time model (seconds).
const TIME = { turn: 22, held: 6, buy: 10, rent: 4, card: 15, choice: 8, vote: 45, race: 20, ride: 8, upgrade: 6, trade: 30, pledge: 5, market: 15 };

/**
 * One human (seat 0) against bots, ENGINE_NOTES §4 / DESIGN.md §6: the human takes about 25 s
 * per turn (roll, watch the walk, read the arrival card, decide), a bot about 9 s (measured in the UI);
 * a held turn 5 s / 3 s. Extra seconds when the human must decide or read something.
 */
const SOLO = { humanTurn: 25, botTurn: 9, humanHeld: 5, botHeld: 3, humanBuy: 5, humanChoice: 6, humanCard: 8, botCard: 3, vote: 10, race: 5, tradeToHuman: 10, liquidate: 5 };
const HUMAN = 0;

function soloSeconds(e: GameEvent, decider: number | null): number {
  switch (e.type) {
    case 'turn_started':
      return e.seat === HUMAN ? (e.held ? SOLO.humanHeld : SOLO.humanTurn) : e.held ? SOLO.botHeld : SOLO.botTurn;
    case 'bought':
    case 'declined':
      return decider === HUMAN && (e.type === 'declined' || e.via === 'landing') ? SOLO.humanBuy : 0;
    case 'choice_made':
      return e.seat === HUMAN ? SOLO.humanChoice : 0;
    case 'card_drawn':
      return e.seat === HUMAN ? SOLO.humanCard : SOLO.botCard;
    case 'decree_proposed':
    case 'trial_opened':
    case 'ostracism_opened':
      return SOLO.vote;
    case 'race_result':
      return SOLO.race;
    case 'trade_proposed':
      return e.offer.to === HUMAN ? SOLO.tradeToHuman : 0;
    case 'debt':
      return e.seat === HUMAN ? SOLO.liquidate : 0;
    default:
      return 0;
  }
}

function seconds(e: GameEvent): number {
  switch (e.type) {
    case 'turn_started':
      return e.held ? TIME.held : TIME.turn;
    case 'bought':
      return e.via === 'landing' ? TIME.buy : TIME.market;
    case 'declined':
      return TIME.buy;
    case 'skipped':
      return e.what === 'buy' ? TIME.buy : e.what === 'market' ? TIME.market : e.what === 'ride' ? TIME.ride : 0;
    case 'money':
      return e.reason === 'rent' ? TIME.rent : 0;
    case 'card_drawn':
      return TIME.card;
    case 'choice_made':
      return TIME.choice;
    case 'decree_proposed':
    case 'trial_opened':
    case 'trial_declined':
    case 'ostracism_opened':
      return TIME.vote;
    case 'race_result':
      return TIME.race;
    case 'rode':
    case 'ride_declined':
      return TIME.ride;
    case 'upgraded':
      return e.free ? 0 : TIME.upgrade;
    case 'trade_accepted':
      return TIME.trade;
    case 'pledged':
      return TIME.pledge;
    case 'market_passed':
      return TIME.market;
    default:
      return 0;
  }
}

interface GameStats {
  minutes: number;
  soloMinutes: number;
  reason: string;
  turnsPerPlayer: number;
  heldShare: number;
  eventBankruptcies: number;
  finishers: number;
  firstFinisherWon: boolean;
  rounds: number;
  early: boolean;
  bankruptcies: number;
  winners: number[];
  kleosShare: number;
  steps: number;
  maxHeld: number;
  trades: number;
  ostracism: { leader: number; other: number; none: number };
  trial: { guilty: number; acquitted: number; declined: number };
  decrees: Record<string, number>;
  market: { buy: number; compel: number; pass: number };
}

function playOne(n: number, seed: number, kind: 'heuristic' | 'random'): GameStats {
  const s0 = game(n, `${kind}-${n}-${seed}`);
  const bots = Array.from({ length: n }, (_, i) => (kind === 'heuristic' ? heuristicBot(`${seed}-${i}`) : randomBot(`${seed}-${i}`)));
  const tr = new Tracker(s0);
  tr.check(s0);
  let secs = 0;
  let solo = 0;
  let turns = 0;
  let held = 0;
  const st: GameStats = {
    minutes: 0,
    soloMinutes: 0,
    reason: '',
    turnsPerPlayer: 0,
    heldShare: 0,
    eventBankruptcies: 0,
    finishers: 0,
    firstFinisherWon: false,
    rounds: 0,
    early: false,
    bankruptcies: 0,
    winners: [],
    kleosShare: 0,
    steps: 0,
    maxHeld: 0,
    trades: 0,
    ostracism: { leader: 0, other: 0, none: 0 },
    trial: { guilty: 0, acquitted: 0, declined: 0 },
    decrees: {},
    market: { buy: 0, compel: 0, pass: 0 },
  };
  let leadersBefore: number[] = [];
  const onStep = (next: GameState, evs: GameEvent[], a: { seat: number }, prev: GameState) => {
    for (const e of evs) {
      secs += seconds(e);
      solo += soloSeconds(e, a.seat);
      if (e.type === 'turn_started') {
        turns++;
        if (e.held) held++;
      }
      if (e.type === 'bankrupt' && e.creditors === 'bank') st.eventBankruptcies++;
      if (e.type === 'ostracism_opened') {
        const sc = prev.players.map((p) => scoreOf(prev, p.seat));
        const m = Math.max(...sc);
        leadersBefore = sc.map((v, i) => (v === m ? i : -1)).filter((i) => i >= 0);
      }
      if (e.type === 'ostracism_result') {
        if (e.exiled === null) st.ostracism.none++;
        else if (leadersBefore.includes(e.exiled)) st.ostracism.leader++;
        else st.ostracism.other++;
      }
      if (e.type === 'verdict') st.trial[e.guilty ? 'guilty' : 'acquitted']++;
      if (e.type === 'trial_declined') st.trial.declined++;
      if (e.type === 'vote_result') st.decrees[`${e.decree}:${e.passed ? 'pass' : 'fail'}`] = (st.decrees[`${e.decree}:${e.passed ? 'pass' : 'fail'}`] ?? 0) + 1;
      if (e.type === 'bought' && e.via === 'market') st.market.buy++;
      if (e.type === 'bought' && e.via === 'compulsory') st.market.compel++;
      if (e.type === 'market_passed') st.market.pass++;
      if (e.type === 'trade_accepted') st.trades++;
    }
    tr.events(evs);
    tr.check(next);
    if (tr.steps % 97 === 0) tr.roundTrip(next);
  };
  // events emitted while creating the game (first turn start)
  secs += TIME.turn;
  solo += SOLO.humanTurn;
  turns++;
  const { state, steps } = playGame(s0, bots, { onStep, maxSteps: 50_000 });
  const res = state.result!;
  const R = state.options.rounds!;
  st.minutes = secs / 60;
  st.soloMinutes = solo / 60;
  st.reason = res.reason;
  st.turnsPerPlayer = turns / n;
  st.heldShare = held / turns;
  const fin = state.players.filter((p) => p.finished !== null);
  st.finishers = fin.length;
  st.firstFinisherWon = fin.some((p) => p.finished === 1 && res.winners.includes(p.seat));
  st.rounds = res.round;
  st.early = res.reason === 'last_player';
  st.bankruptcies = state.players.filter((p) => p.bankrupt).length;
  st.winners = res.winners;
  const w = res.ranking[0];
  st.kleosShare = w.score > 0 ? (w.kleos * state.rules.settings.kleos_value) / w.score : 0;
  st.steps = steps;
  st.maxHeld = tr.maxHeldStreak;
  expect(res.round).toBeLessThanOrEqual(R);
  if (res.reason === 'rounds') expect(res.round).toBe(R);
  if (res.reason === 'finish') expect(fin.length).toBeGreaterThanOrEqual(1);
  return st;
}

const pct = (xs: number[], q: number) => {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(q * a.length))];
};
const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('bot simulation', () => {
  it('plays 1,000 heuristic games (200 per player count) with no illegal state', () => {
    const lines: string[] = [];
    lines.push(
      'players | games | hot-seat min (p10-p90) | 1 human + bots min (p10-p90) | rounds (median) | turns/player | held share | ended finish/bankruptcy/cap | bankruptcies/game (by events) | win rate by seat | first finisher wins | finishers/game | Kleos share of winner | trades/game | max consecutive held',
    );
    for (let n = 2; n <= 6; n++) {
      const G = 200;
      const all: GameStats[] = [];
      for (let g = 0; g < G; g++) all.push(playOne(n, g, 'heuristic'));
      const wins = Array(n).fill(0);
      for (const r of all) for (const w of r.winners) wins[w] += 1 / r.winners.length;
      const mins = all.map((r) => r.minutes);
      const smins = all.map((r) => r.soloMinutes);
      const share = (k: string) => `${((100 * all.filter((r) => r.reason === k).length) / G).toFixed(0)}%`;
      lines.push(
        [
          n,
          G,
          `${median(mins).toFixed(0)} (${pct(mins, 0.1).toFixed(0)}-${pct(mins, 0.9).toFixed(0)})`,
          `${median(smins).toFixed(0)} (${pct(smins, 0.1).toFixed(0)}-${pct(smins, 0.9).toFixed(0)})`,
          median(all.map((r) => r.rounds)),
          mean(all.map((r) => r.turnsPerPlayer)).toFixed(1),
          `${(100 * mean(all.map((r) => r.heldShare))).toFixed(1)}%`,
          `${share('finish')} / ${share('last_player')} / ${share('rounds')}`,
          `${mean(all.map((r) => r.bankruptcies)).toFixed(2)} (${mean(all.map((r) => r.eventBankruptcies)).toFixed(2)})`,
          wins.map((w) => ((100 * w) / G).toFixed(0)).join(' / '),
          `${((100 * all.filter((r) => r.firstFinisherWon).length) / G).toFixed(0)}%`,
          mean(all.map((r) => r.finishers)).toFixed(2),
          `${(100 * mean(all.map((r) => r.kleosShare))).toFixed(0)}%`,
          mean(all.map((r) => r.trades)).toFixed(2),
          Math.max(...all.map((r) => r.maxHeld)),
        ].join(' | '),
      );
      if (n === 4) {
        const sum = <K extends 'ostracism' | 'trial' | 'market'>(k: K) =>
          all.reduce((acc, r) => {
            for (const [kk, v] of Object.entries(r[k])) acc[kk] = (acc[kk] ?? 0) + (v as number);
            return acc;
          }, {} as Record<string, number>);
        const dec: Record<string, number> = {};
        for (const r of all) for (const [k, v] of Object.entries(r.decrees)) dec[k] = (dec[k] ?? 0) + v;
        lines.push(`  4p civic totals over ${G} games: ostracism ${JSON.stringify(sum('ostracism'))}, trial ${JSON.stringify(sum('trial'))}, market ${JSON.stringify(sum('market'))}`);
        lines.push(`  4p decrees: ${JSON.stringify(dec)}`);
      }
      expect(Math.max(...all.map((r) => r.maxHeld))).toBeLessThanOrEqual(2);
      // the cap is a safety net, never the normal ending
      expect(all.filter((r) => r.reason === 'rounds').length).toBe(0);
    }
    console.log('\n' + lines.join('\n'));
  });

  it('fuzz: 300 random-bot games (random legal actions, random trades) keep every invariant', () => {
    const lengths: number[] = [];
    for (let g = 0; g < 300; g++) {
      const n = 2 + (g % 5);
      const st = playOne(n, g, 'random');
      lengths.push(st.steps);
    }
    console.log(`random games: median ${median(lengths)} actions, max ${Math.max(...lengths)}`);
  });
});
