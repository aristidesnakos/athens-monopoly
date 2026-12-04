// Board and card content by id. Text shown to players always comes from content/*.json.
import boardJson from '../../content/board.json';
import cardsJson from '../../content/cards.json';
import type { BoardContent, BoardGroup, BoardSpace, Card, CardsContent, Deck } from '../game';
import type { Lang } from './i18n';

export const BOARD = boardJson as unknown as BoardContent;
export const CARDS = cardsJson as unknown as CardsContent;

export const SPACES: BoardSpace[] = BOARD.spaces.slice().sort((a, b) => a.order - b.order);
const spaceMap = new Map(SPACES.map(s => [s.id, s]));
const groupMap = new Map(BOARD.groups.map(g => [g.id, g]));
const cardMap = new Map<string, { card: Card; deck: Deck }>();
for (const d of CARDS.decks) for (const c of d.cards) cardMap.set(c.id, { card: c, deck: d });
const deckMap = new Map(CARDS.decks.map(d => [d.id, d]));

export function space(id: string): BoardSpace { const s = spaceMap.get(id); if (!s) throw new Error('unknown space ' + id); return s; }
export function hasSpace(id: string): boolean { return spaceMap.has(id); }
export function group(id: string | null | undefined): BoardGroup | undefined { return id ? groupMap.get(id) : undefined; }
export function card(id: string): { card: Card; deck: Deck } | undefined { return cardMap.get(id); }
export function deck(id: string): Deck | undefined { return deckMap.get(id); }
export function spaceName(id: string, lang: Lang): string { const s = spaceMap.get(id); return s ? s[lang] : id; }
export function pick(o: { en: string; el: string } | undefined | null, lang: Lang): string { return o ? o[lang] : ''; }

/** The game's name and subtitle, from board.json `title` (the engine exposes the same as rules.title). */
export function gameTitle(lang: Lang): { name: string; sub: string } {
  const tt = BOARD.title;
  return { name: tt?.[lang] ?? 'Peripatos', sub: tt?.subtitle?.[lang] ?? '' };
}

// ---- finish and arrival events (docs/game/ENGINE_NOTES.md §4). Read from the compiled rules
// the engine carries, so a saved game keeps the content it was started with; all optional, so
// the UI also runs on content without a finish.
export interface ArrivalInfo { id: string; title: { en: string; el: string }; text: { en: string; el: string }; /** One plain line: what the event does. */ outcome?: { en: string; el: string } }
export interface FinishInfo { space: string; order: number; circuits: Record<string, number>; kleos: number[]; title?: { en: string; el: string }; text?: { en: string; el: string } }
export interface ProgressInfo { seat: number; circuits: number; circuitsRequired: number | null; finalApproach: boolean; stepsToFinish: number | null; finished: number | null; lastTurn: boolean }

export function arrivalOf(rules: unknown, spaceId: string): ArrivalInfo | null {
  const r = rules as { spaces?: { id: string; arrival?: ArrivalInfo }[]; index?: Record<string, number> } | null;
  const i = r?.index?.[spaceId];
  // the one-line outcome is display text the engine does not need: take it from the content
  const fromBoard = (spaceMap.get(spaceId) as unknown as { arrival?: ArrivalInfo } | undefined)?.arrival;
  const a = (i === undefined ? undefined : r?.spaces?.[i]?.arrival) ?? fromBoard;
  if (!a || !a.title || !a.text) return null;
  return a.outcome || !fromBoard?.outcome || fromBoard.id !== a.id ? a : { ...a, outcome: fromBoard.outcome };
}
export function finishOf(rules: unknown): FinishInfo | null {
  const f = (rules as { finish?: FinishInfo | null } | null)?.finish;
  return f && typeof f.space === 'string' ? f : null;
}
/** The finish declared in the bundled board, for screens shown before a game exists. */
export const HOWTO: { title?: { en: string; el: string }; sections?: { id: string; title: { en: string; el: string }; body: { en: string; el: string } }[] } | null =
  (Object.values(import.meta.glob('../../content/howto.json', { eager: true, import: 'default' }))[0] as never) ?? null;
export function boardFinish(): { space: string; circuits: Record<string, number> } | null {
  const f = (BOARD as unknown as { finish?: { space?: string; circuits_by_players?: Record<string, number> } }).finish;
  return f && f.space ? { space: f.space, circuits: f.circuits_by_players ?? {} } : null;
}
