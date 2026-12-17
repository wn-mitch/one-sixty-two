import type { Db, Row } from '../storage/sql.ts';
import { appHost } from './host.ts';

/** Completed own seasons before the iOS app first asks for an App Store rating. */
export const REVIEW_AFTER_SEASONS = 3;
/** Days between two asks, so the season and Ball Knower moments never land back to back. */
export const REVIEW_SPACING_DAYS = 7;
export const REVIEW_STATE_KEY = '162-zero:review:v2';
/** The App Store's rating page for 162-0 (app id 6823739596); the iOS app opens it in the App Store. */
export const REVIEW_URL = 'https://apps.apple.com/app/id6823739596?action=write-review';

/** The moments worth asking at: the third finished season, and the first daily counted on the Ball Knower board. */
export type ReviewMoment = 'seasons' | 'ball-knower';
/** When each moment asked, and when the player said they rated the game or went to rate it. */
type ReviewState = Partial<Record<ReviewMoment | 'reviewed', string>>;

function readState(): ReviewState | null {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(REVIEW_STATE_KEY) ?? '{}');
		return saved && typeof saved === 'object' ? saved as ReviewState : {};
	} catch { return null; }
}

function writeState(state: ReviewState): void {
	try { localStorage.setItem(REVIEW_STATE_KEY, JSON.stringify(state)); } catch { /* it may ask again */ }
}

/**
 * The rating request, inside the iOS app only: the website has no store to rate in and never asks. Each moment
 * asks once, at least `REVIEW_SPACING_DAYS` after the other, until the player rates the game or says they
 * already have. A player already past a moment is asked the next time it comes round.
 */
class ReviewPrompt {
	/** The moment being asked about while the prompt is open. */
	moment = $state<ReviewMoment | null>(null);

	offer(moment: ReviewMoment, now = new Date()): void {
		if (this.moment || appHost() !== 'ios-app') return;
		const state = readState();
		if (!state || state.reviewed || state[moment]) return;
		const recent = now.getTime() - REVIEW_SPACING_DAYS * 86_400_000;
		if ([state.seasons, state['ball-knower']].some(asked => asked && Date.parse(asked) > recent)) return;
		writeState({ ...state, [moment]: now.toISOString() });
		this.moment = moment;
	}

	/** Not now: this moment is spent, the other may still ask. */
	later(): void {
		this.moment = null;
	}

	/** The player went to rate the game, or says they already did: never ask again. */
	reviewed(now = new Date()): void {
		const state = readState();
		if (state) writeState({ ...state, reviewed: now.toISOString() });
		this.moment = null;
	}
}

export const reviewPrompt = new ReviewPrompt();

/** Offers the season ask once the device has finished enough of its own seasons. */
export async function offerReviewAfterSeason(db: Db): Promise<void> {
	if (appHost() !== 'ios-app') return;
	const [{ seasons }] = await db.all<Row & { seasons: number }>("SELECT COUNT(*) AS seasons FROM shop_completions WHERE key LIKE 'classic:%'");
	if (seasons >= REVIEW_AFTER_SEASONS) reviewPrompt.offer('seasons');
}
