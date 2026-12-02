/**
 * Patch notes, newest first. Add an entry at the top for each release with something worth telling players;
 * its id is what a device remembers having seen, so give every entry a new one.
 */
export interface UpdateEntry {
	id: string;
	/** Shown under the title, such as "December 2026". */
	date: string;
	title: string;
	items: readonly { heading: string; body: string }[];
}

export const UPDATES: readonly UpdateEntry[] = [
	{
		id: '2026-12-share-looks',
		date: 'December 2026',
		title: 'Share looks',
		items: [
			{
				heading: 'Era looks for your share images',
				body: 'Print your season as one oversized card from any decade, 1950s to 2020s. Each look costs 25 tokens in the Shop and dresses the Cards image and your link preview.'
			},
			{
				heading: 'Climb the finish ladder',
				body: 'Wear your era look in Silver foil (15), then Gold emboss (40), then Gem holo (80). Each finish needs the one below, and once bought it works on every era you own.'
			},
			{
				heading: 'Your club and your name',
				body: 'A team theme (10 tokens) hangs your club as a pennant on era looks. The nameplate (5 tokens) prints the board name your dailies are listed under.'
			},
			{
				heading: 'Back to results',
				body: "Today's daily leaderboard now has a link back to your results."
			}
		]
	}
];

export const UPDATES_SEEN_KEY = '162-zero:updates:seen';

/** The newest entry this device has seen, or null when storage is empty or blocked. */
export function seenUpdate(): string | null {
	try { return localStorage.getItem(UPDATES_SEEN_KEY); } catch { return null; }
}

export function markUpdatesSeen(): void {
	try { localStorage.setItem(UPDATES_SEEN_KEY, UPDATES[0].id); } catch { /* the notes may show again */ }
}
