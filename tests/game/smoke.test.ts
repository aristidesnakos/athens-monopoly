import { describe, expect, it } from 'vitest';
import { heuristicBot, playGame, randomBot } from '../../src/game';
import { game } from './helpers';

describe('smoke', () => {
  it('plays a heuristic game', () => {
    const s = game(4, 1);
    const bots = [0, 1, 2, 3].map((i) => heuristicBot(i));
    const r = playGame(s, bots);
    expect(r.state.result).toBeTruthy();
    console.log(r.steps, JSON.stringify(r.state.result));
  });
  it('plays a random game', () => {
    const s = game(3, 2);
    const r = playGame(s, [0, 1, 2].map((i) => randomBot(i)));
    expect(r.state.result).toBeTruthy();
    console.log(r.steps, JSON.stringify(r.state.result?.winners));
  });
});
