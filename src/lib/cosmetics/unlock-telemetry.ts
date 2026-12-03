import { COSMETICS } from './catalogue.ts';
import { deviceToken } from '../game/standings.ts';
import { deviceDb } from '../storage/db.ts';

const STORAGE_KEY = '162-0:shop-unlocks-synced';
const KNOWN_ITEMS = new Set(COSMETICS.map(item => item.id));
const inFlight = new Set<string>();

function readSynced(): Set<string> {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return new Set();
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === 'string')) : new Set();
	} catch {
		return new Set();
	}
}

function writeSynced(items: Set<string>): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify([...items].sort()));
	} catch {
		// Private browsing or full storage should never block gameplay.
	}
}

/**
 * Best-effort sync of locally owned cosmetic ids to `/api/shop/unlocks`.
 * Sends only items not yet reported from this browser, so existing players backfill once
 * and new purchases report immediately without affecting offline play.
 */
export async function syncShopUnlocks(owned: readonly string[], fetchImpl: typeof fetch = fetch): Promise<void> {
	if (owned.length === 0 || typeof window === 'undefined') return;
	const synced = readSynced();
	const pending = owned.filter(id => KNOWN_ITEMS.has(id) && !synced.has(id) && !inFlight.has(id));
	if (pending.length === 0) return;
	for (const id of pending) inFlight.add(id);
	try {
		const { db } = await deviceDb();
		const token = await deviceToken(db);
		const response = await fetchImpl('/api/shop/unlocks', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ token, items: pending }),
			keepalive: true
		});
		if (response.ok) {
			const next = readSynced();
			for (const id of pending) next.add(id);
			writeSynced(next);
		}
	} catch {
		// Offline or transient network error; retried on the next shop refresh.
	} finally {
		for (const id of pending) inFlight.delete(id);
	}
}
