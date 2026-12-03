import { describe, expect, it } from 'vitest';
import { DECK, drawFinish, draftChoice, draftStatus, initialDraft, poolItems, wornChoice } from './factory.ts';
import type { ShopSnapshot } from './ledger.ts';
import { NO_SHARE_STYLE } from '../share/style.ts';

const snapshot: ShopSnapshot = {
	balance: 0, firstSeasonBonus: false, owned: ['film:mojo'],
	equipped: { gem: { itemId: 'film:mojo', colorway: null } },
	eras: { gem: { '1980s': { itemId: null, colorway: 'ice' } } },
	shareStyle: NO_SHARE_STYLE, tagName: null
};

describe('factory choices', () => {
	it('shows an era override first, then the deck finish, then the era original', () => {
		expect(wornChoice(snapshot, 'gem', '1980s')).toEqual({ itemId: null, colorway: 'ice' });
		expect(wornChoice(snapshot, 'gem', '1990s')).toEqual({ itemId: 'film:mojo', colorway: null });
		expect(wornChoice(snapshot, 'foil', '1990s')).toEqual({ itemId: null, colorway: null });
	});

	it('starts unchanged on the saved choice and prices only missing unlocks', () => {
		expect(draftStatus(snapshot, 'gem', '1990s', initialDraft(snapshot, 'gem', '1990s'))).toEqual({ needed: [], unchanged: true, short: false });
		expect(draftChoice(snapshot, 'gem', { itemId: DECK, colorway: null })).toEqual({ itemId: 'film:mojo', colorway: null });
		// Re-picking the deck's own pattern for one era is a real override, free because it is owned.
		expect(draftStatus(snapshot, 'gem', '1990s', { itemId: 'film:mojo', colorway: null })).toEqual({ needed: [], unchanged: false, short: false });
		expect(draftStatus(snapshot, 'gem', '1980s', { itemId: 'film:refractor', colorway: 'ice' })).toEqual({ needed: ['film:refractor', 'colorway:ice'], unchanged: false, short: true });
	});

	it('draws a random finish per card from owned finishes only, the same one every time for a card', () => {
		const owned = ['plate:brushed', 'plate:hammered', 'film:mojo'];
		expect(new Set(poolItems(owned, 'foil', 'all'))).toEqual(new Set(['plate:brushed', 'plate:hammered']));
		// A ticked finish the player no longer owns drops out of the draw.
		expect(poolItems(['plate:brushed'], 'foil', ['plate:brushed', 'plate:hammered'])).toEqual(['plate:brushed']);
		const pool = poolItems(owned, 'foil', 'all');
		const draws = Array.from({ length: 60 }, (_, index) => drawFinish(pool, `NYA:${2000 + index}:player${index}`));
		expect(new Set(draws)).toEqual(new Set(pool));
		expect(drawFinish(pool, 'NYA:2004:jeter')).toBe(drawFinish(pool, 'NYA:2004:jeter'));
		expect(drawFinish([], 'anything')).toBeNull();
	});
});
