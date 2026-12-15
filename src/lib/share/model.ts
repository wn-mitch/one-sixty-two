import { createCardViewModel } from '../cards/view-model.ts';
import { draftRules } from '../game/rules.ts';
import { theme as themeOf } from '../game/themes.ts';
import { CURRENT_REPLAY_SCHEMA_VERSION, DEFENSE_METHOD_VERSION, HITTER_SLOTS, MODEL_VERSION, RELIEF_SLOTS, RULES_VERSION, SLOTS, STARTER_SLOTS, VALUATION_VERSION } from '../game/types.ts';
import { ENVIRONMENT_VERSION, GEOMETRY_VERSION } from '../sim/park-types.ts';
import type { Candidate, Draft, Manifest, Profile, Slot } from '../game/types.ts';
import type { MediaManifest } from '../media/types.ts';
import { venuePhoto } from '../media/venue.ts';
import type { WarRankings } from '../rankings/types.ts';
import type { ScoutingLabel } from '../game/scouting.ts';
import type { SeasonResult } from '../sim/types.ts';
import { validateProfile } from '../sim/validation.ts';
import type { ShareStyle } from './style.ts';
import type { ShareFormat, ShareRecord, ShareRenderModel, ShareStadium } from './types.ts';

export interface CreateShareRenderModelInput {
	draft: Draft;
	result: SeasonResult;
	profiles: readonly Profile[];
	manifest: Manifest;
	media: MediaManifest | null;
	rankings: WarRankings | null;
	/** The draft's scouting label from `scoutingReport`, when card values and rankings have loaded. */
	scouting?: ScoutingLabel | null;
	/** The device's share style from `resolveShareStyle`; only the player's own seasons wear one. */
	style?: ShareStyle | null;
}


function requireInteger(value: number, label: string, minimum = 0): number {
	if (!Number.isSafeInteger(value) || value < minimum) throw new Error(`Invalid share ${label}`);
	return value;
}

function validateRecord(result: SeasonResult): ShareRecord {
	const wins = requireInteger(result.wins, 'wins');
	const losses = requireInteger(result.losses, 'losses');
	if (wins + losses !== 162 || result.games.length !== 162) throw new Error('Share result must contain a complete 162-game season');
	const firstLoss = result.firstLoss;
	if (firstLoss !== null) {
		requireInteger(firstLoss, 'first loss', 1);
		if (losses === 0 || firstLoss > 162) throw new Error('Invalid share first loss');
	} else if (losses !== 0) {
		throw new Error('A season with losses must identify its first loss');
	}
	const longestWinningStreak = requireInteger(result.longestWinningStreak, 'winning streak');
	if (longestWinningStreak > wins) throw new Error('Invalid share winning streak');
	const runsFor = requireInteger(result.runsFor, 'runs for');
	const runsAgainst = requireInteger(result.runsAgainst, 'runs against');
	return { wins, losses, firstLoss, longestWinningStreak, runsFor, runsAgainst };
}

function validateProfileCounts(profile: Profile): void {
	if (!Number.isSafeInteger(profile.year) || !Number.isSafeInteger(profile.teamGames) || profile.teamGames <= 0) {
		throw new Error('Share profile contains an invalid season count');
	}
	for (const counts of [
		profile.batting,
		profile.pitching,
		...Object.values(profile.fielding),
		profile.appearances
	]) {
		if (!counts) continue;
		for (const value of Object.values(counts)) {
			if (!Number.isSafeInteger(value) || value < 0) throw new Error('Share profile contains an invalid statistical count');
		}
	}
}

interface ValidatedShareDraft {
	bySlot: Map<Slot, Draft['picks'][number]>;
	candidates: Map<string, Candidate>;
}

