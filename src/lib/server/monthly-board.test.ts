import { describe, expect, it } from 'vitest';
import { database, deviceHash } from './daily-standings.ts';
import { setup, token } from './daily-test-fixtures.ts';
import { monthlyBoard, monthlyView } from './monthly-board.ts';

// Noon in New York on December 20th; December is live, November is final.
const NOW = new Date('2026-12-20T17:00:00Z');

async function month() {
	const { sqlite, bindings } = setup();
	await database(bindings);
	let entry = 0;
	/** One daily per day from `start`, with these win totals in order. */
	const play = async (n: number, month: string, start: number, wins: number[], extra: { diff?: number; status?: string; name?: string } = {}) => {
		const device = await deviceHash(token(n));
		wins.forEach((w, index) => sqlite.prepare(`INSERT INTO daily_submissions (date, device, replay_id, data_version, model_version, rules_version,
			wins, losses, runs_for, runs_against, name, status, submitted_at, entry) VALUES (?, ?, 'r', 'd', 'm', 'v', ?, ?, ?, 500, ?, ?, '', ?)`)
			.run(`${month}-${String(start + index).padStart(2, '0')}`, device, w, 162 - w, 500 + (extra.diff ?? 100), extra.name ?? null, extra.status ?? 'verified', String(++entry).padStart(16, '0')));
	};
	return { sqlite, bindings, play };
}

const days = (count: number, wins: number) => Array<number>(count).fill(wins);

describe('monthly board', () => {
	it('ranks devices with 15 counted days by their best 15, ties broken on run differential', async () => {
		const { bindings, play } = await month();
		// A 16th, weaker day is dropped from the total.
		await play(1, '2026-12', 1, [...days(15, 100), 60], { name: 'Ace' });
		await play(2, '2026-12', 1, days(15, 100), { diff: 150 });
		await play(3, '2026-12', 1, days(15, 101));
		// Fourteen days do not rank, however good; unverified and rejected days do not count.
		await play(4, '2026-12', 1, days(14, 140));
		await play(4, '2026-12', 15, [140], { status: 'unverified' });
		await play(4, '2026-12', 16, [140], { status: 'rejected' });

		const view = await monthlyBoard(bindings, '2026-12', NOW);
		expect(view).toMatchObject({ final: false, total: 3 });
		expect(view.board.map(row => [row.place, row.name, row.days, row.wins, row.runDiff])).toEqual([
			[1, null, 15, 1515, 1500], [2, null, 15, 1500, 2250], [3, 'Ace', 16, 1500, 1500]
		]);
	});

	it('tells a device its runs, the days it still needs, its pace\'s place and the device just ahead', async () => {
		const { bindings, play } = await month();
		await play(1, '2026-12', 1, days(15, 110), { name: 'Leader' });
		await play(2, '2026-12', 1, days(15, 100), { name: 'Second' });
		await play(3, '2026-12', 1, days(15, 90));
		// Ten counted days at 105 a day pace between the leader and second place.
		await play(4, '2026-12', 1, days(10, 105));
		await play(4, '2026-12', 11, [120], { status: 'unverified' });
		await play(4, '2026-12', 20, [130], { status: 'unverified' });

		const { me } = await monthlyView(bindings, '2026-12', { token: token(4) }, NOW);
		expect(me).toMatchObject({ days: 10, wins: 1050, ranked: false, place: 2, ahead: { name: 'Leader', place: 1, wins: 1650 } });
		// Best first: today's run is still being checked; an earlier day that was never checked cannot count.
		expect(me!.runs.slice(0, 3).map(run => [run.date, run.state, run.best])).toEqual([
			['2026-12-20', 'checking', false], ['2026-12-11', 'unchecked', false], ['2026-12-01', 'counted', true]
		]);

		const second = await monthlyView(bindings, '2026-12', { token: token(2) }, NOW);
		expect(second.me).toMatchObject({ ranked: true, place: 2, ahead: { name: 'Leader' } });
		expect((await monthlyView(bindings, '2026-12', { token: token(1) }, NOW)).me).toMatchObject({ place: 1, ahead: null });
		expect((await monthlyView(bindings, '2026-12', { token: token(9) }, NOW)).me).toBeNull();
	});

	it('awards an honour for a place on a finished month\'s board only', async () => {
		const { bindings, play } = await month();
		await play(1, '2026-11', 1, days(15, 100));
		await play(2, '2026-11', 1, days(15, 110));
		await play(1, '2026-12', 1, days(15, 120));
		await play(3, '2026-10', 1, days(14, 120));
		expect((await monthlyView(bindings, '2026-12', { token: token(1) }, NOW)).honours).toEqual([{ month: '2026-11', place: 2 }]);
		expect((await monthlyView(bindings, '2026-12', { token: token(3) }, NOW)).honours).toEqual([]);
		await expect(monthlyBoard(bindings, '2027-01', NOW)).rejects.toMatchObject({ status: 404 });
	});
});
