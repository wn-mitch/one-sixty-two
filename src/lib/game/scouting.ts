import { loadDraftCards } from '../draft/load.ts';
import type { DraftCard } from '../draft/types.ts';
import { autoDraft, availableCandidates, legalSlots, pickOffers } from './draft.ts';
import { compareId, type Candidate, type Manifest, type Replay, type Slot } from './types.ts';

/** What the grade needs of a card: its sim value and the slot it is worth that at. */
export type CardValue = Pick<DraftCard, 'valueRuns' | 'pricedSlot'>;

export type ScoutingLabel = 'Talent scout' | 'Off the board' | 'By the book' | 'Sharp eye';

export interface ScoutingFind {
	pickNumber: number;
	seasonId: string;
	slot: Slot;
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


export interface ScoutingReport {
	/**
	 * Roster `valueRuns` gained, or lost when negative, against a greedy draft of the same seed: the highest card in
	 * each pack, in its own slot, with no extra packs. Only choosing which slot to fill and holding out moves it.
	 */
	edge: number;
	/** Share (0–100) of the offered packs' best positional VORP captured across all 16 picks. */
	efficiency: number;
	/** Total modeled runs above replacement left on the table across all 16 picks. */
	leftOnTable: number;
	/** Picks that captured the highest positional VORP available in that pack's slot. */
	nailed: number;
	/** The pick that beat the rest of its pack by the widest margin. */
	bestFind: ScoutingFind | null;
	/** Biggest VORP miss in an offered pack (when >= 6 runs left on the table). */
	biggestMiss: ScoutingMiss | null;
	/** Worst extra-pack blunder: spent an extra pack and still passed up a >=10-run better card already on the table. */
	extraPackBlunder: ExtraPackBlunder | null;
	label: ScoutingLabel;
}

/**
 * Bands in runs over the greedy draft of the same seed, from native drafts (`just draft-spread vorp,packs,scarce,best 1 300
 * --seasons 10`), where 10 runs of edge came to about 0.45 wins. A talent scout gains two wins, about the median of the
 * `scarce` drafter that plans its slots; a sharp eye gains half a win; off the board loses two, as nearly every draft
 * by OPS or ERA does. Greedy itself is by the book. Refit when card values or draft rules change.
 */
export const SCOUTING_BANDS = { scoutEdge: 40, sharpEdge: 10, offEdge: -40 } as const;

export function scoutingLabel(edge: number): ScoutingLabel {
	if (edge >= SCOUTING_BANDS.scoutEdge) return 'Talent scout';
	if (edge >= SCOUTING_BANDS.sharpEdge) return 'Sharp eye';
	if (edge > SCOUTING_BANDS.offEdge) return 'By the book';
	return 'Off the board';
}

/**
 * The roster value a greedy drafter reaches from the replay's seed and home park: each roll's highest-valued card,
 * in its priced slot when open, never an extra pack. Its later packs differ from the player's once picks differ.
 */
export function greedyRuns(replay: Replay, manifest: Manifest, cards: ReadonlyMap<string, CardValue>): number {
	const start = { ...replay, picks: [], battingOrder: [], starterOrder: [], reliefRoles: [], actions: replay.actions.filter(action => action.type === 'select-stadium') };
	const greedy = autoDraft(start, manifest, draft => {
		let best: { candidate: Candidate; card: CardValue } | null = null;
		for (const candidate of availableCandidates(draft, manifest)) {
			const card = cards.get(candidate.seasonId);
			if (card && (!best || card.valueRuns > best.card.valueRuns || (card.valueRuns === best.card.valueRuns && compareId(candidate.seasonId, best.candidate.seasonId) < 0))) best = { candidate, card };
		}
		if (!best) throw new Error('Greedy draft found no valued card');
		const legal = legalSlots(draft, best.candidate, manifest);
		return { seasonId: best.candidate.seasonId, slot: legal.includes(best.card.pricedSlot) ? best.card.pricedSlot : legal[0] };
	});
	return greedy.picks.reduce((total, pick) => total + cards.get(pick.seasonId)!.valueRuns, 0);
}

/** The scouting grade of a complete replay; `cards` holds every draftable card's value. */
export function scoutingReport(replay: Replay, manifest: Manifest, cards: ReadonlyMap<string, CardValue>): ScoutingReport {
	const values = new Map([...cards].map(([seasonId, card]) => [seasonId, card.valueRuns]));
	let sumTaken = 0, sumBest = 0, nailed = 0;
	let bestOptimal: ScoutingFind | null = null;
	let biggestMiss: ScoutingMiss | null = null;
	let extraPackBlunder: ExtraPackBlunder | null = null;
	const allOffers = pickOffers(replay, manifest);
	for (let i = 0; i < allOffers.length; i++) {
		const { seasonId, slot, offered, extraPack, originalOffered } = allOffers[i];
		const pickNumber = i + 1;
		const taken = values.get(seasonId);
		if (taken === undefined) throw new Error(`No card value for ${seasonId}`);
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
		sumTaken += taken;
		sumBest += bestValue;
		const left = bestValue - taken;
		const margin = Number.isFinite(secondValue) ? Math.max(0, taken - secondValue) : 0;
		if (left <= 0.05) {
			nailed++;
			if (!bestOptimal || margin > bestOptimal.margin || (margin === bestOptimal.margin && taken > bestOptimal.valueRuns)) {
				bestOptimal = { pickNumber, seasonId, slot, margin: Math.round(margin), valueRuns: Math.round(taken) };
			}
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
	const edge = sumTaken - greedyRuns(replay, manifest, cards);
	return { edge, efficiency, leftOnTable, nailed, bestFind: bestOptimal, biggestMiss, extraPackBlunder, label: scoutingLabel(edge) };
}

const cardValues = new WeakMap<Manifest, Promise<Map<string, CardValue>>>();

/** Every draftable card's value for the manifest's data version, fetched once per manifest; a failed fetch is retried next call. */
export function loadCardValues(manifest: Manifest): Promise<Map<string, CardValue>> {
	let values = cardValues.get(manifest);
	if (!values) {
		values = loadDraftCards(manifest).then(cards => new Map(cards.map(card => [card.seasonId, { valueRuns: card.valueRuns, pricedSlot: card.pricedSlot }])));
		values.catch(() => cardValues.delete(manifest));
		cardValues.set(manifest, values);
	}
	return values;
}

/** The scout edge as Results states it, in whole runs against taking each pack's best card. */
export function scoutEdgeText(edge: number): string {
	const runs = Math.round(edge);
	if (runs === 0) return 'Even with best-card drafting';
	return `${runs > 0 ? '+' : '−'}${Math.abs(runs)} ${Math.abs(runs) === 1 ? 'run' : 'runs'} vs. best-card drafting`;
}
