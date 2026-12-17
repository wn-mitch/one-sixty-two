import { describe, expect, it } from 'vitest';
import { honourBrag, standingLines, type MonthlyStanding } from './monthly.ts';

const ahead = { entry: 'a', name: 'Ace', place: 3, days: 12, wins: 1020, runsFor: 9000, runsAgainst: 3000 };
const standing = (fields: Partial<MonthlyStanding>): MonthlyStanding => ({ entry: 'b', days: 10, wins: 1000, runsFor: 8000, runsAgainst: 3000, ranked: true, preliminary: false, place: 4, ahead, runs: [], ...fields });

describe('monthly standing lines', () => {
	it('gives a ranked device its place and its win gap to the device ahead', () => {
		expect(standingLines(standing({}), '2026-12', '2026-12-20')).toEqual({ status: null, gap: '20 wins behind Ace (#3)' });
		expect(standingLines(standing({ wins: 1020 }), '2026-12', '2026-12-20').gap).toBe('Level on wins with Ace (#3), behind on runs');
		expect(standingLines(standing({ place: 1, ahead: null }), '2026-12', '2026-12-20').gap).toBe('Leading the month');
	});

	it('counts the days a device still needs, and compares its pace before it ranks', () => {
		// 4 days at 98 wins: ranked #4 by pace, 4 wins a day behind Ace's 102.
		const early = standing({ days: 4, wins: 392, ranked: false });
		expect(standingLines(early, '2026-12', '2026-12-20')).toEqual({ status: '6 more verified runs to rank', gap: 'At a 98.0-win pace you\'d rank #4, 4.0 wins a day behind Ace (#3)' });
		// On the 28th with today unplayed, four dailies are left: not enough for six more.
		expect(standingLines(early, '2026-12', '2026-12-28').status).toBe('6 more verified runs needed, 4 days left this month');
		// Before anyone ranks, the gap is in total wins to the device ahead on the preliminary board.
		const preliminary = standing({ days: 4, wins: 392, ranked: false, preliminary: true, place: 2, ahead: { ...ahead, place: 1, days: 3, wins: 450 } });
		expect(standingLines(preliminary, '2026-12', '2026-12-04').gap).toBe('Provisional #2, 58 wins behind Ace (#1)');
		expect(standingLines({ ...preliminary, place: 1, ahead: null }, '2026-12', '2026-12-04').gap).toBe('Provisional leader');
	});

	it('counts a pending last-day result as a chance to qualify, not a verified win', () => {
		const pending = standing({ days: 9, ranked: false, runs: [
			{ date: '2026-12-31', wins: 101, losses: 61, runDiff: 8, state: 'checking', best: false }
		] });
		expect(standingLines(pending, '2026-12', '2026-12-31').status).toBe('1 more verified run to rank');
	});

	it('prints only well-formed honours', () => {
		expect(honourBrag('ball-knower:2026-11:3')).toEqual({ label: '#3 Ball Knower', detail: 'Nov 2026' });
		expect(honourBrag('ball-knower:2026-11:0')).toBeNull();
		expect(honourBrag('162-0 Club')).toBeNull();
	});
});
