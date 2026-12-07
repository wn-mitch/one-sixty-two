import { loadDraftCards } from '../draft/load.ts';
import type { WarRankings } from '../rankings/types.ts';
import { pickOffers } from './draft.ts';
import { compareId, HITTER_SLOTS, type Candidate, type Manifest, type Replay, type Slot } from './types.ts';

export type ScoutingLabel = 'Talent scout' | 'Off the board' | 'By the book' | 'Sharp eye';

export interface ScoutingFind {
	pickNumber: number;
	seasonId: string;
	slot: Slot;
	/** Runs gained over the obvious WAR/162 pick when this beat chalk (`> 0`), or 0 for a top-pack-margin pick. */
	edge: number;
	/** Margin in runs above the 2nd-best option in that pack (0 when only one candidate was offered). */
	margin: number;
	/** Modeled runs above replacement for this pick. */
	valueRuns: number;
}

export interface ScoutingMiss {
	pickNumber: number;
	takenSeasonId: string;
	bestSeasonId: string;
	slot: Slot;
	left: number;
}

export interface ExtraPackBlunder {
	pickNumber: number;
	takenSeasonId: string;
	passedSeasonId: string;
	slot: Slot;
	cost: number;
}

export type EfficiencyPhrase = 'Front office' | 'Sharp eye' | 'Solid scouting' | 'Left value' | 'Off the board';

export interface ScoutingReport {
	/** Picks that took the card the list showed first. */
	chalk: number;
	/** Summed `valueRuns` gained, or lost when negative, against the list's first card at every pick. */
	edge: number;
	/** Share (0–100) of the offered packs' best positional VORP captured across all 16 picks. */
	efficiency: number;
	/** Simple human-readable scouting skill summary calibrated around average draft efficiency (~93%). */
	phrase: EfficiencyPhrase;
	/** Total modeled runs above replacement left on the table across all 16 picks. */
	leftOnTable: number;
	/** Picks that captured the highest positional VORP available in that pack's slot. */
	nailed: number;
	/** Biggest positive pick over the pack's top WAR/162 card (when >= 4 runs). */
	bestFind: ScoutingFind | null;
	/** Biggest VORP miss in an offered pack (when >= 6 runs left on the table). */
	biggestMiss: ScoutingMiss | null;
	/** Worst extra-pack blunder: spent an extra pack and still passed up a >=10-run better card already on the table. */
	extraPackBlunder: ExtraPackBlunder | null;
	label: ScoutingLabel;
}

export function efficiencyPhrase(efficiency: number): EfficiencyPhrase {
	if (efficiency >= 98) return 'Front office';
	if (efficiency >= 95) return 'Sharp eye';
	if (efficiency >= 91) return 'Solid scouting';
	if (efficiency >= 86) return 'Left value';
	return 'Off the board';
}

/**
 * Bands from native calibration drafts (`just draft-spread random,best,vorp,packs,chalk 1 1000`).
 * A talent scout gains at least the 25th-percentile edge of drafting by runs above replacement
 * (+44 runs, about two wins); off the board loses as much, which every random draft and almost no
 * draft by OPS or ERA does; by the book takes the list's first card at least as often as the
 * busiest tenth of runs-above-replacement drafts (12 of 16). Refit when card values, rankings or
 * draft rules change.
 */
export const SCOUTING_BANDS = { scoutEdge: 44, offEdge: -44, bookChalk: 12 } as const;

/** The first matching band sets the label. */
export function scoutingLabel(chalk: number, edge: number): ScoutingLabel {
	if (edge >= SCOUTING_BANDS.scoutEdge) return 'Talent scout';
	if (edge <= SCOUTING_BANDS.offEdge) return 'Off the board';
	if (chalk >= SCOUTING_BANDS.bookChalk) return 'By the book';
	return 'Sharp eye';
}

/** The card the candidate list's default WAR/162 order shows first for `slot`: unranked cards last, ties to the lower season id. */
export function obviousCard(offered: readonly Candidate[], slot: Slot, rankings: WarRankings): Candidate {
	const key = (HITTER_SLOTS as readonly Slot[]).includes(slot) ? 'battingWAR162' : 'pitchingWAR162';
	const war = (candidate: Candidate) => rankings.seasons[candidate.seasonId]?.[key] ?? null;
	return offered.reduce((top, candidate) => {
		const [value, best] = [war(candidate), war(top)];
		if (value !== null && best !== null) return value > best || (value === best && compareId(candidate.seasonId, top.seasonId) < 0) ? candidate : top;
		if (value !== best) return value === null ? top : candidate;
		return compareId(candidate.seasonId, top.seasonId) < 0 ? candidate : top;
	});
}

