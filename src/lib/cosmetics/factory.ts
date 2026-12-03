import type { CardEra } from '../cards/era.ts';
import { appearanceFor, COSMETICS, finishName, itemsForTier, type CardAppearance, type CustomTier } from './catalogue.ts';
import { unlocksFor, type EquippedFinish, type FinishPool, type ShopSnapshot } from './ledger.ts';

/** The factory draft that follows the deck-wide finish instead of naming one. */
export const DECK = 'deck';
export type FactoryDraft = { itemId: string | null | typeof DECK; colorway: string | null; pool?: FinishPool };

const normalizePool = (pool: FinishPool | undefined): FinishPool | null => Array.isArray(pool) ? [...pool].sort() : (pool ?? null);
const samePool = (a: FinishPool | undefined, b: FinishPool | undefined): boolean => JSON.stringify(normalizePool(a)) === JSON.stringify(normalizePool(b));

/** The owned finishes a pool draws from for one tier; an empty list leaves the era original. */
export function poolItems(owned: readonly string[], tier: CustomTier, pool: FinishPool): string[] {
	return itemsForTier(tier).map(item => item.id).filter(id => owned.includes(id) && (pool === 'all' || pool.includes(id)));
}

/**
 * One card's draw from a pool, stable for that card: the same card wears the same finish on every screen and
 * every visit, while the era's other cards land on other finishes.
 */
export function drawFinish(items: readonly string[], cardKey: string): string | null {
	if (items.length === 0) return null;
	let hash = 0x811c9dc5;
	for (let index = 0; index < cardKey.length; index++) hash = Math.imul(hash ^ cardKey.charCodeAt(index), 0x01000193);
	// FNV's low bits follow only the key's character parities, so mix them before taking the remainder.
	hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
	hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
	return items[((hash ^ (hash >>> 16)) >>> 0) % items.length]!;
}

export const TIERS: readonly { value: CustomTier; label: string }[] = [
	{ value: 'gem', label: 'Gem holo' }, { value: 'foil', label: 'Silver foil' }, { value: 'emboss', label: 'Gold emboss' }
];
export const tierLabel = (tier: CustomTier): string => TIERS.find(entry => entry.value === tier)!.label;

/** The era's own saved choice, if it overrides the deck. */
export function eraChoice(snapshot: ShopSnapshot | null, tier: CustomTier, era: CardEra): EquippedFinish | undefined {
	return snapshot?.eras[tier]?.[era];
}

/** What an era's cards wear now: its own choice, else the deck finish, else the era original. */
export function wornChoice(snapshot: ShopSnapshot | null, tier: CustomTier, era: CardEra): EquippedFinish {
	const own = eraChoice(snapshot, tier, era);
	if (own) return own;
	const deck = snapshot?.equipped[tier];
	return deck ? { itemId: deck.itemId, colorway: deck.colorway } : { itemId: null, colorway: null };
}

/** A finish choice's player-facing name, such as `Mojo · Aurora` or `Era original`. */
export function choiceName(choice: EquippedFinish): string {
	if (choice.pool) return `${choice.pool === 'all' ? 'Random' : `Random from ${choice.pool.length}`}${choice.colorway ? ` · ${finishName({ name: choice.colorway })}` : ''}`;
	const item = choice.itemId && COSMETICS.find(entry => entry.id === choice.itemId);
	return `${item ? finishName(item) : 'Era original'}${choice.colorway ? ` · ${finishName({ name: choice.colorway })}` : ''}`;
}

/** A choice's appearance; a pool shows the finish it draws for `cardKey` from the `owned` finishes. */
export function appearanceOf(tier: CustomTier, choice: EquippedFinish, owned: readonly string[] = [], cardKey = ''): CardAppearance {
	const itemId = choice.pool ? drawFinish(poolItems(owned, tier, choice.pool), cardKey) : choice.itemId;
	const knownId = itemId && COSMETICS.some(entry => entry.id === itemId) ? itemId : null;
	return appearanceFor(knownId, tier === 'gem' ? choice.colorway : null);
}

/** The editor's starting draft: the era's saved choice, or the deck default when it has none. */
export function initialDraft(snapshot: ShopSnapshot | null, tier: CustomTier, era: CardEra): FactoryDraft {
	const own = eraChoice(snapshot, tier, era);
	return own ? { itemId: own.itemId, colorway: own.colorway, ...(own.pool ? { pool: own.pool } : {}) } : { itemId: DECK, colorway: null };
}

/** The finish a draft would put on the era's cards. */
export function draftChoice(snapshot: ShopSnapshot | null, tier: CustomTier, draft: FactoryDraft): EquippedFinish {
	if (draft.itemId !== DECK) return { itemId: draft.itemId, colorway: draft.colorway, ...(draft.pool ? { pool: draft.pool } : {}) };
	const deck = snapshot?.equipped[tier];
	return deck ? { itemId: deck.itemId, colorway: deck.colorway } : { itemId: null, colorway: null };
}

/** Unlocks a draft still needs, and whether applying it would change nothing. */
export function draftStatus(snapshot: ShopSnapshot | null, tier: CustomTier, era: CardEra, draft: FactoryDraft): { needed: string[]; unchanged: boolean; short: boolean } {
	const deck = draft.itemId === DECK;
	const owned = snapshot?.owned ?? [];
	const needed = deck ? [] : unlocksFor(draft.itemId as string | null, draft.colorway).filter(id => !owned.includes(id));
	const saved = eraChoice(snapshot, tier, era);
	const unchanged = deck ? !saved : !!saved && saved.itemId === draft.itemId && saved.colorway === draft.colorway && samePool(saved.pool, draft.pool);
	return { needed, unchanged, short: !!snapshot && snapshot.balance < needed.length };
}
