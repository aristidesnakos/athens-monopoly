/**
 * Game state, actions, prompts and events. Everything here is plain JSON data.
 */
import type { ChoiceOption, Effect, Rules } from './content';
import type { RngState } from './rng';

export type Seat = number;
/** A party to a payment: a seat, or the bank. */
export type Party = Seat | 'bank';

export interface Player {
  seat: Seat;
  name: string;
  cash: number;
  /** Space order. */
  pos: number;
  kleos: number;
  /** Turns still to sit out. */
  hold: number;
  exiled: boolean;
  bankrupt: boolean;
  /** RULES.md §8.5: set when a held turn brings hold to 0, cleared at the end of their next turn. */
  returning: boolean;
  /** 1 for the first player to go bankrupt, 2 for the second, …; null while active. */
  bankruptOrder: number | null;
  /** Net spaces walked since the start (forward minus backward); `steps mod N == pos`. */
  steps: number;
  /** Finishing place (1 = first to reach the finish), or null. */
  finished: number | null;
}

export interface PropState {
  owner: Seat | null;
  level: number;
  pledged: boolean;
}

/** Context of an effect: the acting player ("you"), landing depth, and bound targets. */
export interface EffectCtx {
  actor: Seat;
  /** Landing nesting depth of the landing (or dice move) that caused this effect. 0 = dice. */
  depth: number;
  /** "leader" targets bound at the start of the enclosing seq (see ENGINE_NOTES.md). */
  leaders?: Seat[];
  /** Where the effect came from, for narration. */
  source?: { space?: string; card?: string; deck?: string; arrival?: string };
}

export type ManageStage = 'before_roll' | 'after_land' | 'held';

export type WalkMode = 'all' | 'start_only' | 'none';

/** Internal continuation stack entries (top = last). */
export type Task =
  | { t: 'start_turn' }
  | { t: 'end_turn' }
  | { t: 'manage'; seat: Seat; stage: ManageStage }
  | { t: 'roll'; seat: Seat }
  | { t: 'held_end'; seat: Seat }
  | { t: 'walk'; seat: Seat; remaining: number; mode: WalkMode; arrive: 'land' | 'land_if_start'; depth: number; finish?: boolean }
  | { t: 'land'; seat: Seat; depth: number }
  | { t: 'finish'; seat: Seat }
  | { t: 'effect'; e: Effect; ctx: EffectCtx }
  | { t: 'target'; e: Effect; target: Seat; ctx: EffectCtx }
  | { t: 'seq'; effects: Effect[]; i: number; ctx: EffectCtx }
  | { t: 'pay'; payer: Seat; amount: number; to: Seat[] | 'bank'; reason: MoneyReason; space?: string };

export interface TradeSide {
  cash: number;
  spaces: string[];
}

export interface TradeOffer {
  from: Seat;
  to: Seat;
  /** What the proposer gives. */
  give: TradeSide;
  /** What the proposer receives. */
  get: TradeSide;
}

export interface DebtInfo {
  owed: number;
  to: Seat[] | 'bank';
  reason: MoneyReason;
}

/** A decision the engine is waiting for. `seats` lists who may act now. */
export type Pending =
  | { kind: 'manage'; seats: [Seat]; stage: ManageStage; tradePartners: Seat[] }
  | { kind: 'trade_response'; seats: [Seat]; offer: TradeOffer }
  | { kind: 'buy'; seats: [Seat]; space: string; price: number }
  | { kind: 'choice'; seats: [Seat]; options: ChoiceOption[]; ctx: EffectCtx }
  | { kind: 'ride'; seats: [Seat]; fare: number; destinations: string[]; ctx: EffectCtx }
  | { kind: 'decree'; seats: [Seat]; decrees: ChoiceOption[]; ctx: EffectCtx }
  | { kind: 'vote'; seats: Seat[]; decree: ChoiceOption; voters: Seat[]; ballots: Record<string, boolean>; ctx: EffectCtx }
  | { kind: 'defendant'; seats: [Seat]; candidates: Seat[]; fine: number; penalty: number; ctx: EffectCtx }
  | {
      kind: 'jury';
      seats: Seat[];
      prosecutor: Seat;
      defendant: Seat;
      jurors: Seat[];
      ballots: Record<string, boolean>;
      fine: number;
      penalty: number;
      ctx: EffectCtx;
    }
  | {
      kind: 'ostracism';
      seats: Seat[];
      voters: Seat[];
      candidates: Seat[];
      ballots: Record<string, Seat | null>;
      turns: number;
      kleos: number;
      ctx: EffectCtx;
    }
  | { kind: 'ostracism_pick'; seats: [Seat]; candidates: Seat[]; turns: number; kleos: number; ctx: EffectCtx }
  | { kind: 'market'; seats: [Seat]; premium: number; buy: string[]; compel: { space: string; price: number }[]; ctx: EffectCtx }
  | { kind: 'free_upgrade'; seats: [Seat]; spaces: string[]; ctx: EffectCtx }
  | { kind: 'liquidate'; seats: [Seat]; debt: DebtInfo };

