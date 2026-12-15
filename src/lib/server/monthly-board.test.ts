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
	const play = async (n: number, month: string, start: number, wins: number[], extra: { runs?: number; allowed?: number; status?: string; name?: string } = {}) => {
		const device = await deviceHash(token(n));
		wins.forEach((w, index) => sqlite.prepare(`INSERT INTO daily_submissions (date, device, replay_id, data_version, model_version, rules_version,
			wins, losses, runs_for, runs_against, name, status, submitted_at, entry) VALUES (?, ?, 'r', 'd', 'm', 'v', ?, ?, ?, ?, ?, ?, '', ?)`)
			.run(`${month}-${String(start + index).padStart(2, '0')}`, device, w, 162 - w, extra.runs ?? 600, extra.allowed ?? 500, extra.name ?? null, extra.status ?? 'verified', String(++entry).padStart(16, '0')));
	};
	return { sqlite, bindings, play };
}

const days = (count: number, wins: number) => Array<number>(count).fill(wins);

describe('monthly board', () => {
	it('ranks devices with 10 counted days by total wins over their best 10, then runs, then fewest allowed', async () => {
		const { bindings, play } = await month();
		// An 11th, weaker day is dropped from the total.
		await play(1, '2026-12', 1, [...days(10, 100), 60], { name: 'Ace' });
		// Level on wins with Ace: more runs beats Ace, and of two level on runs too, fewer allowed goes first.
		await play(2, '2026-12', 1, days(10, 100), { runs: 650, allowed: 520 });
		await play(5, '2026-12', 1, days(10, 100), { runs: 650, allowed: 480 });
		await play(3, '2026-12', 1, days(10, 101));
		// Nine days do not rank, however good; unverified and rejected days do not count.
		await play(4, '2026-12', 1, days(9, 140));
		await play(4, '2026-12', 10, [140], { status: 'unverified' });
		await play(4, '2026-12', 11, [140], { status: 'rejected' });

		const view = await monthlyBoard(bindings, '2026-12', NOW);
		expect(view).toMatchObject({ final: false, preliminary: false, total: 4 });
		expect(view.board.map(row => [row.place, row.name, row.days, row.wins, row.runsFor, row.runsAgainst])).toEqual([
			[1, null, 10, 1010, 6000, 5000], [2, null, 10, 1000, 6500, 4800], [3, null, 10, 1000, 6500, 5200], [4, 'Ace', 11, 1000, 6000, 5000]
		]);
	});

	it('shows every device by total wins on a preliminary board until one has 10 days', async () => {
		const { bindings, play } = await month();
		// Totals so far: more days played with lower wins a day still lead.
		await play(1, '2026-12', 1, [120, 120, 120], { name: 'Grinder' });
		await play(2, '2026-12', 1, [150, 150], { name: 'Hot' });
		await play(3, '2026-12', 1, [155]);
		// Every device is listed, past the 25 honour places, so each can find its own row.
		for (let n = 10; n < 40; n++) await play(n, '2026-12', 1, [100]);

		const view = await monthlyBoard(bindings, '2026-12', NOW);
		expect(view).toMatchObject({ preliminary: true, total: 33 });
		expect(view.board).toHaveLength(33);
		expect(view.board.slice(0, 3).map(row => [row.place, row.name, row.days, row.wins])).toEqual([[1, 'Grinder', 3, 360], [2, 'Hot', 2, 300], [3, null, 1, 155]]);
		const { me } = await monthlyView(bindings, '2026-12', { token: token(2) }, NOW);
		expect(me).toMatchObject({ ranked: false, preliminary: true, place: 2, ahead: { name: 'Grinder', place: 1, wins: 360 } });
		expect((await monthlyView(bindings, '2026-12', { token: token(39) }, NOW)).me).toMatchObject({ place: 4 });

		// One device reaching 10 days ends the preliminary board and moves under-10 devices into provisional.
		await play(1, '2026-12', 4, days(7, 100));
		const qualified = await monthlyBoard(bindings, '2026-12', NOW);
		expect(qualified).toMatchObject({ preliminary: false, total: 1 });
		expect(qualified.provisional).toHaveLength(32);
		expect(qualified.provisional?.slice(0, 2).map(row => [row.place, row.name, row.days, row.wins])).toEqual([[1, 'Hot', 2, 300], [2, null, 1, 155]]);
	});

	it('tells a device its runs, the days it still needs, its pace\'s place and the device just ahead', async () => {
		const { bindings, play } = await month();
		await play(1, '2026-12', 1, days(10, 110), { name: 'Leader' });
		await play(2, '2026-12', 1, days(10, 100), { name: 'Second' });
		await play(3, '2026-12', 1, days(10, 90));
		// Six counted days at 105 a day pace between the leader and second place.
		await play(4, '2026-12', 1, days(6, 105));
		await play(4, '2026-12', 7, [120], { status: 'unverified' });
		await play(4, '2026-12', 20, [130], { status: 'unverified' });

		const { me } = await monthlyView(bindings, '2026-12', { token: token(4) }, NOW);
		expect(me).toMatchObject({ days: 6, wins: 630, ranked: false, preliminary: false, place: 2, ahead: { name: 'Leader', place: 1, wins: 1100 } });
		// Best first: today's run is still being checked; an earlier day that was never checked cannot count.
		expect(me!.runs.slice(0, 3).map(run => [run.date, run.state, run.best])).toEqual([
			['2026-12-20', 'checking', false], ['2026-12-07', 'unchecked', false], ['2026-12-01', 'counted', true]
		]);

		const second = await monthlyView(bindings, '2026-12', { token: token(2) }, NOW);
		expect(second.me).toMatchObject({ ranked: true, place: 2, ahead: { name: 'Leader' } });
		expect((await monthlyView(bindings, '2026-12', { token: token(1) }, NOW)).me).toMatchObject({ place: 1, ahead: null });
		expect((await monthlyView(bindings, '2026-12', { token: token(9) }, NOW)).me).toBeNull();
	});

	it('awards an honour for a place on a finished month\'s board only', async () => {
		const { bindings, play } = await month();
		await play(1, '2026-11', 1, days(10, 100));
		await play(2, '2026-11', 1, days(10, 110));
		await play(1, '2026-12', 1, days(10, 120));
		// Nine days put a device on a preliminary board, which earns no honour.
		await play(3, '2026-10', 1, days(9, 120));
		expect((await monthlyView(bindings, '2026-12', { token: token(1) }, NOW)).honours).toEqual([{ month: '2026-11', place: 2 }]);
		expect((await monthlyView(bindings, '2026-12', { token: token(3) }, NOW)).honours).toEqual([]);
		await expect(monthlyBoard(bindings, '2027-01', NOW)).rejects.toMatchObject({ status: 404 });
	});
});
