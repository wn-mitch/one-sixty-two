import { describe, expect, it } from 'vitest';
import { adminCookieValue, isAdminCookieValid, verifyAdminToken } from './admin-auth.ts';
import { loadAdminDashboard } from './admin-bi.ts';
import { loadAdminWins } from './admin-wins.ts';
import { recordShopUnlocks } from './shop-telemetry.ts';
import { database, deviceHash } from './daily-standings.ts';
import { setup, token } from './daily-test-fixtures.ts';
import { COSMETICS } from '../cosmetics/catalogue.ts';

describe('admin auth', () => {
	it('verifies matching tokens and derives a valid session cookie', async () => {
		expect(await verifyAdminToken('secret-123', 'secret-123')).toBe(true);
		expect(await verifyAdminToken('wrong', 'secret-123')).toBe(false);
		const cookie = await adminCookieValue('secret-123');
		expect(cookie).not.toBe('secret-123');
		expect(await isAdminCookieValid(cookie, 'secret-123')).toBe(true);
		expect(await isAdminCookieValid(cookie, 'other-secret')).toBe(false);
		expect(await isAdminCookieValid(undefined, 'secret-123')).toBe(false);
	});
});

describe('shop telemetry & admin BI', () => {
	it('records unlocks idempotently and aggregates shop, activity, and moderation panels', async () => {
		const { bindings } = setup();
		const now = new Date('2026-12-02T18:00:00Z');
		const plate = COSMETICS.find(c => c.kind === 'plate')!;
		const theme = COSMETICS.find(c => c.kind === 'theme')!;

		// Seed two devices with stadium runs (device 1 has 1 run, device 2 has 6 runs).
		const db = await database(bindings);
		const dev1 = await deviceHash(token(1));
		const dev2 = await deviceHash(token(2));
		await db.prepare(`INSERT INTO stadium_runs (device, replay_id, stadium, stadium_version, data_version, model_version, rules_version, wins, submitted_at)
			VALUES (?, 'r1', 'FEN', 'v1', 'd', 'm', 'r', 100, ?)`).bind(dev1, '2026-12-01T12:00:00Z').run();
		for (let i = 0; i < 6; i++) {
			await db.prepare(`INSERT INTO stadium_runs (device, replay_id, stadium, stadium_version, data_version, model_version, rules_version, wins, submitted_at)
				VALUES (?, ?, 'WRIG', 'v1', 'd', 'm', 'r', 110, ?)`).bind(dev2, `r2_${i}`, '2026-12-02T12:00:00Z').run();
		}

		// Record unlocks for device 2, including a duplicate retry.
		await recordShopUnlocks(bindings, { token: token(2), items: [plate.id, theme.id, plate.id] }, now);
		await recordShopUnlocks(bindings, { token: token(2), items: [plate.id] }, now);

		// Reject unknown cosmetics.
		await expect(recordShopUnlocks(bindings, { token: token(2), items: ['plate:not-real'] }, now)).rejects.toThrow();

		const data = await loadAdminDashboard(bindings, now);
		expect(data.shop.totalUnlocks).toBe(2);
		expect(data.shop.totalCoinsSpent).toBe(plate.cost + theme.cost);
		expect(data.shop.buyingDevices).toBe(1);
		expect(data.shop.activeDevices).toBe(2);
		expect(data.shop.adoptionRate).toBeCloseTo(0.5);
		expect(data.shop.adoptionByRunBucket).toEqual([
			{ bucket: '1', devices: 1, totalRuns: 1, buyers: 0, unlocks: 0, coinsSpent: 0 },
			{ bucket: '5-14', devices: 1, totalRuns: 6, buyers: 1, unlocks: 2, coinsSpent: plate.cost + theme.cost }
		]);
		expect(data.shop.items.length).toBe(COSMETICS.length);
		expect(data.shop.items[0]!.unlocks).toBe(1);
		expect(data.activity.totalClassicRuns).toBe(7);
		expect(data.activity.topParks[0]).toEqual({ stadium: 'WRIG', runs: 6, devices: 1, avgWins: 110 });
		expect(data.activity.dailySeries).toHaveLength(30);
	});
});