export type PendingKind = Pending['kind'];

/** Every action names the seat taking it. */
export type Action =
  | { type: 'done'; seat: Seat }
  | { type: 'upgrade'; seat: Seat; space: string }
  | { type: 'sell_upgrade'; seat: Seat; space: string }
  | { type: 'pledge'; seat: Seat; space: string }
  | { type: 'unpledge'; seat: Seat; space: string }
  | { type: 'propose_trade'; seat: Seat; to: Seat; give: TradeSide; get: TradeSide }
  | { type: 'accept_trade'; seat: Seat }
  | { type: 'reject_trade'; seat: Seat }
  | { type: 'buy'; seat: Seat }
  | { type: 'decline'; seat: Seat }
  | { type: 'choose'; seat: Seat; option: string }
  | { type: 'ride'; seat: Seat; to: string | null }
  | { type: 'decree'; seat: Seat; decree: string }
  | { type: 'vote'; seat: Seat; yes: boolean }
  | { type: 'accuse'; seat: Seat; defendant: Seat | null }
  | { type: 'verdict'; seat: Seat; guilty: boolean }
  | { type: 'ostracize'; seat: Seat; name: Seat | null }
  | { type: 'market_buy'; seat: Seat; space: string }
  | { type: 'market_compel'; seat: Seat; space: string }
  | { type: 'market_pass'; seat: Seat }
  | { type: 'free_upgrade'; seat: Seat; space: string | null }
  | { type: 'auto_liquidate'; seat: Seat };

export type ActionType = Action['type'];

export type MoneyReason =
  | 'effect'
  | 'rent'
  | 'toll'
  | 'buy'
  | 'market'
  | 'compulsory_purchase'
  | 'upgrade'
  | 'upgrade_sale'
  | 'pledge'
  | 'unpledge'
  | 'trade'
  | 'fare'
  | 'fine'
  | 'penalty'
  | 'race'
  | 'liquidation'
  | 'bankruptcy';

export interface RankEntry {
  seat: Seat;
  name: string;
  rank: number;
  score: number;
  kleos: number;
  cash: number;
  bankrupt: boolean;
}

export interface GameResult {
  reason: 'finish' | 'rounds' | 'last_player';
  round: number;
  /** Best first. Equal `rank` = shared place. */
  ranking: RankEntry[];
  winners: Seat[];
}