/** The scouting grade of a complete replay; `values` holds every draftable card's `valueRuns`. */
export function scoutingReport(replay: Replay, manifest: Manifest, values: ReadonlyMap<string, number>, rankings: WarRankings): ScoutingReport {
	let chalk = 0, edge = 0, sumTaken = 0, sumBest = 0, nailed = 0;
	let bestFind: ScoutingFind | null = null;
	let bestOptimal: ScoutingFind | null = null;
	let biggestMiss: ScoutingMiss | null = null;
	let extraPackBlunder: ExtraPackBlunder | null = null;
	const allOffers = pickOffers(replay, manifest);
	for (let i = 0; i < allOffers.length; i++) {
		const { seasonId, slot, offered, extraPack, originalOffered } = allOffers[i];
		const pickNumber = i + 1;
		const top = obviousCard(offered, slot, rankings);
		const [taken, obvious] = [values.get(seasonId), values.get(top.seasonId)];
		if (taken === undefined || obvious === undefined) throw new Error(`No card value for ${taken === undefined ? seasonId : top.seasonId}`);
		let bestId = seasonId;
		let bestValue = taken;
		let secondValue = -Infinity;
		for (const candidate of offered) {
			const candidateValue = values.get(candidate.seasonId);
			if (candidateValue === undefined) continue;
			if (candidateValue > bestValue) {
				secondValue = bestValue;
				bestValue = candidateValue;
				bestId = candidate.seasonId;
			} else if (candidate.seasonId !== bestId && candidateValue > secondValue) {
				secondValue = candidateValue;
			}
		}
		if (top.seasonId === seasonId) chalk++;
		const pickEdge = taken - obvious;
		edge += pickEdge;
		sumTaken += taken;
		sumBest += bestValue;
		const left = bestValue - taken;
		const margin = Number.isFinite(secondValue) ? Math.max(0, taken - secondValue) : 0;
		if (left <= 0.05) {
			nailed++;
			if (!bestOptimal || margin > bestOptimal.margin || (margin === bestOptimal.margin && taken > bestOptimal.valueRuns)) {
				bestOptimal = { pickNumber, seasonId, slot, edge: Math.max(0, Math.round(pickEdge)), margin: Math.round(margin), valueRuns: Math.round(taken) };
			}
		}
		if (pickEdge >= 4 && (!bestFind || pickEdge > bestFind.edge)) {
			bestFind = { pickNumber, seasonId, slot, edge: Math.round(pickEdge), margin: Math.round(margin), valueRuns: Math.round(taken) };
		}
		if (left >= 6 && (!biggestMiss || left > biggestMiss.left)) {
			biggestMiss = { pickNumber, takenSeasonId: seasonId, bestSeasonId: bestId, slot, left: Math.round(left) };
		}
		if (extraPack && originalOffered.length) {
			let origBestId = originalOffered[0].seasonId;
			let origBestValue = values.get(origBestId) ?? -Infinity;
			for (const candidate of originalOffered) {
				const candidateValue = values.get(candidate.seasonId) ?? -Infinity;
				if (candidateValue > origBestValue) {
					origBestValue = candidateValue;
					origBestId = candidate.seasonId;
				}
			}
			const cost = origBestValue - taken;
			if (origBestId !== seasonId && cost >= 10 && (!extraPackBlunder || cost > extraPackBlunder.cost)) {
				extraPackBlunder = { pickNumber, takenSeasonId: seasonId, passedSeasonId: origBestId, slot, cost: Math.round(cost) };
			}
		}
	}
	const efficiency = sumBest > 0 ? Math.max(0, Math.min(100, Math.round((sumTaken / sumBest) * 100))) : 100;
	const leftOnTable = Math.max(0, Math.round(sumBest - sumTaken));
	return {
		chalk, edge, efficiency, phrase: efficiencyPhrase(efficiency),
		leftOnTable, nailed, bestFind: bestFind ?? bestOptimal, biggestMiss, extraPackBlunder,
		label: scoutingLabel(chalk, edge)
	};
}

const cardValues = new WeakMap<Manifest, Promise<Map<string, number>>>();

/** Every draftable card's `valueRuns` for the manifest's data version, fetched once per manifest; a failed fetch is retried next call. */
export function loadCardValues(manifest: Manifest): Promise<Map<string, number>> {
	let values = cardValues.get(manifest);
	if (!values) {
		values = loadDraftCards(manifest).then(cards => new Map(cards.map(card => [card.seasonId, card.valueRuns])));
		values.catch(() => cardValues.delete(manifest));
		cardValues.set(manifest, values);
	}
	return values;
}

/** The scout edge as Results states it, in whole runs against the obvious picks. */
export function scoutEdgeText(edge: number): string {
	const runs = Math.round(edge);
	if (runs === 0) return 'Even with the obvious picks';
	return `${runs > 0 ? '+' : '−'}${Math.abs(runs)} ${Math.abs(runs) === 1 ? 'run' : 'runs'} ${runs > 0 ? 'over' : 'under'} the obvious picks`;
}

/** Concise pack-efficiency summary for the Results header. */
export function scoutEfficiencyText(report: ScoutingReport): string {
	if (report.leftOnTable < 5) return `${report.efficiency}% of pack value · ${report.nailed}/16 optimal`;
	return `${report.efficiency}% of pack value · ${report.leftOnTable} ${report.leftOnTable === 1 ? 'run' : 'runs'} left`;
}
