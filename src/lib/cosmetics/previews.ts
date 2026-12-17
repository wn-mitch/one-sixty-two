import { finishFor, type Finish } from '../cards/finish.ts';
import { createCardViewModel, type CardMediaStatus, type CardViewModel } from '../cards/view-model.ts';
import { loadChunk } from '../game/data.ts';
import { CURRENT_REPLAY_SCHEMA_VERSION, DEFENSE_METHOD_VERSION, HITTER_SLOTS, MODEL_VERSION, RULES_VERSION, SLOTS, STARTER_SLOTS, VALUATION_VERSION, type Candidate, type Manifest, type RosterSlot, type Slot } from '../game/types.ts';
import { stadiumForShare } from '../share/model.ts';
import type { ShareRenderModel } from '../share/types.ts';
import type { MediaManifest } from '../media/types.ts';
import type { WarRankings } from '../rankings/types.ts';

/** One authentic hitter per era, already in the selected tier. Previewing never promotes a card. */
export async function previewCards(tier: Finish, manifest: Manifest, rankings: WarRankings, media: MediaManifest | null, mediaStatus: CardMediaStatus): Promise<CardViewModel[]> {
	const samples = new Map<number, { candidate: Candidate; slot: RosterSlot; war: number }>();
	for (const candidate of manifest.candidates) {
		const slot = candidate.eligibleSlots.find(value => (HITTER_SLOTS as readonly string[]).includes(value));
		const ranking = rankings.seasons[candidate.seasonId];
		if (!slot || !ranking || finishFor('hitter', ranking.battingWAR162, ranking.pitchingWAR162, rankings.finishCuts) !== tier) continue;
		const war = Math.max(ranking.battingWAR162 ?? -Infinity, ranking.pitchingWAR162 ?? -Infinity);
		const previous = samples.get(candidate.decade);
		if (!previous || war > previous.war) samples.set(candidate.decade, { candidate, slot, war });
	}
	return Promise.all([...samples.values()].sort((a, b) => b.candidate.decade - a.candidate.decade).map(async ({ candidate, slot }) => {
		const profiles = await loadChunk(manifest, candidate);
		const profile = profiles.find(value => value.seasonId === candidate.seasonId);
		if (!profile) throw new Error('The preview card is missing from the current dataset.');
		return createCardViewModel({ profile, slot, manifest, rankings, media, mediaStatus });
	}));
}

/**
 * The era's best hitters already in the tier, one per player, for showing how a random finish spreads across an
 * era's cards. Previewing never promotes a card.
 */
export async function previewEraSpread(tier: Finish, decade: number, count: number, manifest: Manifest, rankings: WarRankings, media: MediaManifest | null, mediaStatus: CardMediaStatus): Promise<CardViewModel[]> {
	const picks: { candidate: Candidate; slot: RosterSlot; war: number }[] = [];
	for (const candidate of manifest.candidates) {
		if (candidate.decade !== decade) continue;
		const slot = candidate.eligibleSlots.find(value => (HITTER_SLOTS as readonly string[]).includes(value));
		const ranking = rankings.seasons[candidate.seasonId];
		if (!slot || !ranking || finishFor('hitter', ranking.battingWAR162, ranking.pitchingWAR162, rankings.finishCuts) !== tier) continue;
		picks.push({ candidate, slot, war: Math.max(ranking.battingWAR162 ?? -Infinity, ranking.pitchingWAR162 ?? -Infinity) });
	}
	const players = new Set<string>();
	const chosen = picks.sort((a, b) => b.war - a.war).filter(({ candidate }) => !players.has(candidate.playerId) && !!players.add(candidate.playerId)).slice(0, count);
	return Promise.all(chosen.map(async ({ candidate, slot }) => {
		const profile = (await loadChunk(manifest, candidate)).find(value => value.seasonId === candidate.seasonId);
		if (!profile) throw new Error('The preview card is missing from the current dataset.');
		return createCardViewModel({ profile, slot, manifest, rankings, media, mediaStatus });
	}));
}

/**
 * A sample season for previewing share styles: the best-ranked real card for each slot, one per player and
 * franchise, with a made-up record. It is drawn in the Shop only; nothing publishes it.
 */
export async function previewShareModel(manifest: Manifest, rankings: WarRankings, media: MediaManifest | null): Promise<Omit<ShareRenderModel, 'style'>> {
	const hitters = HITTER_SLOTS as readonly Slot[];
	const war = (candidate: Candidate, slot: Slot) => {
		const ranking = rankings.seasons[candidate.seasonId];
		return (hitters.includes(slot) ? ranking?.battingWAR162 : ranking?.pitchingWAR162) ?? -Infinity;
	};
	const players = new Set<string>();
	const franchises = new Set<string>();
	const roster = SLOTS.map(slot => {
		let best: Candidate | null = null;
		for (const candidate of manifest.candidates) {
			if (!candidate.eligibleSlots.includes(slot) || players.has(candidate.playerId) || franchises.has(candidate.franchiseId)) continue;
			if (!best || war(candidate, slot) > war(best, slot)) best = candidate;
		}
		if (!best) throw new Error('The preview roster could not be filled from the current dataset.');
		players.add(best.playerId);
		franchises.add(best.franchiseId);
		return { slot, candidate: best };
	});
	const stadium = manifest.stadiums[0];
	if (!stadium) throw new Error('The preview park is missing from the current dataset.');
	const cards = await Promise.all(roster.map(async ({ slot, candidate }, index) => {
		const profile = (await loadChunk(manifest, candidate)).find(value => value.seasonId === candidate.seasonId);
		if (!profile) throw new Error('The preview card is missing from the current dataset.');
		const value = war(candidate, slot);
		return {
			seasonId: candidate.seasonId, slot, pickNumber: index + 1, war: Number.isFinite(value) ? value : null,
			card: createCardViewModel({ profile, slot, manifest, rankings, media, mediaStatus: media ? 'ready' : 'unavailable' })
		};
	}));
	return {
		schemaVersion: 2,
		replaySchemaVersion: CURRENT_REPLAY_SCHEMA_VERSION,
		modelVersion: MODEL_VERSION,
		rulesVersion: RULES_VERSION,
		dataVersion: manifest.dataVersion,
		defenseMethodVersion: DEFENSE_METHOD_VERSION,
		valuationVersion: VALUATION_VERSION,
		homeStadium: stadiumForShare(stadium, media),
		mediaVersion: media?.version ?? null,
		rankingVersion: rankings.rankingVersion,
		record: { wins: 131, losses: 31, firstLoss: 9, longestWinningStreak: 17, runsFor: 1042, runsAgainst: 588 },
		cards,
		battingOrder: cards.filter(entry => hitters.includes(entry.slot)).map(entry => entry.seasonId),
		starterOrder: cards.filter(entry => (STARTER_SLOTS as readonly Slot[]).includes(entry.slot)).map(entry => entry.seasonId)
	};
}