export type GameEvent =
  | { type: 'game_started'; players: number; rounds: number | null; circuits: number | null; seed: number | string }
  | { type: 'round_started'; round: number }
  | { type: 'turn_started'; seat: Seat; round: number; held: boolean; exiled: boolean }
  | { type: 'turn_ended'; seat: Seat }
  | { type: 'manage_opened'; seat: Seat; stage: ManageStage }
  | { type: 'rolled'; seat: Seat; dice: number[]; total: number }
  | { type: 'moved'; seat: Seat; from: number; to: number; path: number[]; via: 'dice' | 'move' | 'move_to' | 'ride'; backward: boolean; finish?: boolean }
  | { type: 'passed'; seat: Seat; space: string }
  | { type: 'landed'; seat: Seat; space: string; depth: number; ignored: boolean }
  | { type: 'arrived'; seat: Seat; space: string }
  | { type: 'arrival'; seat: Seat; space: string; card: string; owner: Seat | null }
  | { type: 'circuit_completed'; seat: Seat; circuits: number; required: number | null; finalApproach: boolean }
  | { type: 'finished'; seat: Seat; place: number; space: string; kleos: number }
  | { type: 'finale_started'; by: Seat; lastTurns: Seat[] }
  | { type: 'money'; from: Party; to: Party; amount: number; reason: MoneyReason; space?: string }
  | { type: 'bought'; seat: Seat; space: string; price: number; via: 'landing' | 'market' | 'compulsory'; from?: Seat }
  | { type: 'declined'; seat: Seat; space: string }
  | { type: 'skipped'; seat: Seat; what: string; reason: string; space?: string }
  | { type: 'kleos'; seat: Seat; delta: number; total: number }
  | { type: 'held'; seat: Seat; turns: number; total: number }
  | { type: 'hold_served'; seat: Seat; remaining: number }
  | { type: 'exile_ended'; seat: Seat }
  | { type: 'card_drawn'; seat: Seat; deck: string; card: string }
  | { type: 'choice_made'; seat: Seat; option: string }
  | { type: 'upgraded'; seat: Seat; space: string; level: number; free: boolean }
  | { type: 'upgrade_sold'; seat: Seat; space: string; level: number }
  | { type: 'pledged'; seat: Seat; space: string }
  | { type: 'unpledged'; seat: Seat; space: string; free: boolean }
  | { type: 'trade_proposed'; offer: TradeOffer }
  | { type: 'trade_accepted'; offer: TradeOffer }
  | { type: 'trade_rejected'; offer: TradeOffer }
  | { type: 'rode'; seat: Seat; from: string; to: string; fare: number }
  | { type: 'ride_declined'; seat: Seat }
  | { type: 'decree_proposed'; seat: Seat; decree: string; voters: Seat[] }
  | { type: 'ballot_cast'; seat: Seat; ballot: 'vote' | 'jury' | 'ostracism' }
  | { type: 'vote_result'; seat: Seat; decree: string; yes: number; no: number; passed: boolean; ballots: Record<string, boolean> }
  | { type: 'trial_declined'; seat: Seat }
  | { type: 'trial_opened'; prosecutor: Seat; defendant: Seat; jurors: Seat[] }
  | { type: 'trial_dice'; prosecutor: Seat; defendant: Seat; prosecutorRoll: number; defendantRoll: number }
  | { type: 'verdict'; prosecutor: Seat; defendant: Seat; guilty: boolean; guiltyVotes: number; innocentVotes: number; ballots: Record<string, boolean> }
  | { type: 'ostracism_opened'; seat: Seat; voters: Seat[]; candidates: Seat[]; mode: 'ballot' | 'trailing' }
  | { type: 'ostracism_result'; seat: Seat; tally: Record<string, number>; exiled: Seat | null; ballots: Record<string, Seat | null> }
  | { type: 'ostracised'; seat: Seat; turns: number }
  | { type: 'race_rolls'; heat: number; rolls: { seat: Seat; roll: number; bonus: number; total: number }[] }
  | { type: 'race_result'; winners: Seat[]; prize: number; kleos: number }
  | { type: 'market_passed'; seat: Seat }
  | { type: 'pledges_released'; seat: Seat; spaces: string[] }
  | { type: 'debt'; seat: Seat; owed: number; to: Seat[] | 'bank'; cash: number }
  | { type: 'bankrupt'; seat: Seat; creditors: Seat[] | 'bank' }
  | { type: 'property_transferred'; space: string; from: Seat | null; to: Seat | null; reason: 'trade' | 'bankruptcy' | 'compulsory' }
  | { type: 'game_over'; result: GameResult };

export interface GameOptions {
  /**
   * Override the round limit: with a finish it is only a safety cap (default
   * `finish.max_rounds`); without one it is the game length. `null` removes it.
   */
  rounds?: number | null;
  /** Override the circuits required before the final approach; `null` disables the finish. */
  circuits?: number | null;
  /** Shuffle seat order with the PRNG before the decks are shuffled (RULES.md §2.1). */
  shuffleSeats?: boolean;
  /** Maximum nesting of effect-caused landings (RULES.md §4: 3). */
  maxNesting?: number;
}

export interface GameState {
  /** Save format version (`SAVE_SCHEMA`). 2 = finish and arrival events. */
  schema: 2;
  rules: Rules;
  seed: number | string;
  rng: RngState;
  options: { rounds: number | null; circuits: number | null; maxNesting: number };
  round: number;
  /** Number of turns started so far. */
  turn: number;
  current: Seat;
  turnKind: 'normal' | 'held';
  players: Player[];
  props: Record<string, PropState>;
  /** Deck id → card ids, top first. */
  decks: Record<string, string[]>;
  stack: Task[];
  pending: Pending | null;
  bankruptcies: number;
  /** Set when the first player finishes: who still gets their one last turn, in order. */
  finale: { by: Seat; round: number; toPlay: Seat[] } | null;
  result: GameResult | null;
}

/** A player's walk, for display (see `progressOf`). */
export interface Progress {
  seat: Seat;
  circuits: number;
  circuitsRequired: number | null;
  finalApproach: boolean;
  stepsToFinish: number | null;
  finished: number | null;
  lastTurn: boolean;
}

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}
