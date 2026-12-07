import { SLOTS } from './types.ts';

/**
 * Season grades from final wins, centered on the live Classic and Daily distribution (mean ~144 wins,
 * peak ~158): A starts right at the mean (143–146), AA is solidly above average (147–150), S is top
 * ~12% (151–154), S+ is top ~2% (155+), and Perfect is 162-0.
 */
export const SEASON_GRADES = ['Perfect', 'S+', 'S', 'AA', 'A', 'B', 'C', 'D', 'F'] as const;
export type SeasonGrade = (typeof SEASON_GRADES)[number];

/** Lowest win total for each grade, best first. */
const FLOORS: readonly [SeasonGrade, number][] = [
	['Perfect', 162], ['S+', 155], ['S', 151], ['AA', 147], ['A', 143], ['B', 138], ['C', 132], ['D', 125], ['F', 0]
];

/** The grade for a complete 162-game season, or null for any other record. */
export function seasonGrade(wins: number, losses: number): SeasonGrade | null {
	if (!Number.isInteger(wins) || !Number.isInteger(losses) || wins < 0 || losses < 0 || wins + losses !== 162) return null;
	return FLOORS.find(([, floor]) => wins >= floor)![0];
}

/** Win range of a grade, for legends and tooltips. */
export function gradeRange(grade: SeasonGrade): string {
	const index = FLOORS.findIndex(([name]) => name === grade);
	const floor = FLOORS[index][1];
	if (index === 0) return '162-0';
	const ceiling = FLOORS[index - 1][1] - 1;
	return floor === 0 ? `${ceiling} wins or fewer` : `${floor}–${ceiling} wins`;
}

/**
 * Logistic fit of mean season wins on a roster's summed card `valueRuns`, from `just draft-spread`
 * over random, casual, runs-above-replacement and extra-pack drafts with jackpots. It lands within
 * about a win of each group's measured mean and puts the best possible roster near 155; refit when
 * card values, jackpot rules or the engine change.
 */
const DRAFT_FIT = { intercept: -0.8824, slope: 0.002391 } as const;

/** Mean wins a full roster earns over many seasons, or null unless every card has a value. */
export function expectedWins(roster: readonly { valueRuns?: number }[]): number | null {
	if (roster.length !== SLOTS.length) return null;
	let total = 0;
	for (const card of roster) {
		if (card.valueRuns === undefined) return null;
		total += card.valueRuns;
	}
	return 162 / (1 + Math.exp(-(DRAFT_FIT.intercept + DRAFT_FIT.slope * total)));
}

/** The grade a roster's expected wins earn. No roster expects to go 162-0, so it tops out at S+. */
export function draftGrade(expected: number): SeasonGrade {
	const wins = Math.min(161, Math.round(expected));
	return FLOORS.find(([, floor]) => wins >= floor)![0];
}
