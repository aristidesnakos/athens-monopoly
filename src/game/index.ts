/**
 * Public API of the Peripatos rules engine. Pure TypeScript: no DOM, no canvas.
 */
export * from './content';
export * from './types';
export {
  createGame,
  newGame,
  reduce,
  legalActions,
  isLegal,
  defaultAction,
  waitingFor,
  tradeProblem,
  debugApplyEffect,
  IllegalActionError,
  type CreateGameConfig,
  type PlayerSetup,
} from './engine';
export * from './queries';
export { serialize, deserialize, viewFor, SAVE_SCHEMA, SaveFormatError } from './serialize';
export { Random, seedRng, type RngState } from './rng';
export { randomBot, heuristicBot, playGame, type Bot } from './bots';
