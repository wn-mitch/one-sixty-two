import { describe, expect, it } from 'vitest';
import { draftGrade, expectedWins, gradeRange, seasonGrade } from './grade.ts';
import { SLOTS } from './types.ts';

describe('season grade', () => {
	it('places every band boundary on the documented side', () => {
		const cases: [number, string][] = [[162, 'Perfect'], [161, 'S+'], [155, 'S+'], [154, 'S'], [151, 'S'], [150, 'AA'], [147, 'AA'], [146, 'A'], [143, 'A'], [142, 'B'], [138, 'B'], [137, 'C'], [132, 'C'], [131, 'D'], [125, 'D'], [124, 'F'], [0, 'F']];
		for (const [wins, grade] of cases) expect(seasonGrade(wins, 162 - wins), `${wins} wins`).toBe(grade);
	});

	it('grades only complete seasons', () => {
		expect(seasonGrade(100, 61)).toBeNull();
		expect(seasonGrade(81.5, 80.5)).toBeNull();
	});

	it('describes each band as its win range', () => {
		expect(gradeRange('Perfect')).toBe('162-0');
		expect(gradeRange('S+')).toBe('155–161 wins');
		expect(gradeRange('F')).toBe('124 wins or fewer');
	});
});

describe('draft grade', () => {
	const roster = (valueRuns: number) => SLOTS.map(() => ({ valueRuns }));

	it('maps summed card value to the fitted expected wins', () => {
		// Casual drafts sum about 1,050 runs above replacement and average about 136 wins; the best
		// possible roster sums about 1,645 and averages about 155.
		const casual = roster(1051 / SLOTS.length);
		expect(expectedWins(casual)).toBeCloseTo(135.5, 0);
		const best = roster(1645 / SLOTS.length);
		expect(expectedWins(best)).toBeCloseTo(154.7, 0);
		expect(expectedWins(best)).toBeLessThan(162);
	});

	it('needs a value for every one of the sixteen picks', () => {
		const cards = roster(40);
		expect(expectedWins(cards.slice(1))).toBeNull();
		expect(expectedWins([{}, ...cards.slice(1)])).toBeNull();
	});

	it('rounds expected wins onto the season bands but never awards Perfect', () => {
		expect(draftGrade(142.5)).toBe('A');
		expect(draftGrade(142.4)).toBe('B');
		expect(draftGrade(161.9)).toBe('S+');
	});
});
