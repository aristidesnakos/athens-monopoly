import { describe, expect, it } from 'vitest';
import {
  ContentError,
  createGame,
  defaultAction,
  deserialize,
  heuristicBot,
  IllegalActionError,
  legalActions,
  loadContent,
  newGame,
  playGame,
  randomBot,
  reduce,
  serialize,
  viewFor,
  type Action,
  type GameState,
} from '../../src/game';
import { act, board, cards, evs, fx, game, tweak } from './helpers';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const clone = (x: unknown): any => JSON.parse(JSON.stringify(x));

describe('content loading', () => {
  it('loads the shipped content', () => {
    const r = loadContent(board, cards);
    expect(r.spaces).toHaveLength(44);
    expect(r.spaces[0].id).toBe('syntagma');
    expect(Object.keys(r.groups)).toHaveLength(9);
    expect(r.deckIds).toEqual(['mythos', 'polis', 'winds']);
    expect(r.groups.exarcheia.members).toEqual(['neapoli', 'kallidromiou', 'exarcheia_sq']);
    expect(Object.isFrozen(r.spaces[3])).toBe(true);
  });

  it('rejects unknown effect types, bad references and order gaps, listing every problem', () => {
    const b = clone(board);
    b.spaces[4].effect = { type: 'teleport' };
    b.spaces[6].effect = { type: 'draw', deck: 'nope' };
    b.spaces[18].effect.premium = 'lots';
    b.spaces[43].order = 50;
    const c = clone(cards);
    c.decks[0].cards[1].effect = { type: 'move_to', target: 'atlantis' };
    try {
      loadContent(b, c);
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ContentError);
      const p = (e as ContentError).problems.join('\n');
      expect(p).toMatch(/lycabettus\)\.effect\.type: unknown effect type "teleport"/);
      expect(p).toMatch(/strefi\)\.effect\.deck: unknown deck "nope"/);
      expect(p).toMatch(/agora\)\.effect\.premium: required number/);
      expect(p).toMatch(/order must run 0\.\.N-1/);
      expect(p).toMatch(/pheidippides\)\.effect\.target: unknown space atlantis/);
    }
  });

  it('rejects nested bad effects inside choice, seq, vote and free_upgrade', () => {
    const b = clone(board);
    b.spaces[27].effect.options[0].effect.effects[0] = { type: 'hold' };
    b.spaces[26].effect.decrees[0].effect = { type: 'collect', who: 'everyone' };
    const c = clone(cards);
    c.decks[0].cards.find((x: { id: string }) => x.id === 'hadrian_benefactor').effect.fallback = { type: 'bogus' };
    expect(() => loadContent(b, c)).toThrow(/who: must be one of[\s\S]*turns: required integer[\s\S]*fallback\.type: unknown effect type/);
  });

  it('exposes the optional title and tolerates unknown top-level keys', () => {
    expect(loadContent(board, cards).title).toEqual({
      en: 'Peripatos',
      el: 'Περίπατος',
      subtitle: { en: 'A walk through Athens', el: 'Ένας περίπατος στην Αθήνα' },
    });
    const b = clone(board);
    b.someFutureKey = { anything: true };
    delete b.title;
    expect(loadContent(b, { ...cards, extra: 1 }).title).toBeNull();
    const bad = clone(board);
    bad.title = { en: 'Peripatos' };
    expect(() => loadContent(bad, cards)).toThrow(/board\.title/);
  });

  it('rejects missing settings and bad rent ladders', () => {
    const b = clone(board);
    delete b.settings.salary;
    b.spaces[1].rent = [1, 2, 3];
    expect(() => loadContent(b, cards)).toThrow(/settings\.salary[\s\S]*voukourestiou\)\.rent/);
  });
});

describe('setup', () => {
  it('gives each seat starting cash plus the seat bonus, on Syntagma, and the circuits by count', () => {
    for (let n = 2; n <= 6; n++) {
      const s = game(n, 3);
      expect(s.players.map((p) => p.cash)).toEqual(Array.from({ length: n }, (_, i) => 1300 + 100 * i));
      expect(s.players.every((p) => p.pos === 0 && p.kleos === 0 && p.hold === 0)).toBe(true);
      expect(s.options.circuits).toBe(board.finish.circuits_by_players[String(n) as '2']);
      expect(s.options.rounds).toBe(board.finish.max_rounds);
      expect(s.players.every((p) => p.steps === 0 && p.finished === null)).toBe(true);
      expect(s.pending).toMatchObject({ kind: 'manage', seats: [0], stage: 'before_roll' });
    }
  });

  it('rejects player counts outside 2..6', () => {
    expect(() => game(1)).toThrow(RangeError);
    expect(() => game(7)).toThrow(RangeError);
  });

  it('shuffles every deck from the seed, and seat order only when asked', () => {
    const a = game(4, 'x');
    const b = game(4, 'x');
    const c = game(4, 'y');
    expect(a.decks).toEqual(b.decks);
    expect(a.decks).not.toEqual(c.decks);
    for (const d of a.rules.deckIds) expect([...a.decks[d]].sort()).toEqual([...a.rules.deckCards[d]].sort());
    const named = createGame(board, cards, { players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }], seed: 5 });
    expect(named.players.map((p) => p.name)).toEqual(['A', 'B', 'C', 'D']);
    const shuffled = createGame(board, cards, { players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }], seed: 5, options: { shuffleSeats: true } });
    expect([...shuffled.players.map((p) => p.name)].sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('supports a round override and play-to-the-end (rounds: null)', () => {
    expect(game(4, 1, { rounds: 3 }).options.rounds).toBe(3);
    const r = playGame(game(3, 1, { rounds: 2 }), [0, 1, 2].map((i) => heuristicBot(i)));
    expect(r.state.result).toMatchObject({ reason: 'rounds', round: 2 });
    expect(game(4, 1, { rounds: null }).options.rounds).toBeNull();
  });

  it('emits the opening events', () => {
    const { events } = newGame(board, cards, { players: 2, seed: 1 });
    expect(events.map((e) => e.type)).toEqual(['game_started', 'round_started', 'turn_started', 'manage_opened']);
  });
});

