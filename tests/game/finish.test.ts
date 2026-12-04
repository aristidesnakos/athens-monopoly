/** The designated finish (Acropolis at sunset), circuits, the finale and arrival events (ENGINE_NOTES.md §4). */
import { describe, expect, it } from 'vitest';
import {
  createGame,
  defaultAction,
  deserialize,
  finishOrder,
  loadContent,
  ostracismCandidates,
  progressOf,
  SAVE_SCHEMA,
  SaveFormatError,
  serialize,
  viewFor,
  type GameState,
} from '../../src/game';
import { act, board, cards, evs, fixtureGame, fx, game, order, own, tweak, type Run } from './helpers';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const clone = (x: unknown): any => JSON.parse(JSON.stringify(x));
const N = 44;
const ACRO = order('acropolis');
const C4 = board.finish.circuits_by_players['4'];
const TARGET = C4 * N + ACRO;

/** Put `seat` on the final approach at space `id` (after all circuits). */
function onApproach(s: GameState, seat: number, id: string): GameState {
  return tweak(s, (c) => {
    c.players[seat].pos = order(id);
    c.players[seat].steps = C4 * N + order(id);
  });
}

function playOut(r: Run, max = 5000): Run {
  let guard = 0;
  while (!r.state.result) {
    r = act(r, defaultAction(r.state, r.state.pending!.seats[0])!);
    if (++guard > max) throw new Error('did not finish');
  }
  return r;
}

describe('content: finish and arrival cards', () => {
  it('compiles the finish and an arrival card for each of the 44 spaces', () => {
    const r = loadContent(board, cards);
    expect(r.finish).toMatchObject({ space: 'acropolis', order: ACRO, kleos: [4, 3, 2] });
    expect(r.spaces).toHaveLength(N);
    const ids = new Set<string>();
    for (const sp of r.spaces) {
      const a = sp.arrival;
      expect(a.title.en && a.title.el && a.text.en && a.text.el, sp.id).toBeTruthy();
      expect(a.effect, sp.id).not.toBeNull();
      if (sp.kind !== 'property') expect(a.effect).toEqual(sp.effect);
      ids.add(a.id);
    }
    expect(ids.size).toBe(N);
  });

  it('passes an optional one-line outcome through to rules.spaces[i].arrival', () => {
    expect(loadContent(board, cards).spaces[1].arrival.outcome ?? null).toEqual(
      (board.spaces[1].arrival as { outcome?: unknown }).outcome ?? null,
    );
    const b = clone(board);
    b.spaces[ACRO].arrival.outcome = { en: 'Skip a turn, +2 Kleos', el: 'Χάνεις μια σειρά, +2 Κλέος' };
    b.spaces[1].arrival.outcome = { en: 'Pay ₯30' };
    expect(() => loadContent(b, cards)).toThrow(/voukourestiou\)\.arrival\.outcome: needs non-empty en and el/);
    delete b.spaces[1].arrival.outcome;
    const r = loadContent(b, cards);
    expect(r.spaces[ACRO].arrival.outcome).toEqual({ en: 'Skip a turn, +2 Kleos', el: 'Χάνεις μια σειρά, +2 Κλέος' });
    expect(r.spaces[1].arrival.outcome).toBeNull();
  });

  it('rejects a bad finish, an arrival effect on a non-property and duplicate arrival ids', () => {
    const b = clone(board);
    b.finish.space = 'atlantis';
    b.spaces[4].arrival.effect = { type: 'none' };
    b.spaces[2].arrival.id = b.spaces[1].arrival.id;
    b.spaces[1].arrival.effect = { type: 'if_owner', then: { type: 'bogus' } };
    expect(() => loadContent(b, cards)).toThrow(
      /voukourestiou\)\.arrival\.effect\.then\.type[\s\S]*duplicate arrival id[\s\S]*only properties carry an arrival effect[\s\S]*finish\.space/,
    );
  });

  it('without a finish the old fixed-round game still works', () => {
    const b = clone(board);
    delete b.finish;
    expect(() => loadContent(b, cards)).toThrow(/rounds_by_players: required/);
    b.settings.rounds_by_players = { 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 };
    const s = createGame(b, cards, { players: 3, seed: 1 });
    expect(s.options).toMatchObject({ rounds: 3, circuits: null });
    expect(progressOf(s, 0)).toMatchObject({ circuitsRequired: null, stepsToFinish: null, finalApproach: false });
    const end = playOut({ state: s, events: [] });
    expect(end.state.result).toMatchObject({ reason: 'rounds', round: 3 });
  });
});