function validateDraftShape(draft: Draft, manifest: Manifest): ValidatedShareDraft {
	if (manifest.schemaVersion !== 1 || !manifest.dataVersion ||
		draft.schemaVersion !== CURRENT_REPLAY_SCHEMA_VERSION || draft.modelVersion !== MODEL_VERSION ||
		draft.rulesVersion !== RULES_VERSION || draft.dataVersion !== manifest.dataVersion) {
		throw new Error('Share draft is incompatible with the current dataset');
	}
	if (draft.picks.length !== SLOTS.length) throw new Error(`Share roster must contain all ${SLOTS.length} slots`);
	const bySlot = new Map<Slot, Draft['picks'][number]>();
	const bySeason = new Map<string, Draft['picks'][number]>();
	for (const pick of draft.picks) {
		if (!SLOTS.includes(pick.slot) || bySlot.has(pick.slot)) throw new Error('Share roster contains an invalid or duplicate slot');
		if (!pick.seasonId || bySeason.has(pick.seasonId)) throw new Error('Share roster contains a duplicate season identity');
		bySlot.set(pick.slot, pick);
		bySeason.set(pick.seasonId, pick);
	}
	const candidates = new Map<string, Candidate>();
	for (const candidate of manifest.candidates) {
		if (!bySeason.has(candidate.seasonId)) continue;
		if (candidates.has(candidate.seasonId)) throw new Error('Canonical manifest contains a duplicate share identity');
		candidates.set(candidate.seasonId, candidate);
	}
	const { unique } = draftRules(draft.schemaVersion, draft.theme);
	const playerIds = new Set<string>();
	const groups = new Set<string>();
	for (const pick of draft.picks) {
		const candidate = candidates.get(pick.seasonId);
		if (!candidate || candidate.franchiseId !== pick.franchiseId || candidate.decade !== pick.decade ||
			!candidate.eligibleSlots.includes(pick.slot)) {
			throw new Error('Share roster pick does not match the canonical manifest');
		}
		const group = unique === 'pack' ? `${candidate.franchiseId}-${candidate.decade}` : candidate.franchiseId;
		if (playerIds.has(candidate.playerId) || (unique !== 'player' && groups.has(group))) {
			throw new Error('Share roster violates unique player or franchise rules');
		}
		playerIds.add(candidate.playerId);
		if (unique !== 'player') groups.add(group);
	}
	const expectedHitters = new Set(HITTER_SLOTS.map(slot => bySlot.get(slot)!.seasonId));
	const expectedStarters = new Set(STARTER_SLOTS.map(slot => bySlot.get(slot)!.seasonId));
	if (draft.currentRoll !== null || draft.battingOrder.length !== HITTER_SLOTS.length ||
		new Set(draft.battingOrder).size !== expectedHitters.size ||
		draft.battingOrder.some(seasonId => !expectedHitters.has(seasonId)) ||
		draft.starterOrder.length !== STARTER_SLOTS.length ||
		new Set(draft.starterOrder).size !== expectedStarters.size ||
		draft.starterOrder.some(seasonId => !expectedStarters.has(seasonId))) {
		throw new Error('Share draft contains an invalid lineup order');
	}
	return { bySlot, candidates };
}

function validateProfiles(
	profiles: readonly Profile[],
	draft: ValidatedShareDraft
): Map<string, Profile> {
	if (profiles.length !== SLOTS.length) throw new Error(`Share roster must provide exactly ${SLOTS.length} profiles`);
	const bySeason = new Map<string, Profile>();
	for (const profile of profiles) {
		validateProfile(profile);
		validateProfileCounts(profile);
		if (bySeason.has(profile.seasonId)) throw new Error('Share roster contains a duplicate profile identity');
		bySeason.set(profile.seasonId, profile);
	}
	for (const slot of SLOTS) {
		const pick = draft.bySlot.get(slot);
		const profile = pick && bySeason.get(pick.seasonId);
		const candidate = pick && draft.candidates.get(pick.seasonId);
		if (!pick || !profile || !candidate || profile.playerId !== candidate.playerId ||
			profile.franchiseId !== candidate.franchiseId ||
			Math.floor(profile.year / 10) * 10 !== candidate.decade ||
			profile.eligibleSlots.length !== candidate.eligibleSlots.length ||
			profile.eligibleSlots.some((eligible, index) => eligible !== candidate.eligibleSlots[index])) {
			throw new Error(`Share roster profile does not match slot ${slot}`);
		}
	}
	return bySeason;
}

function shareStadium(draft: Draft, manifest: Manifest, media: MediaManifest | null | undefined): ShareStadium {
	const summary = manifest.stadiums.find(item => item.ref.id === draft.homeStadium?.id && item.ref.version === draft.homeStadium?.version);
	if (!summary) throw new Error('Share stadium does not match the current dataset');
	return stadiumForShare(summary, media);
}

/** A park as the share image draws it. */
export function stadiumForShare(summary: Manifest['stadiums'][number], media: MediaManifest | null | undefined): ShareStadium {
	const photo = venuePhoto(media, summary.franchiseId);
	return {
		id: summary.ref.id,
		version: summary.ref.version,
		name: summary.name,
		geometryVersion: GEOMETRY_VERSION,
		environmentVersion: ENVIRONMENT_VERSION,
		franchiseId: summary.franchiseId,
		outline: summary.outline.map(([x, y]) => [x, y] as [number, number]),
		dimensions: summary.dimensions.map(({ bearingDeg, distanceFt }) => ({ bearingDeg, distanceFt })),
		color: media?.teams[summary.franchiseId]?.color ?? null,
		photo: photo ? { url: photo.url, width: photo.width, height: photo.height } : null
	};
}

/** Every image the season's share artwork draws, known as soon as the roster is final, so it can be decoded before the season is played. */
export function shareImageUrls(input: Omit<CreateShareRenderModelInput, 'result'>): string[] {
	const { draft, manifest, media, rankings } = input;
	const profiles = new Map(input.profiles.map(profile => [profile.seasonId, profile]));
	const urls: string[] = [];
	for (const pick of draft.picks) {
		const profile = profiles.get(pick.seasonId);
		if (!profile) continue;
		const card = createCardViewModel({ profile, slot: pick.slot, manifest, media, rankings, mediaStatus: media ? 'ready' : 'unavailable' });
		for (const url of [card.photo, card.logo]) if (url) urls.push(url);
	}
	const stadium = manifest.stadiums.find(item => item.ref.id === draft.homeStadium?.id && item.ref.version === draft.homeStadium?.version);
	const photo = stadium ? venuePhoto(media, stadium.franchiseId) : null;
	if (photo) urls.push(photo.url);
	if (input.style?.theme?.logo) urls.push(input.style.theme.logo);
	return urls;
}

