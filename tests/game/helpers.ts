import board from '../../content/board.json';
import cards from '../../content/cards.json';
import { createGame, type GameOptions, type GameState } from '../../src/game';

export { board, cards };

export function game(players = 4, seed: number | string = 1, options: GameOptions = {}): GameState {
  return createGame(board, cards, { players, seed, options });
}