describe('arrival events', () => {
  it('property: buy prompt first, then the arrival effect; the arrival event names the card', () => {
    const r = fx(fixtureGame(4, 1), { type: 'move_to', target: 'neapoli', pass: false });
    expect(evs(r, 'arrival')).toEqual([{ type: 'arrival', seat: 0, space: 'neapoli', card: 'fixture_gift', owner: null }]);
    expect(r.state.pending).toMatchObject({ kind: 'buy', space: 'neapoli' });
    expect(r.state.players[0].cash).toBe(1300);
    const b = act(r, { type: 'buy', seat: 0 });
    const types = b.events.map((e) => e.type);
    expect(types.indexOf('bought')).toBeLessThan(types.lastIndexOf('money'));
    expect(b.state.players[0].cash).toBe(1300 - 100 + 20);
  });

  it('fires for the owner too; if_owner gives the owner the other side', () => {
    const s = tweak(fixtureGame(4, 1), (c) => own(c, 1, 'voukourestiou'));
    const visitor = fx(s, { type: 'move_to', target: 'voukourestiou', pass: false }, 0);
    const money = evs(visitor, 'money');
    expect(money.map((m) => [m.from, m.to, m.amount, m.reason])).toEqual([
      [0, 1, 44, 'rent'],
      [0, 'bank', 30, 'effect'],
    ]);
    const ownerRun = fx(s, { type: 'move_to', target: 'voukourestiou', pass: false }, 1);
    expect(evs(ownerRun, 'money').map((m) => [m.from, m.to, m.amount])).toEqual([['bank', 1, 30]]);
  });

  it('if_owner on a card (no space) applies else', () => {
    const r = fx(game(4, 1), { type: 'if_owner', then: { type: 'collect', amount: 10 }, else: { type: 'pay', amount: 10 } });
    expect(r.state.players[0].cash).toBe(1290);
  });

  it('Acropolis mid-game: stays for the sunset, skips a turn, +2 Kleos; passing still gives 1', () => {
    const r = fx(game(4, 1), { type: 'move_to', target: 'acropolis', pass: false });
    expect(evs(r, 'arrival')[0]).toMatchObject({ space: 'acropolis', card: 'sunset_from_the_rock' });
    expect(r.state.players[0]).toMatchObject({ hold: 1, kleos: 2, finished: null });
    const pass = fx(game(4, 1), { type: 'move_to', target: 'areopagus', pass: true });
    expect(pass.state.players[0].kleos).toBe(1);
  });

  it('a property arrival choice uses the choice prompt with the arrival in ctx.source', () => {
    const r = act(fx(fixtureGame(4, 1), { type: 'move_to', target: 'dexameni', pass: false }), { type: 'decline', seat: 0 });
    expect(r.state.pending).toMatchObject({ kind: 'choice', ctx: { source: { space: 'dexameni', arrival: 'fixture_choice' } } });
    const stay = act(r, { type: 'choose', seat: 0, option: 'stay' });
    expect(stay.state.players[0]).toMatchObject({ hold: 1, kleos: 1 });
  });

  it('passing a space never fires its arrival', () => {
    const r = fx(game(4, 1), { type: 'move', steps: 3 });
    expect(evs(r, 'arrival').map((a) => a.space)).toEqual(['dexameni']);
  });
});

