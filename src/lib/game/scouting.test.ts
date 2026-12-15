import { describe, expect, it } from 'vitest';
import { syntheticStadiumSummaries } from '../sim/fixtures.ts';
import { availableCandidates, commitPick, createDraft, replayInput, rollDraft, selectHomeStadium } from './draft.ts';
import { SCOUTING_BANDS, scoutingLabel, scoutingReport } from './scouting.ts';
import { compareId, SLOTS, type Candidate, type Draft, type Manifest, type Slot } from './types.ts';

// Twenty clubs, each with a star and a stronger sleeper at every slot.
const candidates: Candidate[] = Array.from({ length: 20 }, (_, club) => SLOTS.flatMap((slot, index) => (['star', 'sleeper'] as const).map(kind => ({
	seasonId: `${kind}${club}x${index}:1985:AL:T${club}`,
	playerId: `${kind}${club}x${index}`,
	franchiseId: `F${club.toString().padStart(2, '0')}`,
	decade: 1980,
	eligibleSlots: [slot]
})))).flat().sort((a, b) => a.seasonId < b.seasonId ? -1 : 1);

const manifest = {
	schemaVersion: 1, dataVersion: 'synthetic-scouting', sourceCommit: 'synthetic', jackpot: [], bust: [], players: {}, teams: {}, candidates, chunks: {},
	franchises: [...new Set(candidates.map(candidate => candidate.franchiseId))].map(id => ({ id, name: `Club ${id}`, decades: [1980] })),
	stadiums: syntheticStadiumSummaries([...new Set(candidates.map(candidate => candidate.franchiseId))]),
	simulationUrl: '', attributionUrl: '', showcaseUrl: '', archiveUrl: '', approximations: [], coverage: [],
	diagnostics: { excludedBatting: 0, excludedPitching: 0, excludedProfiles: 0, estimatedProfiles: 0, reportUrl: '' },
	attribution: { title: '', credit: '', sourceUrl: '', license: '', licenseUrl: '', sourceCommit: '', changes: '', fullNotice: '' }
} satisfies Manifest;

const club = (candidate: Candidate) => Number(candidate.franchiseId.slice(1));
const star = (candidate: Candidate) => candidate.seasonId.startsWith('star');
// Values differ by club too, so a draft that drifts onto other packs shows up in the edge.
const values = new Map(candidates.map(candidate => [candidate.seasonId, { valueRuns: (star(candidate) ? 10 : 25) + club(candidate), pricedSlot: candidate.eligibleSlots[0] as Slot }]));

/** Drafts through the public draft API, taking from each roll the card `choose` names, in its only slot. */
function draftWith(seed: number, choose: (offered: Candidate[]) => Candidate): Draft {
	let draft = selectHomeStadium(createDraft(manifest, seed), manifest, manifest.stadiums[0].ref.id);
	while (draft.picks.length < SLOTS.length) {
		draft = rollDraft(draft, manifest);
		const taken = choose(availableCandidates(draft, manifest));
		draft = commitPick(draft, manifest, taken.seasonId, taken.eligibleSlots[0] as Slot);
	}
	return draft;
}

const value = (candidate: Candidate) => values.get(candidate.seasonId)!.valueRuns;
const highest = (offered: Candidate[]) => offered.reduce((best, candidate) =>
	value(candidate) > value(best) || (value(candidate) === value(best) && compareId(candidate.seasonId, best.seasonId) < 0) ? candidate : best);

describe('scouting grade', () => {
	it('grades a draft that took the best card in every pack as even with greedy', () => {
		const report = scoutingReport(replayInput(draftWith(3, highest)), manifest, values);
		expect(report.edge).toBe(0);
		expect(report.label).toBe('By the book');
	});

	it('charges every run a draft leaves behind against the greedy draft of its seed', () => {
		// The same slots in the same packs keep the rolls identical, so each star taken over its club's sleeper costs 15 runs.
		const starOf = (offered: Candidate[]) => offered.find(candidate => star(candidate) && candidate.eligibleSlots[0] === highest(offered).eligibleSlots[0])!;
		const report = scoutingReport(replayInput(draftWith(8, starOf)), manifest, values);
		expect(report.edge).toBe(-15 * SLOTS.length);
		expect(report.label).toBe('Off the board');
	});

	it('labels the edge by its band', () => {
		expect(scoutingLabel(SCOUTING_BANDS.scoutEdge)).toBe('Talent scout');
		expect(scoutingLabel(SCOUTING_BANDS.scoutEdge - 1)).toBe('Sharp eye');
		expect(scoutingLabel(SCOUTING_BANDS.sharpEdge)).toBe('Sharp eye');
		expect(scoutingLabel(SCOUTING_BANDS.sharpEdge - 1)).toBe('By the book');
		expect(scoutingLabel(SCOUTING_BANDS.offEdge + 1)).toBe('By the book');
		expect(scoutingLabel(SCOUTING_BANDS.offEdge)).toBe('Off the board');
	});
});
