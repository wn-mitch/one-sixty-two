import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';
import {
	readSharePublication,
	ShareIncompatibleError,
	ShareNotFoundError,
	ShareUnavailableError
} from '#lib/server/share-images.ts';
import { sitePreviewImage } from '#lib/share/site-preview.ts';
import { article } from '#lib/article.ts';
import { dailyKind, type DailyKind } from '#lib/game/daily.ts';
import { loadCurrentDataVersion, loadReplay } from '#lib/server/replays.ts';

/** Which daily run the challenger played, if any; a replay that no longer loads answers with Classic. */
async function challengeDailyKind(replayId: string): Promise<DailyKind | null> {
	try { return dailyKind(await loadReplay(env.REPLAYS, replayId, await loadCurrentDataVersion(env.ASSETS))); }
	catch { return null; }
}

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const replayId = params.id ?? '';
	const canonical = new URL(`/c/${encodeURIComponent(replayId)}`, env.PUBLIC_ORIGIN).href;
	const generic = {
		replayId,
		record: null,
		daily: null as DailyKind | null,
		title: 'Challenge | 162-0',
		description: 'Draft a historical roster, play 162 games, then take on this club in a best-of-five.',
		canonical,
		// Unpublished or unreadable seasons fall back to the site preview.
		image: sitePreviewImage(env.PUBLIC_ORIGIN),
		poster: null
	};
	try {
		const publication = await readSharePublication(env, replayId);
		if (!publication) return generic;
		const { wins, losses } = publication.record;
		return {
			replayId: publication.replayId,
			record: { wins, losses },
			daily: await challengeDailyKind(publication.replayId),
			title: `Beat ${wins}-${losses} | 162-0`,
			description: `Draft your own club, play 162 games, then take on this ${wins}-${losses} club in a best-of-five.`,
			canonical,
			image: {
				url: new URL(publication.images.og.url, env.PUBLIC_ORIGIN).href,
				width: publication.images.og.width,
				height: publication.images.og.height,
				type: 'image/png',
				alt: `162-0 preview of ${article(wins)} ${wins}-${losses} season, with the roster's best cards`
			},
			// The challenge card itself shows the season's portrait field image; unfurls use the landscape preview above.
			poster: {
				url: new URL(publication.images.field.url, env.PUBLIC_ORIGIN).href,
				width: publication.images.field.width,
				height: publication.images.field.height,
				alt: `162-0 share card for ${article(wins)} ${wins}-${losses} season`
			}
		};
	} catch (caught) {
		if (caught instanceof ShareNotFoundError || caught instanceof ShareIncompatibleError || caught instanceof ShareUnavailableError) return generic;
		throw caught;
	}
};