describe('admin player report', () => {
	it('builds device-days from park runs and both dailies, on New York days, counting a daily once', async () => {
		const { bindings } = setup();
		const db = await database(bindings);
		const [a, b] = await Promise.all([1, 2].map(n => deviceHash(token(n))));
		const park = (device: string, id: string, at: string) => db.prepare(`INSERT INTO stadium_runs
			(device, replay_id, stadium, stadium_version, data_version, model_version, rules_version, wins, submitted_at)
			VALUES (?, ?, 'FEN', 'v1', 'd', 'm', 'r', 100, ?)`).bind(device, id, at).run();
		const daily = (device: string, date: string, kind: string, id: string, at: string, name: string | null = null) => db.prepare(`INSERT INTO daily_submissions
			(date, kind, device, replay_id, data_version, model_version, rules_version, wins, losses, runs_for, runs_against, name, submitted_at, entry)
			VALUES (?, ?, ?, ?, 'd', 'm', 'v', 110, 52, 800, 600, ?, ?, ?)`).bind(date, kind, device, id, name, at, `${id}-entry`).run();
		// Device a: the Dec 1 daily (also a park run, which must not count twice), a free-play season late that New York
		// evening (already Dec 2 in UTC), and both of the Dec 2 dailies, event first.
		await daily(a, '2026-12-01', 'classic', 'a-daily', '2026-12-01T15:00:00Z', 'Glass Arm');
		await park(a, 'a-daily', '2026-12-01T15:00:00Z');
		await park(a, 'a-free', '2026-12-02T03:30:00Z');
		await daily(a, '2026-12-02', 'event', 'a-event', '2026-12-02T14:00:00Z');
		await daily(a, '2026-12-02', 'classic', 'a-daily-2', '2026-12-02T15:00:00Z');
		// Device b: only the Dec 2 daily.
		await daily(b, '2026-12-02', 'classic', 'b-daily', '2026-12-02T16:00:00Z');

		const { players } = await loadAdminDashboard(bindings, new Date('2026-12-03T18:00:00Z'));
		expect(players.today).toBe('2026-12-03');
		expect(players.devices).toMatchObject({ total: 2, today: 0, yesterday: 2, last7: 2 });
		expect(players.series.at(-3)).toMatchObject({ date: '2026-12-01', devices: 1, fresh: 1, daily: 1, event: 0, free: 1 });
		expect(players.series.at(-2)).toMatchObject({ date: '2026-12-02', devices: 2, fresh: 1, daily: 2, event: 1, free: 0 });
		expect(players.retention[0]).toEqual({ day: 1, eligible: 1, exact: 1, still: 1 });
		expect(players.returns).toMatchObject({ days: 1, daily: 1, event: 1, free: 0 });
		expect(players.events).toMatchObject({ runs: 1, devices7: 1, bothDays: 1, eventFirst: 1 });
		expect(players.events.days).toEqual([expect.objectContaining({ date: '2026-12-02', devices: 1, dailyDevices: 2, both: 1, avgWins: 110 })]);
	});
});

describe('admin win distribution', () => {
	it('spreads every season by park, ranks devices by best season then mean, and leaves out banned devices', async () => {
		const { bindings } = setup();
		const db = await database(bindings);
		const [a, b, c, banned] = await Promise.all([1, 2, 3, 4].map(n => deviceHash(token(n))));
		const run = (device: string, id: string, stadium: string, wins: number) => db.prepare(`INSERT INTO stadium_runs
			(device, replay_id, stadium, stadium_version, data_version, model_version, rules_version, wins, submitted_at)
			VALUES (?, ?, ?, 'v1', 'd', 'm', 'r', ?, '2026-12-01T12:00:00Z')`).bind(device, id, stadium, wins).run();
		await run(a, 'a1', 'FEN', 150); await run(a, 'a2', 'WRIG', 90);
		await run(b, 'b1', 'FEN', 150); await run(b, 'b2', 'FEN', 130);
		await run(c, 'c1', 'WRIG', 162);
		await run(banned, 'x1', 'FEN', 162);
		await db.prepare("INSERT INTO devices (device, banned_at) VALUES (?, '2026-12-01')").bind(banned).run();
		await db.prepare(`INSERT INTO daily_submissions (date, device, replay_id, data_version, model_version, rules_version, wins, losses, runs_for, runs_against, name, submitted_at, entry)
			VALUES ('2026-12-01', ?, 'b1', 'd', 'm', 'v', 120, 42, 800, 600, 'Glass Arm', '', 'e1')`).bind(b).run();

		const wins = await loadAdminWins(bindings);
		expect(wins.overall).toMatchObject({ runs: 5, devices: 3, best: 162, over150: 3, perfect: 1, median: 150 });
		expect(wins.parks.map(park => [park.stadium, park.runs, park.devices, park.best])).toEqual([['FEN', 3, 2, 150], ['WRIG', 2, 2, 162]]);
		// b's 140 mean beats a's 120 at the same best season.
		expect(wins.players.map(p => [p.rank, p.name, p.best, p.mean, p.dailyBest])).toEqual([
			[1, null, 162, 162, null], [2, 'Glass Arm', 150, 140, 120], [3, null, 150, 120, null]
		]);
		expect(wins.records[0]).toMatchObject({ wins: 162, stadium: 'WRIG' });
	});
});
