/**
 * Content types for content/board.json and content/cards.json, and the loader that
 * validates them and compiles the rule-relevant parts into a compact, frozen `Rules`
 * object the engine carries in its state (so a saved game is self-contained).
 *
 * docs/game/RULES.md is normative: §8.1–8.2 define the closed effect set checked here.
 */

export interface Lang {
  en: string;
  el: string;
}

export type Who = 'self' | 'all' | 'others' | 'leader';

export interface ChoiceOption {
  id: string;
  en: string;
  el: string;
  effect: Effect;
}

export type Effect =
  | { type: 'collect'; amount?: number; per_property?: number; who?: Who; from?: 'bank' | 'each_other' | 'leader_ahead' }
  | { type: 'pay'; amount?: number; per_property?: number; per_level?: number; who?: Who; to?: 'bank' | 'each_other' }
  | { type: 'hold'; turns: number }
  | { type: 'move_to'; target: string; pass?: boolean }
  | { type: 'draw'; deck: string }
  | { type: 'toll'; space: string; multiplier?: number }
  | { type: 'choice'; options: ChoiceOption[] }
  | { type: 'kleos'; amount: number; who?: Who }
  | { type: 'move'; steps: number }
  | { type: 'seq'; effects: Effect[] }
  | { type: 'none' }
  | { type: 'release_pledges'; who?: Who }
  | { type: 'free_upgrade'; fallback?: Effect }
  | { type: 'ride'; fare: number }
  | { type: 'vote'; decrees: ChoiceOption[] }
  | { type: 'trial'; fine: number; penalty: number }
  | { type: 'ostracism'; turns: number; kleos: number }
  | { type: 'race'; prize: number; kleos: number }
  | { type: 'market'; premium: number }
  | { type: 'if_owner'; then?: Effect; else?: Effect };

export type EffectType = Effect['type'];

export const EFFECT_TYPES: readonly EffectType[] = [
  'collect', 'pay', 'hold', 'move_to', 'draw', 'toll', 'choice',
  'kleos', 'move', 'seq', 'none', 'release_pledges', 'free_upgrade',
  'ride', 'vote', 'trial', 'ostracism', 'race', 'market', 'if_owner',
];

export type SpaceKind = 'start' | 'property' | 'transit' | 'event' | 'card' | 'tax' | 'rest';
export const SPACE_KINDS: readonly SpaceKind[] = ['start', 'property', 'transit', 'event', 'card', 'tax', 'rest'];

export interface BoardSettings {
  starting_cash: number;
  salary: number;
  kleos_value: number;
  dice: number;
  seat_bonus: number;
  /** Only used when the board has no `finish` (fixed-round game). */
  rounds_by_players?: Record<string, number>;
  pledge_rate: number;
  unpledge_rate: number;
  upgrade_refund_rate: number;
  max_level: number;
}

export interface BoardGroup {
  id: string;
  en: string;
  el: string;
  color: string;
  upgrade_cost: number;
}

export interface BoardSpace {
  id: string;
  order: number;
  kind: SpaceKind;
  en: string;
  el: string;
  lat: number;
  lon: number;
  landmark?: string | null;
  group: string | null;
  price: number | null;
  rent: number[] | null;
  effect: Effect | null;
  pass_effect?: Effect | null;
  arrival?: BoardArrival;
  lore?: Lang;
  sources?: string[];
}

/** The card shown when a token stops on a space (`effect` only on properties). */
export interface BoardArrival {
  id: string;
  title: Lang;
  text: Lang;
  /** Optional one-line result for the UI ("Skip a turn, +2 Kleos"). */
  outcome?: Lang;
  effect?: Effect;
  sources?: string[];
}

export interface BoardFinish {
  space: string;
  circuits_by_players: Record<string, number>;
  kleos: number[];
  max_rounds: number;
  title: Lang;
  text: Lang;
}

export interface BoardTitle {
  en: string;
  el: string;
  subtitle?: Lang;
}

/** Unknown optional top-level keys are tolerated (ignored by the engine). */
export interface BoardContent {
  version: number;
  title?: BoardTitle;
  start: string;
  currency: { en: string; el: string; symbol: string };
  settings: BoardSettings;
  finish?: BoardFinish;
  groups: BoardGroup[];
  spaces: BoardSpace[];
}

