import { json } from '@sveltejs/kit';
import { COSMETICS, costOf } from '../cosmetics/catalogue.ts';
import { database, DailyRequestError, deviceHash, validToken, type DailyBindings } from './daily-standings.ts';

const VALID_ITEMS = new Set(COSMETICS.map(item => item.id));
const MAX_BATCH = 200;

/**
 * Records cosmetic unlocks for a hashed device id. Idempotent per (device, item_id) so initial
 * backfills and retries never double-count.
 */
export async function recordShopUnlocks(
	bindings: Pick<DailyBindings, 'DAILY'>,
	body: unknown,
	now = new Date()
): Promise<{ recorded: number }> {
	const input = body as Record<string, unknown> | null;
	if (!input || !validToken(input.token) || !Array.isArray(input.items) || input.items.length === 0 || input.items.length > MAX_BATCH) {
		throw new DailyRequestError(400, 'The unlock payload is invalid.');
	}
	const unique: string[] = [];
	const seen = new Set<string>();
	for (const raw of input.items) {
		if (typeof raw !== 'string' || !VALID_ITEMS.has(raw)) {
			throw new DailyRequestError(400, 'The unlock payload contains an unknown cosmetic.');
		}
		if (!seen.has(raw)) {
			seen.add(raw);
			unique.push(raw);
		}
	}
	const db = await database(bindings as DailyBindings);
	const device = await deviceHash(input.token);
	const stamp = now.toISOString();
	await db.batch(unique.map(itemId =>
		db.prepare('INSERT INTO shop_unlocks (device, item_id, cost, unlocked_at) VALUES (?, ?, ?, ?) ON CONFLICT (device, item_id) DO NOTHING')
			.bind(device, itemId, costOf(itemId), stamp)
	));
	return { recorded: unique.length };
}

export function shopTelemetryError(error: unknown): Response {
	if (error instanceof DailyRequestError) {
		return json({ message: error.message }, { status: error.status, headers: { 'cache-control': 'no-store' } });
	}
	return json({ message: 'Shop telemetry is unavailable.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
}