describe('determinism, purity and save/resume', () => {
  function playRecorded(seed: number) {
    const bots = [0, 1, 2, 3].map((i) => randomBot(`d${i}`));
    const actions: Action[] = [];
    const states: string[] = [];
    let s = game(4, seed);
    while (!s.result && actions.length < 400) {
      const seat = s.pending!.seats[0];
      const a = bots[seat].act(s, seat);
      actions.push(a);
      s = reduce(s, a).state;
      states.push(serialize(s));
    }
    return { actions, states };
  }

  it('same seed and same actions give identical states', () => {
    const a = playRecorded(11);
    let s = game(4, 11);
    a.actions.forEach((x, i) => {
      s = reduce(s, x).state;
      expect(serialize(s)).toBe(a.states[i]);
    });
  });

  it('reduce never mutates its input', () => {
    let s = game(4, 2);
    const bot = heuristicBot(1);
    for (let i = 0; i < 300 && !s.result; i++) {
      const before = serialize(s);
      const seat = s.pending!.seats[0];
      const next = reduce(s, bot.act(s, seat)).state;
      expect(serialize(s)).toBe(before);
      s = next;
    }
  });

  it('a game saved mid-way resumes identically after JSON round trip', () => {
    const a = playRecorded(13);
    let s = game(4, 13);
    a.actions.forEach((x, i) => {
      if (i % 25 === 0) s = deserialize(JSON.parse(JSON.stringify(s)));
      if (i % 40 === 0) s = deserialize(serialize(s));
      s = reduce(s, x).state;
      expect(serialize(s)).toBe(a.states[i]);
    });
    expect(Object.isFrozen(deserialize(serialize(s)).rules)).toBe(true);
    expect(() => deserialize('{"schema":2}')).toThrow(/schema/);
  });

  it('never uses Math.random or Date', () => {
    const r = Math.random;
    const n = Date.now;
    Math.random = () => {
      throw new Error('Math.random used');
    };
    Date.now = () => {
      throw new Error('Date.now used');
    };
    try {
      playGame(game(3, 9), [0, 1, 2].map((i) => heuristicBot(i)));
    } finally {
      Math.random = r;
      Date.now = n;
    }
  });
});

describe('actions and prompts', () => {
  it('rejects actions from the wrong seat, of the wrong kind, or after the end', () => {
    const s = game(4, 1);
    expect(() => reduce(s, { type: 'done', seat: 1 })).toThrow(IllegalActionError);
    expect(() => reduce(s, { type: 'buy', seat: 0 })).toThrow(/not valid while waiting for manage/);
    expect(() => reduce(s, { type: 'upgrade', seat: 0, space: 'neapoli' })).toThrow(/cannot upgrade/);
    const over = tweak(s, (c) => (c.result = { reason: 'rounds', round: 1, ranking: [], winners: [] }));
    expect(() => reduce(over, { type: 'done', seat: 0 })).toThrow(/over/);
  });

  it('every enumerated legal action is accepted, across many random states', () => {
    const bots = [0, 1, 2, 3, 4].map((i) => randomBot(`la${i}`));
    let s = game(5, 21);
    for (let i = 0; i < 1500 && !s.result; i++) {
      for (const a of legalActions(s)) expect(() => reduce(s, a)).not.toThrow();
      const seat = s.pending!.seats[0];
      s = reduce(s, bots[seat].act(s, seat)).state;
    }
  });

  it('has a timer default (RULES.md §13) for every prompt, and it is legal', () => {
    const seen = new Set<string>();
    for (let g = 0; g < 40; g++) {
      const n = 2 + (g % 5);
      const bots = Array.from({ length: n }, (_, i) => randomBot(`def${g}-${i}`));
      let s: GameState = game(n, `def${g}`);
      while (!s.result) {
        const seat = s.pending!.seats[0];
        const d = defaultAction(s, seat)!;
        expect(d).toBeTruthy();
        expect(() => reduce(s, d)).not.toThrow();
        seen.add(s.pending!.kind);
        s = reduce(s, bots[seat].act(s, seat)).state;
      }
    }
    expect([...seen].sort()).toEqual(
      ['buy', 'choice', 'decree', 'defendant', 'free_upgrade', 'jury', 'liquidate', 'manage', 'market', 'ostracism', 'ostracism_pick', 'ride', 'trade_response', 'vote'].sort(),
    );
  });

  it('viewFor hides other players’ secret ballots and the deck order', () => {
    let r = fx(game(4, 1), { type: 'vote', decrees: board.spaces[26].effect!.decrees! as never });
    r = act(r, { type: 'decree', seat: 0, decree: 'theorikon' }, { type: 'vote', seat: 0, yes: true }, { type: 'vote', seat: 1, yes: false });
    const v = viewFor(r.state, 1);
    const p = v.pending as { ballots: Record<string, unknown> };
    expect(p.ballots).toEqual({ 0: 'hidden', 1: false });
    expect('rng' in v).toBe(false);
    expect(v.decks.mythos).toBe(16);
    expect(evs(r, 'ballot_cast').map((e) => e.seat)).toEqual([0, 1]);
  });
});
