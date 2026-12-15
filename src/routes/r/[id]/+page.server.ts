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
import { theme as themeOf } from '#lib/game/themes.ts';
import { loadCurrentDataVersion, loadReplay } from '#lib/server/replays.ts';

async function replayThemeName(replayId: string): Promise<string | null> {
	try {
		const replay = await loadReplay(env.REPLAYS, replayId, await loadCurrentDataVersion(env.ASSETS));
		return replay.theme ? themeOf(replay.theme).name : null;
	} catch {
		return null;
	}
}

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const replayId = params.id ?? '';
	const canonical = new URL(`/r/${encodeURIComponent(replayId)}`, env.PUBLIC_ORIGIN).href;
	const generic = {
		title: 'Shared roster | 162-0',
		description: 'Open this shared 162-0 roster and replay its 162-game season.',
		canonical,
		// Unpublished or unreadable seasons fall back to the site preview.
		image: sitePreviewImage(env.PUBLIC_ORIGIN)
	};
	try {
		const publication = await readSharePublication(env, replayId);
		if (!publication) return generic;
		const { wins, losses, firstLoss, longestWinningStreak } = publication.record;
		const themeName = await replayThemeName(publication.replayId);
		const streakGames = `${longestWinningStreak} ${longestWinningStreak === 1 ? 'game' : 'games'}`;
		const resultSummary = firstLoss === null ? 'No losses.' : `First loss: Game ${firstLoss}.`;
		return {
			title: themeName ? `${wins}-${losses} · ${themeName} event | 162-0` : `${wins}-${losses} season | 162-0`,
			description: `${themeName ? `${themeName} event. ` : ''}${resultSummary} Longest winning streak: ${streakGames}. Can you beat ${wins}-${losses}?`,
			canonical: new URL(publication.replayUrl, env.PUBLIC_ORIGIN).href,
			image: {
				url: new URL(publication.images.og.url, env.PUBLIC_ORIGIN).href,
				width: publication.images.og.width,
				height: publication.images.og.height,
				type: 'image/png',
				alt: `162-0 preview of ${article(wins)} ${wins}-${losses} season, with the roster's best cards`
			}
		};
	} catch (caught) {
		if (caught instanceof ShareNotFoundError || caught instanceof ShareIncompatibleError || caught instanceof ShareUnavailableError) return generic;
		throw caught;
	}
};
