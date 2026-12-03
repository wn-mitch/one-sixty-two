import type { Db, Row } from '../storage/sql.ts';
import { appHost } from './host.ts';

/** Completed own seasons before the iOS app asks for an App Store rating. */
export const REVIEW_AFTER_SEASONS = 3;
export const REVIEW_ASKED_KEY = '162-zero:review:asked';

type ReviewHandler = { postMessage(message: { action: 'review' }): Promise<unknown> };

/**
 * Asks once, inside the iOS app, for an App Store rating after the device's third completed season. The
 * system decides whether its rating sheet actually shows (it limits how often), so the ask is remembered
 * either way. The website has no store to rate in and never asks.
 */
export async function askForReviewAfterSeason(db: Db): Promise<void> {
	if (appHost() !== 'ios-app') return;
	const store = (window as unknown as { webkit?: { messageHandlers?: { store?: ReviewHandler } } }).webkit?.messageHandlers?.store;
	if (!store) return;
	try { if (localStorage.getItem(REVIEW_ASKED_KEY)) return; } catch { return; }
	const [{ seasons }] = await db.all<Row & { seasons: number }>("SELECT COUNT(*) AS seasons FROM shop_completions WHERE key LIKE 'classic:%'");
	if (seasons < REVIEW_AFTER_SEASONS) return;
	// Remembered only once the app takes the request: an older build without the handler rejects it, and asks after updating.
	await store.postMessage({ action: 'review' });
	try { localStorage.setItem(REVIEW_ASKED_KEY, new Date().toISOString()); } catch { /* it may ask again next season */ }
}