describe('circuits and the finish', () => {
  it('counts circuits from net steps, forward and backward', () => {
    let s = tweak(game(4, 1), (c) => {
      c.players[0].pos = 40;
      c.players[0].steps = 40;
    });
    const r = fx(s, { type: 'move', steps: 6 });
    expect(evs(r, 'circuit_completed')).toEqual([{ type: 'circuit_completed', seat: 0, circuits: 1, required: C4, finalApproach: false }]);
    expect(r.state.players[0]).toMatchObject({ pos: 2, steps: 46 });
    expect(progressOf(r.state, 0)).toMatchObject({ circuits: 1, circuitsRequired: C4, finalApproach: false, stepsToFinish: TARGET - 46 });
    s = r.state;
    s = tweak(s, (c) => (c.pending = { kind: 'manage', seats: [0], stage: 'after_land', tradePartners: [] }));
    const back = fx(s, { type: 'move', steps: -3 });
    expect(back.state.players[0]).toMatchObject({ pos: 43, steps: 43 });
    expect(progressOf(back.state, 0).circuits).toBe(0);
  });

  it('on the final approach the token stops at the Acropolis, finishes first (+4 Kleos) and starts the finale', () => {
    const s = onApproach(game(4, 1), 0, 'adrianou');
    expect(progressOf(s, 0)).toMatchObject({ finalApproach: true, stepsToFinish: 3 });
    const r = fx(s, { type: 'move', steps: 9 });
    const mv = evs(r, 'moved')[0];
    expect(mv).toMatchObject({ path: [22, 23, 24], finish: true });
    expect(evs(r, 'finished')).toEqual([{ type: 'finished', seat: 0, place: 1, space: 'acropolis', kleos: 4 }]);
    expect(evs(r, 'finale_started')).toEqual([{ type: 'finale_started', by: 0, lastTurns: [1, 2, 3] }]);
    expect(evs(r, 'arrival')).toEqual([]); // the finish replaces the sunset hold
    expect(r.state.players[0]).toMatchObject({ pos: ACRO, finished: 1, kleos: 4, hold: 0, steps: TARGET });
    expect(viewFor(r.state, 1).progress[1]).toMatchObject({ lastTurn: true, finished: null });
    expect(progressOf(r.state, 0)).toMatchObject({ finished: 1, stepsToFinish: null, finalApproach: false });
  });

  it('everyone else gets exactly one last turn, then the game ends by finish', () => {
    const s = onApproach(game(4, 1), 0, 'adrianou');
    let r = act(s, { type: 'done', seat: 0 }); // roll from Adrianou: any roll ≥ 3 reaches the finish
    // force the dice outcome: replay with seeds until seat 0 finishes on its roll
    let seed = 1;
    while (!evs(r, 'finished').length) {
      r = act(onApproach(game(4, ++seed), 0, 'adrianou'), { type: 'done', seat: 0 });
    }
    const end = playOut(r);
    expect(end.state.result!.reason).toBe('finish');
    const turns = evs(end, 'turn_started').map((t) => t.seat);
    expect(turns).toEqual([1, 2, 3]);
    expect(finishOrder(end.state)[0]).toBe(0);
    expect(end.state.result!.ranking).toHaveLength(4);
  });

  it('a player who reaches the finish on their last turn finishes second (+3 Kleos)', () => {
    let s = onApproach(game(4, 1), 0, 'adrianou');
    s = onApproach(s, 1, 'anafiotika');
    const r = fx(s, { type: 'move', steps: 5 });
    expect(r.state.finale!.toPlay).toEqual([1, 2, 3]);
    const end = playOut(act(r, { type: 'done', seat: 0 }));
    expect(end.state.players[1]).toMatchObject({ finished: 2 });
    expect(evs(end, 'finished').filter((f) => f.seat === 1)).toEqual([{ type: 'finished', seat: 1, place: 2, space: 'acropolis', kleos: 3 }]);
    expect(end.state.result!.reason).toBe('finish');
  });

  it('the metro cannot carry you past the finish', () => {
    let s = onApproach(game(4, 1), 0, 'monastiraki');
    s = tweak(s, (c) => (c.pending = { kind: 'manage', seats: [0], stage: 'after_land', tradePartners: [] }));
    const r = act(fx(s, { type: 'ride', fare: 20 }), { type: 'ride', seat: 0, to: 'akropoli' });
    expect(r.state.players[0]).toMatchObject({ pos: ACRO, finished: 1 });
  });

  it('finished players are not ostracism candidates and take no more turns', () => {
    const s = tweak(game(4, 1), (c) => (c.players[2].finished = 1));
    expect(ostracismCandidates(s, 0)).not.toContain(2);
  });

  it('rejects saves from before the finish (schema 1) with SaveFormatError, never a crash', () => {
    const old = JSON.parse(serialize(game(4, 1)));
    old.schema = 1;
    for (const p of old.players) {
      delete p.steps;
      delete p.finished;
    }
    delete old.finale;
    expect(() => deserialize(JSON.stringify(old))).toThrow(SaveFormatError);
    expect(() => deserialize(JSON.stringify(old))).toThrow(/schema 1, this version reads schema 2/);
    expect(() => deserialize('not json')).toThrow(SaveFormatError);
    const tampered = JSON.parse(serialize(game(4, 1)));
    delete tampered.players[0].steps;
    expect(() => deserialize(tampered)).toThrow(/finish fields/);
    expect(SAVE_SCHEMA).toBe(2);
  });

  it('serialises the finale and the new player fields', () => {
    const r = fx(onApproach(game(4, 1), 0, 'adrianou'), { type: 'move', steps: 4 });
    const t = serialize(r.state);
    expect(serialize(deserialize(t))).toBe(t);
    expect(deserialize(t).finale).toEqual({ by: 0, round: 1, toPlay: [1, 2, 3] });
  });
});
