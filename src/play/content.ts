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