export interface Card {
  id: string;
  title: Lang;
  text: Lang;
  effect: Effect;
  lore?: Lang;
  sources?: string[];
}

export interface Deck {
  id: string;
  en: string;
  el: string;
  cards: Card[];
}

export interface CardsContent {
  version: number;
  decks: Deck[];
}

// ---------------------------------------------------------------------------
// Compiled rules (what the engine needs; stored in game state, frozen)
// ---------------------------------------------------------------------------

export interface RuleSpace {
  id: string;
  order: number;
  kind: SpaceKind;
  en: string;
  el: string;
  group: string | null;
  price: number | null;
  rent: number[] | null;
  effect: Effect | null;
  passEffect: Effect | null;
  /** The arrival card; `effect` is resolved (property arrival effect, or the space's effect). */
  arrival: RuleArrival;
}

export interface RuleArrival {
  id: string;
  title: Lang;
  text: Lang;
  /** One-line result for the UI, or null when the card has none. */
  outcome: Lang | null;
  effect: Effect | null;
}

export interface RuleFinish {
  space: string;
  order: number;
  circuits: Record<string, number>;
  kleos: number[];
  maxRounds: number;
  title: Lang;
  text: Lang;
}

export interface RuleGroup {
  id: string;
  en: string;
  el: string;
  upgradeCost: number;
  /** Space ids of the district's properties, in board order. */
  members: string[];
}

export interface RuleCard {
  id: string;
  deck: string;
  en: string;
  el: string;
  effect: Effect;
}

export interface Rules {
  version: number;
  /** The game's name from board.json `title`, when present. */
  title: BoardTitle | null;
  settings: BoardSettings;
  /** The designated finish, or null for a fixed-round game. */
  finish: RuleFinish | null;
  /** Indexed by `order`. */
  spaces: RuleSpace[];
  /** Space id → order. */
  index: Record<string, number>;
  groups: Record<string, RuleGroup>;
  groupIds: string[];
  /** Deck ids in cards.json order (the shuffle order of RULES.md §1). */
  deckIds: string[];
  /** Deck id → card ids in file order. */
  deckCards: Record<string, string[]>;
  cards: Record<string, RuleCard>;
}