/** The season's WAR/162 in the slot's role: batting for hitters, pitching for the staff. */
function roleWar(rankings: WarRankings | null, seasonId: string, slot: Slot): number | null {
	const ranking = rankings?.seasons[seasonId];
	const value = (HITTER_SLOTS as readonly Slot[]).includes(slot) ? ranking?.battingWAR162 : ranking?.pitchingWAR162;
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Build the sole render model used by local previews and trusted captures. */
export function createShareRenderModel(input: CreateShareRenderModelInput): ShareRenderModel {
	const { draft, result, manifest, media, rankings } = input;
	if (result.modelVersion !== draft.modelVersion || result.rulesVersion !== draft.rulesVersion || result.dataVersion !== draft.dataVersion || result.seed !== draft.seed ||
		result.defenseMethodVersion !== DEFENSE_METHOD_VERSION || result.valuationVersion !== VALUATION_VERSION ||
		!draft.homeStadium || result.homeStadium.id !== draft.homeStadium.id || result.homeStadium.version !== draft.homeStadium.version) {
		throw new Error('Share result does not match the drafted season');
	}
	const homeStadium = shareStadium(draft, manifest, media);
	const record = validateRecord(result);
	const picks = validateDraftShape(draft, manifest);
	const profiles = validateProfiles(input.profiles, picks);
	if (media && ((media.schemaVersion !== 2 && media.schemaVersion !== 3) || !media.version.trim() || media.dataVersion !== draft.dataVersion)) {
		throw new Error('Share media does not match the drafted dataset');
	}
	if (rankings && (rankings.schemaVersion !== 1 || !rankings.rankingVersion.trim() || rankings.dataVersion !== draft.dataVersion)) {
		throw new Error('Share rankings do not match the drafted dataset');
	}

	const pickNumbers = new Map(draft.picks.map((pick, index) => [pick.seasonId, index + 1]));
	const cards = SLOTS.map(slot => {
		const pick = picks.bySlot.get(slot)!;
		const profile = profiles.get(pick.seasonId)!;
		return {
			seasonId: profile.seasonId,
			slot,
			pickNumber: pickNumbers.get(pick.seasonId)!,
			war: roleWar(rankings, profile.seasonId, slot),
			card: createCardViewModel({ profile, slot, manifest, media, rankings, mediaStatus: media ? 'ready' : 'unavailable' })
		};
	});

	return {
		schemaVersion: 2,
		replaySchemaVersion: draft.schemaVersion,
		modelVersion: result.modelVersion,
		rulesVersion: result.rulesVersion,
		dataVersion: result.dataVersion,
		defenseMethodVersion: result.defenseMethodVersion,
		valuationVersion: result.valuationVersion,
		homeStadium,
		mediaVersion: media?.version ?? null,
		rankingVersion: rankings?.rankingVersion ?? null,
		record,
		cards,
		battingOrder: [...draft.battingOrder],
		starterOrder: [...draft.starterOrder],
		...(draft.daily === undefined ? {} : { daily: draft.daily }),
		...(draft.theme === undefined ? {} : { theme: draft.theme }),
		...(input.scouting ? { scouting: input.scouting } : {}),
		...(input.style ? { style: input.style } : {})
	};
}

/**
 * Alt text for a share image, for players to paste where they post it: the record, home park,
 * layout, and every card in the order the artwork reads (batting order, rotation, bullpen).
 */
export function shareAltText(model: ShareRenderModel, format: ShareFormat): string {
	const bySeason = new Map(model.cards.map(entry => [entry.seasonId, entry]));
	const player = (seasonId: string): string => {
		const entry = bySeason.get(seasonId);
		return entry ? `${entry.card.full} (${entry.card.year})` : '';
	};
	const lineup = model.battingOrder.map((seasonId, index) => `${index + 1}. ${bySeason.get(seasonId)?.slot ?? ''} ${player(seasonId)}`.trim());
	const rotation = model.starterOrder.map(player).filter(Boolean);
	const bullpen = model.cards.filter(entry => entry.slot === 'CL' || (RELIEF_SLOTS as readonly Slot[]).includes(entry.slot)).map(entry => `${entry.slot} ${player(entry.seasonId)}`);
	const { wins, losses } = model.record;
	const layout = format === 'field' ? `The roster stands on the field at ${model.homeStadium.name}.` : `The roster's ${model.cards.length} cards are laid out in a grid.`;
	return [
		`162-0 share image for a ${wins}–${losses} season${model.daily ? model.theme ? ` in the ${model.daily} ${themeOf(model.theme).name} event` : ` in the ${model.daily} daily` : ''}, home park ${model.homeStadium.name}.`,
		layout,
		`Batting order: ${lineup.join(', ')}.`,
		rotation.length ? `Rotation: ${rotation.join(', ')}.` : '',
		bullpen.length ? `Bullpen: ${bullpen.join(', ')}.` : ''
	].filter(Boolean).join(' ');
}
