// One hot-seat game: the engine state plus what the engine does not hold (tokens, colours,
// which seats are bots, the event log). Every change goes through reduce(); the session saves
// itself to localStorage after each action.
import { createGame, deserialize, heuristicBot, reduce, serialize, type Action, type Bot, type GameEvent, type GameState, type StepResult } from '../game';
import { BOARD, CARDS } from './content';

export interface SeatMeta { token: string; color: string; bot: boolean }
export interface LogEntry { ev: GameEvent; turn: number }
interface SaveFile { v: 1; engine: string; seats: SeatMeta[]; log: LogEntry[]; seed: number | string }

const KEY = 'peripatos.save.v1';
const LOG_MAX = 240;

export interface SetupConfig { players: { name: string; token: string; color: string; bot: boolean }[]; seed: number | string; rounds?: number | null; /** Laps before the final approach (engines with a finish); default from the board. */ circuits?: number }

export class Session {
  state: GameState;
  seats: SeatMeta[];
  log: LogEntry[];
  seed: number | string;
  private bots: (Bot | null)[];

  private constructor(state: GameState, seats: SeatMeta[], log: LogEntry[], seed: number | string) {
    this.state = state; this.seats = seats; this.log = log; this.seed = seed;
    this.bots = seats.map((s, i) => (s.bot ? heuristicBot(`${seed}:bot${i}`) : null));
  }

  static start(cfg: SetupConfig): Session {
    const state = createGame(BOARD, CARDS, { players: cfg.players.map(p => ({ name: p.name })), seed: cfg.seed, options: { ...(cfg.rounds !== undefined ? { rounds: cfg.rounds } : {}), ...(cfg.circuits ? { circuits: cfg.circuits } : {}) } as never });
    const s = new Session(state, cfg.players.map(p => ({ token: p.token, color: p.color, bot: p.bot })), [], cfg.seed);
    s.save();
    return s;
  }

  static peek(): { round: number; rounds: number | null; laps: boolean; names: string[]; over: boolean } | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const f = JSON.parse(raw) as SaveFile;
      if (f.v !== 1) return null;
      // the engine validates the save (and rejects older save formats cleanly); a save it will
      // not load is dropped here, so "Resume" is only offered for a game that can resume
      const st = deserialize(f.engine);
      return { round: st.round, rounds: st.options.rounds, laps: !!(st.options as { circuits?: number | null }).circuits, names: st.players.map(p => p.name), over: !!st.result };
    } catch { Session.clear(); return null; }
  }

  static load(): Session | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const f = JSON.parse(raw) as SaveFile;
      if (f.v !== 1) return null;
      return new Session(deserialize(f.engine), f.seats, f.log ?? [], f.seed);
    } catch { return null; }
  }

  static clear(): void { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } }

  save(): void {
    try {
      const f: SaveFile = { v: 1, engine: serialize(this.state), seats: this.seats, log: this.log.slice(-LOG_MAX), seed: this.seed };
      localStorage.setItem(KEY, JSON.stringify(f));
    } catch { /* storage full or unavailable: the game goes on unsaved */ }
  }

  isBot(seat: number): boolean { return !!this.seats[seat]?.bot; }
  humans(): number[] { return this.seats.map((s, i) => (s.bot || this.state.players[i].bankrupt ? -1 : i)).filter(i => i >= 0); }
  botAction(seat: number): Action { return this.bots[seat]!.act(this.state, seat); }

  /** Apply an action (throws IllegalActionError if the engine refuses it) and save. */
  apply(action: Action): GameEvent[] { return this.commit(reduce(this.state, action)); }

  /** Adopt a step computed elsewhere (the sandbox hook used by tests) and save. */
  commit(res: StepResult): GameEvent[] {
    this.state = res.state;
    for (const ev of res.events) this.log.push({ ev, turn: res.state.turn });
    if (this.log.length > LOG_MAX * 2) this.log = this.log.slice(-LOG_MAX);
    this.save();
    return res.events;
  }
}
