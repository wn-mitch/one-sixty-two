import { describe, expect, it } from 'vitest';
import { adminCookieValue, isAdminCookieValid, verifyAdminToken } from './admin-auth.ts';
import { loadAdminDashboard } from './admin-bi.ts';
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