export class ContentError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Invalid game content (${problems.length} problem${problems.length === 1 ? '' : 's'}):\n  - ` + problems.join('\n  - '));
    this.name = 'ContentError';
    this.problems = problems;
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const WHO = new Set(['self', 'all', 'others', 'leader']);

interface Refs {
  spaceIds: Set<string>;
  kinds: Set<string>;
  deckIds: Set<string>;
  propertyIds: Set<string>;
}

function checkEffect(e: unknown, path: string, refs: Refs, out: string[]): void {
  if (!isObj(e)) {
    out.push(`${path}: effect must be an object`);
    return;
  }
  const t = e.type;
  if (typeof t !== 'string' || !(EFFECT_TYPES as readonly string[]).includes(t)) {
    out.push(`${path}.type: unknown effect type ${JSON.stringify(t)} (RULES.md §8 is a closed set)`);
    return;
  }
  const optInt = (k: string) => {
    if (e[k] !== undefined && !isInt(e[k])) out.push(`${path}.${k}: must be an integer`);
  };
  const reqInt = (k: string) => {
    if (!isInt(e[k])) out.push(`${path}.${k}: required integer`);
  };
  const reqNum = (k: string) => {
    if (!isNum(e[k])) out.push(`${path}.${k}: required number`);
  };
  const optWho = () => {
    if (e.who !== undefined && !WHO.has(e.who as string)) out.push(`${path}.who: must be one of self|all|others|leader`);
  };
  const options = (k: string) => {
    const list = e[k];
    if (!Array.isArray(list) || list.length === 0) {
      out.push(`${path}.${k}: must be a non-empty list`);
      return;
    }
    const seen = new Set<string>();
    list.forEach((o, i) => {
      const p = `${path}.${k}[${i}]`;
      if (!isObj(o)) {
        out.push(`${p}: must be an object`);
        return;
      }
      if (!isStr(o.id)) out.push(`${p}.id: required`);
      else if (seen.has(o.id)) out.push(`${p}.id: duplicate option id ${o.id}`);
      else seen.add(o.id);
      if (!isStr(o.en) || !isStr(o.el)) out.push(`${p}: needs non-empty en and el`);
      checkEffect(o.effect, `${p}.effect`, refs, out);
    });
  };
  switch (t) {
    case 'collect':
      optInt('amount');
      optInt('per_property');
      optWho();
      if (e.from !== undefined && !['bank', 'each_other', 'leader_ahead'].includes(e.from as string))
        out.push(`${path}.from: must be bank|each_other|leader_ahead`);
      break;
    case 'pay':
      optInt('amount');
      optInt('per_property');
      optInt('per_level');
      optWho();
      if (e.to !== undefined && !['bank', 'each_other'].includes(e.to as string)) out.push(`${path}.to: must be bank|each_other`);
      break;
    case 'hold':
      reqInt('turns');
      if (isInt(e.turns) && e.turns < 0) out.push(`${path}.turns: must be >= 0`);
      break;
    case 'move_to': {
      const tg = e.target;
      if (!isStr(tg)) out.push(`${path}.target: required`);
      else if (tg.startsWith('next:')) {
        if (!refs.kinds.has(tg.slice(5))) out.push(`${path}.target: no space of kind ${tg.slice(5)}`);
      } else if (!refs.spaceIds.has(tg)) out.push(`${path}.target: unknown space ${tg}`);
      if (e.pass !== undefined && typeof e.pass !== 'boolean') out.push(`${path}.pass: must be boolean`);
      break;
    }
    case 'draw':
      if (!isStr(e.deck) || !refs.deckIds.has(e.deck)) out.push(`${path}.deck: unknown deck ${JSON.stringify(e.deck)}`);
      break;
    case 'toll':
      if (!isStr(e.space) || !refs.propertyIds.has(e.space)) out.push(`${path}.space: must name a property`);
      if (e.multiplier !== undefined && !isNum(e.multiplier)) out.push(`${path}.multiplier: must be a number`);
      break;
    case 'choice':
      options('options');
      break;
    case 'kleos':
      reqInt('amount');
      optWho();
      break;
    case 'move':
      reqInt('steps');
      if (e.steps === 0) out.push(`${path}.steps: must be non-zero`);
      break;
    case 'seq':
      if (!Array.isArray(e.effects)) out.push(`${path}.effects: must be a list`);
      else e.effects.forEach((x, i) => checkEffect(x, `${path}.effects[${i}]`, refs, out));
      break;
    case 'none':
      break;
    case 'release_pledges':
      optWho();
      break;
    case 'free_upgrade':
      if (e.fallback !== undefined) checkEffect(e.fallback, `${path}.fallback`, refs, out);
      break;
    case 'ride':
      reqInt('fare');
      break;
    case 'vote':
      options('decrees');
      break;
    case 'trial':
      reqInt('fine');
      reqInt('penalty');
      break;
    case 'ostracism':
      reqInt('turns');
      reqInt('kleos');
      break;
    case 'race':
      reqInt('prize');
      reqInt('kleos');
      break;
    case 'market':
      reqNum('premium');
      break;
    case 'if_owner':
      if (e.then !== undefined) checkEffect(e.then, `${path}.then`, refs, out);
      if (e.else !== undefined) checkEffect(e.else, `${path}.else`, refs, out);
      break;
  }
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as object)) deepFreeze(v);
  }
  return o;
}

const cache = new WeakMap<object, WeakMap<object, Rules>>();

/**
 * Validate board.json and cards.json and compile the rules. Throws `ContentError` listing
 * every problem found. Results are cached per (board, cards) object pair.
 */
export function loadContent(board: unknown, cards: unknown): Rules {
  if (isObj(board) && isObj(cards)) {
    const hit = cache.get(board)?.get(cards);
    if (hit) return hit;
  }
  const rules = compile(board, cards);
  if (isObj(board) && isObj(cards)) {
    let m = cache.get(board);
    if (!m) cache.set(board, (m = new WeakMap()));
    m.set(cards, rules);
  }
  return rules;
}

function compile(board: unknown, cards: unknown): Rules {
  const out: string[] = [];
  if (!isObj(board)) throw new ContentError(['board.json: must be an object']);
  if (!isObj(cards)) throw new ContentError(['cards.json: must be an object']);

  // settings
  const st = board.settings;
  if (!isObj(st)) out.push('board.settings: required');
  const S = (isObj(st) ? st : {}) as Record<string, unknown>;
  for (const k of ['starting_cash', 'salary', 'kleos_value', 'dice', 'seat_bonus', 'max_level']) {
    if (!isInt(S[k]) || (S[k] as number) < 0) out.push(`board.settings.${k}: required non-negative integer`);
  }
  if (isInt(S.dice) && S.dice < 1) out.push('board.settings.dice: must be at least 1');
  for (const k of ['pledge_rate', 'unpledge_rate', 'upgrade_refund_rate']) {
    if (!isNum(S[k]) || (S[k] as number) < 0) out.push(`board.settings.${k}: required non-negative number`);
  }
  const hasFinish = board.finish !== undefined && board.finish !== null;
  if (!isObj(S.rounds_by_players)) {
    if (!hasFinish) out.push('board.settings.rounds_by_players: required when the board has no finish');
  } else
    for (let n = 2; n <= 6; n++) {
      const r = (S.rounds_by_players as Record<string, unknown>)[String(n)];
      if (!isInt(r) || r < 1) out.push(`board.settings.rounds_by_players.${n}: required positive integer`);
    }
  const maxLevel = isInt(S.max_level) ? S.max_level : 3;

  // groups
  const groups: Record<string, RuleGroup> = {};
  const groupIds: string[] = [];
  if (!Array.isArray(board.groups)) out.push('board.groups: must be a list');
  else
    board.groups.forEach((g, i) => {
      const p = `board.groups[${i}]`;
      if (!isObj(g) || !isStr(g.id)) {
        out.push(`${p}.id: required`);
        return;
      }
      if (groups[g.id]) out.push(`${p}.id: duplicate group ${g.id}`);
      if (!isInt(g.upgrade_cost) || g.upgrade_cost < 0) out.push(`${p}.upgrade_cost: required non-negative integer`);
      groups[g.id] = { id: g.id, en: String(g.en ?? g.id), el: String(g.el ?? g.id), upgradeCost: isInt(g.upgrade_cost) ? g.upgrade_cost : 0, members: [] };
      groupIds.push(g.id);
    });

  // decks (ids first, for references)
  const deckIdsList: string[] = [];
  if (!Array.isArray(cards.decks)) out.push('cards.decks: must be a list');
  else cards.decks.forEach((d, i) => (isObj(d) && isStr(d.id) ? deckIdsList.push(d.id) : out.push(`cards.decks[${i}].id: required`)));
  if (new Set(deckIdsList).size !== deckIdsList.length) out.push('cards.decks: duplicate deck id');

  // spaces
  const rawSpaces = Array.isArray(board.spaces) ? board.spaces : [];
  if (!Array.isArray(board.spaces) || rawSpaces.length === 0) out.push('board.spaces: must be a non-empty list');
  const spaceIds = new Set<string>();
  const kinds = new Set<string>();
  const propertyIds = new Set<string>();
  rawSpaces.forEach((s, i) => {
    if (!isObj(s)) return;
    if (isStr(s.id)) {
      if (spaceIds.has(s.id)) out.push(`board.spaces[${i}].id: duplicate space ${s.id}`);
      spaceIds.add(s.id);
    }
    if (typeof s.kind === 'string') kinds.add(s.kind);
    if (s.kind === 'property' && isStr(s.id)) propertyIds.add(s.id);
  });
  const refs: Refs = { spaceIds, kinds, deckIds: new Set(deckIdsList), propertyIds };

  const spaces: RuleSpace[] = [];
  const arrivalIds = new Set<string>();
  const index: Record<string, number> = {};
  rawSpaces.forEach((s, i) => {
    const p = `board.spaces[${i}]${isObj(s) && isStr(s.id) ? `(${s.id})` : ''}`;
    if (!isObj(s)) {
      out.push(`${p}: must be an object`);
      return;
    }
    if (!isStr(s.id)) out.push(`${p}.id: required`);
    if (!isInt(s.order)) out.push(`${p}.order: required integer`);
    if (!SPACE_KINDS.includes(s.kind as SpaceKind)) out.push(`${p}.kind: unknown kind ${JSON.stringify(s.kind)}`);
    if (!isStr(s.en) || !isStr(s.el)) out.push(`${p}: needs non-empty en and el names`);
    let group: string | null = null;
    let price: number | null = null;
    let rent: number[] | null = null;
    if (s.kind === 'property') {
      if (!isStr(s.group) || !groups[s.group]) out.push(`${p}.group: must name a group`);
      else group = s.group;
      if (!isInt(s.price) || s.price <= 0) out.push(`${p}.price: required positive integer`);
      else price = s.price;
      if (!Array.isArray(s.rent) || s.rent.length !== maxLevel + 1 || !s.rent.every((r) => isInt(r) && r >= 0))
        out.push(`${p}.rent: must be ${maxLevel + 1} non-negative integers`);
      else rent = s.rent as number[];
      if (s.effect != null) out.push(`${p}.effect: properties must not carry an effect`);
    } else {
      if (s.effect == null) out.push(`${p}.effect: required for kind ${String(s.kind)}`);
      else checkEffect(s.effect, `${p}.effect`, refs, out);
    }
    if (s.pass_effect != null) checkEffect(s.pass_effect, `${p}.pass_effect`, refs, out);
    let arrival: RuleArrival | null = null;
    const a = s.arrival;
    if (a !== undefined) {
      if (!isObj(a) || !isStr(a.id)) out.push(`${p}.arrival.id: required`);
      else {
        if (arrivalIds.has(a.id)) out.push(`${p}.arrival.id: duplicate arrival id ${a.id}`);
        arrivalIds.add(a.id);
        const t = isObj(a.title) ? a.title : {};
        const x = isObj(a.text) ? a.text : {};
        if (!isStr(t.en) || !isStr(t.el)) out.push(`${p}.arrival.title: needs non-empty en and el`);
        if (!isStr(x.en) || !isStr(x.el)) out.push(`${p}.arrival.text: needs non-empty en and el`);
        let outcome: Lang | null = null;
        if (a.outcome !== undefined) {
          const o = isObj(a.outcome) ? a.outcome : {};
          if (!isStr(o.en) || !isStr(o.el)) out.push(`${p}.arrival.outcome: needs non-empty en and el`);
          else outcome = { en: o.en, el: o.el };
        }
        let eff: Effect | null = null;
        if (s.kind === 'property') {
          if (a.effect != null) {
            checkEffect(a.effect, `${p}.arrival.effect`, refs, out);
            eff = a.effect as Effect;
          }
        } else if (a.effect != null) out.push(`${p}.arrival.effect: only properties carry an arrival effect (the space effect is used)`);
        else eff = (s.effect as Effect) ?? null;
        arrival = { id: a.id, title: { en: String(t.en ?? ''), el: String(t.el ?? '') }, text: { en: String(x.en ?? ''), el: String(x.el ?? '') }, outcome, effect: eff };
      }
    }
    if (!arrival)
      arrival = {
        id: isStr(s.id) ? s.id : `space_${i}`,
        title: { en: String(s.en ?? ''), el: String(s.el ?? '') },
        text: { en: '', el: '' },
        outcome: null,
        effect: s.kind === 'property' ? null : ((s.effect as Effect) ?? null),
      };
    if (isStr(s.id) && isInt(s.order)) {
      spaces.push({
        id: s.id,
        order: s.order,
        kind: s.kind as SpaceKind,
        en: String(s.en ?? ''),
        el: String(s.el ?? ''),
        group,
        price,
        rent,
        effect: s.kind === 'property' ? null : ((s.effect as Effect) ?? null),
        passEffect: (s.pass_effect as Effect) ?? null,
        arrival,
      });
    }
  });
  spaces.sort((a, b) => a.order - b.order);
  spaces.forEach((s, i) => {
    if (s.order !== i) out.push(`board.spaces: order must run 0..N-1 without gaps (found ${s.order} at position ${i})`);
    index[s.id] = s.order;
  });
  let title: BoardTitle | null = null;
  if (board.title !== undefined) {
    const t = board.title;
    if (!isObj(t) || !isStr(t.en) || !isStr(t.el)) out.push('board.title: needs non-empty en and el');
    else if (t.subtitle !== undefined && (!isObj(t.subtitle) || !isStr(t.subtitle.en) || !isStr(t.subtitle.el)))
      out.push('board.title.subtitle: needs non-empty en and el');
    else
      title = {
        en: t.en,
        el: t.el,
        ...(isObj(t.subtitle) ? { subtitle: { en: String(t.subtitle.en), el: String(t.subtitle.el) } } : {}),
      };
  }
  let finish: RuleFinish | null = null;
  if (hasFinish) {
    const f = board.finish;
    const fp = 'board.finish';
    if (!isObj(f)) out.push(`${fp}: must be an object`);
    else {
      if (!isStr(f.space) || index[f.space] === undefined) out.push(`${fp}.space: must name a space`);
      else if (index[f.space] === 0) out.push(`${fp}.space: cannot be the start space`);
      const circuits: Record<string, number> = {};
      if (!isObj(f.circuits_by_players)) out.push(`${fp}.circuits_by_players: required`);
      else
        for (let n = 2; n <= 6; n++) {
          const c = (f.circuits_by_players as Record<string, unknown>)[String(n)];
          if (!isInt(c) || c < 0) out.push(`${fp}.circuits_by_players.${n}: required non-negative integer`);
          else circuits[String(n)] = c;
        }
      if (!Array.isArray(f.kleos) || !f.kleos.length || !f.kleos.every((k) => isInt(k) && k >= 0))
        out.push(`${fp}.kleos: must be a non-empty list of non-negative integers`);
      if (!isInt(f.max_rounds) || f.max_rounds < 1) out.push(`${fp}.max_rounds: required positive integer`);
      const t = isObj(f.title) ? f.title : {};
      const x = isObj(f.text) ? f.text : {};
      if (!isStr(t.en) || !isStr(t.el)) out.push(`${fp}.title: needs non-empty en and el`);
      if (!isStr(x.en) || !isStr(x.el)) out.push(`${fp}.text: needs non-empty en and el`);
      if (isStr(f.space) && index[f.space] !== undefined)
        finish = {
          space: f.space,
          order: index[f.space],
          circuits,
          kleos: Array.isArray(f.kleos) ? (f.kleos as number[]) : [0],
          maxRounds: isInt(f.max_rounds) ? f.max_rounds : 60,
          title: { en: String(t.en ?? ''), el: String(t.el ?? '') },
          text: { en: String(x.en ?? ''), el: String(x.el ?? '') },
        };
    }
  }
  if (!isStr(board.start) || index[board.start] !== 0) out.push('board.start: must name the space with order 0');
  if (spaces[0] && spaces[0].kind !== 'start') out.push('board.spaces: order 0 must be of kind start');
  for (const s of spaces) if (s.kind === 'property' && s.group && groups[s.group]) groups[s.group].members.push(s.id);
  for (const g of groupIds) if (groups[g].members.length === 0) out.push(`board.groups: group ${g} has no properties`);

  // cards
  const cardMap: Record<string, RuleCard> = {};
  const deckCards: Record<string, string[]> = {};
  if (Array.isArray(cards.decks))
    cards.decks.forEach((d, i) => {
      if (!isObj(d) || !isStr(d.id)) return;
      const deckId: string = d.id;
      const p = `cards.decks[${i}](${deckId})`;
      if (!Array.isArray(d.cards) || d.cards.length === 0) {
        out.push(`${p}.cards: must be a non-empty list`);
        deckCards[d.id] = [];
        return;
      }
      deckCards[d.id] = [];
      d.cards.forEach((c, j) => {
        const cp = `${p}.cards[${j}]${isObj(c) && isStr(c.id) ? `(${c.id})` : ''}`;
        if (!isObj(c) || !isStr(c.id)) {
          out.push(`${cp}.id: required`);
          return;
        }
        if (cardMap[c.id]) out.push(`${cp}.id: duplicate card id ${c.id}`);
        const title = isObj(c.title) ? c.title : {};
        if (!isStr(title.en) || !isStr(title.el)) out.push(`${cp}.title: needs non-empty en and el`);
        checkEffect(c.effect, `${cp}.effect`, refs, out);
        cardMap[c.id] = { id: c.id, deck: deckId, en: String(title.en ?? ''), el: String(title.el ?? ''), effect: c.effect as Effect };
        deckCards[deckId].push(c.id);
      });
    });

  if (out.length) throw new ContentError(out);
  return deepFreeze({
    version: isInt(board.version) ? board.version : 1,
    title,
    settings: { ...(S as unknown as BoardSettings) },
    finish,
    spaces,
    index,
    groups,
    groupIds,
    deckIds: deckIdsList,
    deckCards,
    cards: cardMap,
  });
}

/** Re-freeze rules restored from JSON (saved games). Does not re-validate. */
export function freezeRules(r: Rules): Rules {
  return deepFreeze(r);
}
