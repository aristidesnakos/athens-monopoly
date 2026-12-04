/**
 * Save/resume and per-seat views. A GameState is plain JSON (the compiled rules travel
 * with it), so serialising is JSON.stringify; restoring re-checks the shape and freezes
 * the rules again.
 */
import { freezeRules } from './content';
import { progress } from './queries';
import type { GameState, Pending, Progress, Seat } from './types';

/** Current save format. Bumped to 2 with the finish (players' `steps`/`finished`, `finale`). */
export const SAVE_SCHEMA = 2;

/** Thrown by `deserialize` for anything that is not a save of the current format. */
export class SaveFormatError extends Error {
  readonly found: unknown;
  constructor(msg: string, found: unknown = undefined) {
    super(msg);
    this.name = 'SaveFormatError';
    this.found = found;
  }
}

export function serialize(s: GameState): string {
  return JSON.stringify(s);
}

export function deserialize(input: string | object): GameState {
  let s: GameState;
  try {
    s = (typeof input === 'string' ? JSON.parse(input) : structuredClone(input)) as GameState;
  } catch {
    throw new SaveFormatError('not a saved game (unreadable JSON)');
  }
  if (!s || typeof s !== 'object') throw new SaveFormatError('not a saved game');
  if (s.schema !== SAVE_SCHEMA)
    throw new SaveFormatError(`saved game has schema ${JSON.stringify(s.schema)}, this version reads schema ${SAVE_SCHEMA}`, s.schema);
  for (const k of ['rules', 'rng', 'players', 'props', 'decks', 'stack', 'options'] as const) {
    if (!(k in s)) throw new SaveFormatError(`saved game is missing ${k}`);
  }
  if (!Array.isArray(s.rng) || s.rng.length !== 4) throw new SaveFormatError('saved game has a bad rng state');
  if (!Array.isArray(s.players) || s.players.some((p) => typeof p?.steps !== 'number' || !('finished' in p)) || !('finale' in s))
    throw new SaveFormatError('saved game is missing the finish fields');
  freezeRules(s.rules);
  return s;
}

/**
 * A copy of the state safe to show to `seat` (or to spectators with `seat = null`):
 * other players' secret ballots are hidden until revealed in the result event, and the
 * deck order and PRNG state are removed. Not for feeding back into `reduce`.
 */
export function viewFor(
  s: GameState,
  seat: Seat | null,
): Omit<GameState, 'rng' | 'decks'> & { decks: Record<string, number>; progress: Progress[] } {
  const { rules, ...rest } = s;
  const c = structuredClone(rest) as GameState;
  const pending = c.pending as Pending | null;
  if (pending && (pending.kind === 'vote' || pending.kind === 'jury' || pending.kind === 'ostracism')) {
    const b = pending.ballots as Record<string, unknown>;
    for (const k of Object.keys(b)) if (Number(k) !== seat) b[k] = 'hidden';
  }
  const decks: Record<string, number> = {};
  for (const [id, cards] of Object.entries(c.decks)) decks[id] = cards.length;
  const { rng: _rng, decks: _d, ...view } = c;
  return { ...view, rules, decks, progress: progress(s) };
}
