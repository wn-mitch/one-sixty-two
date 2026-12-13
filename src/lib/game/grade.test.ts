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
		// Native calibration drafts: OPS/ERA drafts sum about 1,072 runs above replacement and average
		// 134.4 wins; runs-above-replacement drafts sum about 1,243 and average 142.6.
		expect(expectedWins(roster(1072 / SLOTS.length))).toBeCloseTo(134.4, 0);
		expect(expectedWins(roster(1243 / SLOTS.length))).toBeCloseTo(142.6, 0);
		expect(expectedWins(roster(3000 / SLOTS.length))).toBeLessThan(162);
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
