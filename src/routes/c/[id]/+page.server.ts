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
import { theme as themeOf } from '#lib/game/themes.ts';
import { loadCurrentDataVersion, loadReplay } from '#lib/server/replays.ts';

/** Which daily run (and event theme, if any) the challenger played; a replay that no longer loads answers with Classic. */
async function challengeRunInfo(replayId: string): Promise<{ daily: DailyKind | null; themeName: string | null }> {
	try {
		const replay = await loadReplay(env.REPLAYS, replayId, await loadCurrentDataVersion(env.ASSETS));
		return { daily: dailyKind(replay), themeName: replay.theme ? themeOf(replay.theme).name : null };
	} catch {
		return { daily: null, themeName: null };
	}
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
		const { daily, themeName } = await challengeRunInfo(publication.replayId);
		return {
			replayId: publication.replayId,
			record: { wins, losses },
			daily,
			title: themeName ? `Beat ${wins}-${losses} · ${themeName} event | 162-0` : `Beat ${wins}-${losses} | 162-0`,
			description: themeName
				? `Today’s ${themeName} event: draft your own club, play 162 games, then take on this ${wins}-${losses} club in a best-of-five.`
				: `Draft your own club, play 162 games, then take on this ${wins}-${losses} club in a best-of-five.`,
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
