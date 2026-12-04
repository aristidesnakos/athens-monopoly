import board from '../../content/board.json';
import cards from '../../content/cards.json';
import {
  createGame,
  debugApplyEffect,
  reduce,
  type Action,
  type Effect,
  type GameEvent,
  type GameOptions,
  type GameState,
  type Seat,
} from '../../src/game';

export { board, cards };

export function game(players = 4, seed: number | string = 1, options: GameOptions = {}): GameState {
  return createGame(board, cards, { players, seed, options });
}

/** Clone a state and edit it (tests only: builds scenarios). */
export function tweak(s: GameState, fn: (c: GameState) => void): GameState {
  const { rules, ...rest } = s;
  const c = structuredClone(rest) as GameState;
  c.rules = rules;
  fn(c);
  return c;
}

export interface Run {
  state: GameState;
  events: GameEvent[];
}

/** Apply an effect as `seat` (default: the player in MANAGE). */
export function fx(s: GameState, e: Effect, seat?: Seat): Run {
  return debugApplyEffect(s, e, seat);
}

/** Apply actions in order, accumulating events. */
export function act(s: GameState | Run, ...actions: Action[]): Run {
  let state = 'state' in s ? s.state : s;
  const events: GameEvent[] = 'state' in s ? [...s.events] : [];
  for (const a of actions) {
    const r = reduce(state, a);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

export function evs<T extends GameEvent['type']>(r: Run | GameEvent[], type: T): Extract<GameEvent, { type: T }>[] {
  const list = Array.isArray(r) ? r : r.events;
  return list.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
}

export function own(c: GameState, seat: Seat, ...spaces: string[]): void {
  for (const id of spaces) c.props[id].owner = seat;
}

export const order = (id: string) => board.spaces.find((s) => s.id === id)!.order;

/**
 * A copy of the shipped board whose arrival effects on three streets are pinned, so engine
 * tests of arrival semantics do not break when the street events are rewritten (the content
 * belongs to the tile-events session). Everything else is the shipped content.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const fixtureBoard: any = (() => {
  const b = JSON.parse(JSON.stringify(board));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sp = (id: string) => b.spaces.find((s: any) => s.id === id);
  sp('neapoli').arrival = { ...sp('neapoli').arrival, id: 'fixture_gift', effect: { type: 'collect', amount: 20 } };
  sp('voukourestiou').arrival = {
    ...sp('voukourestiou').arrival,
    id: 'fixture_owner',
    effect: { type: 'if_owner', then: { type: 'collect', amount: 30 }, else: { type: 'pay', amount: 30 } },
  };
  sp('dexameni').arrival = {
    ...sp('dexameni').arrival,
    id: 'fixture_choice',
    effect: {
      type: 'choice',
      options: [
        { id: 'stay', en: 'Stay', el: 'Μείνε', effect: { type: 'seq', effects: [{ type: 'hold', turns: 1 }, { type: 'kleos', amount: 1 }] } },
        { id: 'walk_on', en: 'Walk on', el: 'Συνέχισε', effect: { type: 'none' } },
      ],
    },
  };
  return b;
})();

/** A game on `fixtureBoard`. */
export function fixtureGame(players = 4, seed: number | string = 1, options: GameOptions = {}): GameState {
  return createGame(fixtureBoard, cards, { players, seed, options });
}
