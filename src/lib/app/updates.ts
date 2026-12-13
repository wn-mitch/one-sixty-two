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
		id: '2026-12-rep-your-team',
		date: 'December 2026',
		title: 'Rep your team',
		items: [
			{
				heading: 'Your club on the leaderboards',
				body: 'Pick a team theme for your share images in the Shop (10 tokens) and its emblem shows beside your name on the daily and monthly boards.'
			},
			{
				heading: 'Games behind',
				body: 'The daily and monthly boards now show how far each run sits behind the leader.'
			},
			{
				heading: 'Cards play like their stats',
				body: 'Great gloves, base stealers and monster seasons now play at full strength, and scouting notes value cards the way the season plays them.'
			}
		]
	},
	{
		id: '2026-12-share-looks',
		date: 'December 2026',
		title: 'Share looks',
		items: [
			{
				heading: 'Era looks for your share images',
				body: 'Print your season as one oversized card from any decade, 1950s to 2020s. Each look costs 15 tokens in the Shop and dresses the Cards image and your link preview.'
			},
			{
				heading: 'Climb the finish ladder',
				body: 'Finish any share image in Silver foil (10), then Gold emboss (40), then Gem holo (80). Each needs the one before, and once bought it works on the standard image and every era look you own.'
			},
			{
				heading: 'Your club and your name',
				body: 'A team theme (10 tokens) puts your club’s colours and pennant on the image. The nameplate (5 tokens) prints the board name your dailies are listed under.'
			},
			{
				heading: 'Share images in the Shop',
				body: 'Share images have their own Shop category. Pick a look, finish, club and nameplate, watch the preview change, and see the total before you unlock.'
			},
			{
				heading: 'Go back to your packs',
				body: 'Opened an extra pack and liked the first one better? Tap Packs to go back and choose again, any time before you draft a player.'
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
