import { compareId, type Candidate, type Draft, type Manifest, type RosterSlot, type Slot } from './types.ts';
import { draftRules, type DraftRulePolicy } from './rules.ts';

interface CandidatePair {
 playerId: string;
 franchiseId: string;
}

export interface DraftAnalysis {
 policy: DraftRulePolicy;
 slots: Slot[];
 unused: Candidate[];
 unusedSeasons: Set<string>;
 plentiful: boolean;
 viability: Map<string, boolean>;
 /** Legal candidates by roll key ('' for every roll), filled by `legalCandidates` in draft.ts. */
 legal: Map<string, Candidate[]>;
}

/**
 * Analyses depend only on the rules version and the picks, so drafts that differ only by roll or
 * action history (every step of a replay) share one entry. Bounded because each draft adds at most
 * one entry per pick.
 */
const analysisCache = new WeakMap<Manifest, Map<string, DraftAnalysis>>();
const ANALYSIS_CACHE_LIMIT = 512;
const candidateIndexes = new WeakMap<Manifest, { bySeason: Map<string, Candidate>; years: Int32Array }>();

function candidateIndex(manifest: Manifest): { bySeason: Map<string, Candidate>; years: Int32Array } {
 let index = candidateIndexes.get(manifest);
 if (!index) {
  index = {
   bySeason: new Map(manifest.candidates.map(candidate => [candidate.seasonId, candidate])),
   years: Int32Array.from(manifest.candidates, candidate => {
    const year = Number(candidate.seasonId.split(':')[1]);
    return Number.isInteger(year) ? year : -1;
   })
  };
  candidateIndexes.set(manifest, index);
 }
 return index;
}


function openSlots(draft: Draft, policy: DraftRulePolicy): Slot[] {
 const occupied = new Set(draft.picks.map(pick => pick.slot));
 return policy.slots.filter(slot => !occupied.has(slot));
}

function unusedCandidates(draft: Draft, manifest: Manifest, policy: DraftRulePolicy, slots: Slot[]): Candidate[] {
 const { bySeason: candidatesBySeason, years } = candidateIndex(manifest);
 const usedPlayers = new Set<string>();
 const usedFranchises = new Set<string>();
 for (const pick of draft.picks) {
  const candidate = candidatesBySeason.get(pick.seasonId);
  if (candidate) usedPlayers.add(candidate.playerId);
  if (policy.uniqueFranchises) usedFranchises.add(pick.franchiseId);
 }
 const openSlotSet = new Set<RosterSlot>(slots);
 return manifest.candidates.filter((candidate, index) => {
  const year = years[index];
  return year >= 0 && year >= policy.minYear && year <= policy.maxYear &&
   !usedPlayers.has(candidate.playerId) &&
   !usedFranchises.has(candidate.franchiseId) &&
   candidate.eligibleSlots.some(slot => openSlotSet.has(slot));
 });
}

/** Hall's condition for legacy drafts, where only athlete identity is unique. */
function canFinishByPlayer(candidates: Candidate[], slots: Slot[]): boolean {
 const players = new Map<RosterSlot, Set<string>>(slots.map(slot => [slot, new Set()]));
 for (const candidate of candidates) {
  for (const slot of candidate.eligibleSlots) players.get(slot)?.add(candidate.playerId);
 }
 const assigned = new Map<string, Slot>();
 function visit(slot: Slot, seen: Set<string>): boolean {
  for (const player of players.get(slot) ?? []) {
   if (seen.has(player)) continue;
   seen.add(player);
   const previous = assigned.get(player);
   if (!previous || visit(previous, seen)) {
    assigned.set(player, slot);
    return true;
   }
  }
  return false;
 }
 return slots.every(slot => visit(slot, new Set()));
}

function playerPoolIsPlentiful(candidates: Candidate[], slots: Slot[]): boolean {
 const players = new Map<RosterSlot, Set<string>>(slots.map(slot => [slot, new Set<string>()]));
 for (const candidate of candidates) {
  for (const slot of candidate.eligibleSlots) {
   const set = players.get(slot);
   if (set && set.size < slots.length) set.add(candidate.playerId);
  }
 }
 return slots.every(slot => players.get(slot)!.size >= slots.length);
}

/**
 * This sufficient proof is intentionally stronger than a matching: each open
 * slot needs n deep franchises with n athletes apiece.
 */
function jointPoolIsPlentiful(candidates: Candidate[], slots: Slot[]): boolean {
 const bySlot = new Map<RosterSlot, Map<string, Set<string>>>(slots.map(slot => [slot, new Map<string, Set<string>>()]));
 for (const candidate of candidates) {
  for (const slot of candidate.eligibleSlots) {
   const franchises = bySlot.get(slot);
   if (!franchises) continue;
   let players = franchises.get(candidate.franchiseId);
   if (!players) {
    players = new Set();
    franchises.set(candidate.franchiseId, players);
   }
   if (players.size < slots.length) players.add(candidate.playerId);
  }
 }
 return slots.every(slot => {
  const franchises = bySlot.get(slot)!;
  let deepFranchises = 0;
  for (const players of franchises.values()) {
   if (players.size >= slots.length && ++deepFranchises >= slots.length) return true;
  }
  return false;
 });
}

/** Exact joint athlete/franchise search used when the sufficient proof fails. */
function canFinishJointly(candidates: Candidate[], slots: Slot[]): boolean {
 if (slots.length === 0) return true;
 if (jointPoolIsPlentiful(candidates, slots)) return true;

 const pairsBySlot = new Map<RosterSlot, CandidatePair[]>(slots.map(slot => [slot, []]));
 const seenBySlot = new Map<RosterSlot, Map<string, Set<string>>>(slots.map(slot => [slot, new Map()]));
 for (const candidate of candidates) {
  for (const slot of candidate.eligibleSlots) {
   const seenByFranchise = seenBySlot.get(slot);
   if (!seenByFranchise) continue;
   let players = seenByFranchise.get(candidate.franchiseId);
   if (!players) {
    players = new Set();
    seenByFranchise.set(candidate.franchiseId, players);
   }
   if (players.has(candidate.playerId)) continue;
   players.add(candidate.playerId);
   pairsBySlot.get(slot)!.push({ playerId: candidate.playerId, franchiseId: candidate.franchiseId });
  }
 }
 for (const pairs of pairsBySlot.values()) {
  pairs.sort((a, b) => compareId(a.franchiseId, b.franchiseId) || compareId(a.playerId, b.playerId));
 }

 const usedPlayers = new Set<string>();
 const usedFranchises = new Set<string>();
 const failed = new Set<string>();
 const search = (remaining: Slot[]): boolean => {
  if (remaining.length === 0) return true;
  const key = JSON.stringify([
   remaining,
   [...usedPlayers].sort(compareId),
   [...usedFranchises].sort(compareId)
  ]);
  if (failed.has(key)) return false;

  let chosen = remaining[0];
  let options = pairsBySlot.get(chosen)!.filter(pair =>
   !usedPlayers.has(pair.playerId) && !usedFranchises.has(pair.franchiseId)
  );
  for (const slot of remaining.slice(1)) {
   const available = pairsBySlot.get(slot)!.filter(pair =>
    !usedPlayers.has(pair.playerId) && !usedFranchises.has(pair.franchiseId)
   );
   if (available.length < options.length) {
    chosen = slot;
    options = available;
   }
  }
  if (options.length === 0) {
   failed.add(key);
   return false;
  }
  const next = remaining.filter(slot => slot !== chosen);
  for (const pair of options) {
   usedPlayers.add(pair.playerId);
   usedFranchises.add(pair.franchiseId);
   const possible = next.every(slot => pairsBySlot.get(slot)!.some(option =>
    !usedPlayers.has(option.playerId) && !usedFranchises.has(option.franchiseId)
   ));
   if (possible && search(next)) return true;
   usedPlayers.delete(pair.playerId);
   usedFranchises.delete(pair.franchiseId);
  }
  failed.add(key);
  return false;
 };
 return search(slots);
}

function canFinishAfterPick(candidates: Candidate[], slots: Slot[], candidate: Candidate, policy: DraftRulePolicy): boolean {
 const remaining = candidates.filter(item =>
  item.playerId !== candidate.playerId &&
  (!policy.uniqueFranchises || item.franchiseId !== candidate.franchiseId)
 );
 return policy.uniqueFranchises
  ? canFinishJointly(remaining, slots)
  : canFinishByPlayer(remaining, slots);
}

export function analyzeDraft(draft: Draft, manifest: Manifest): DraftAnalysis {
 let byPicks = analysisCache.get(manifest);
 if (!byPicks) {
  byPicks = new Map();
  analysisCache.set(manifest, byPicks);
 }
 const key = JSON.stringify([draft.schemaVersion, draft.picks.map(pick => [pick.slot, pick.seasonId, pick.franchiseId])]);
 const cached = byPicks.get(key);
 if (cached) return cached;
 if (byPicks.size >= ANALYSIS_CACHE_LIMIT) byPicks.clear();
 const policy = draftRules(draft.schemaVersion);
 const slots = openSlots(draft, policy);
 const unused = unusedCandidates(draft, manifest, policy, slots);
 const analysis: DraftAnalysis = {
  policy,
  slots,
  unused,
  unusedSeasons: new Set(unused.map(candidate => candidate.seasonId)),
  plentiful: policy.uniqueFranchises
   ? jointPoolIsPlentiful(unused, slots)
   : playerPoolIsPlentiful(unused, slots),
  viability: new Map<string, boolean>(),
  legal: new Map<string, Candidate[]>()
 };
 byPicks.set(key, analysis);
 return analysis;
}

export function isViableForSlot(analysis: DraftAnalysis, candidate: Candidate, slot: Slot): boolean {
 if (analysis.plentiful) return true;
 const key = JSON.stringify([
  candidate.playerId,
  analysis.policy.uniqueFranchises ? candidate.franchiseId : '',
  slot
 ]);
 const cached = analysis.viability.get(key);
 if (cached !== undefined) return cached;
 const viable = canFinishAfterPick(
  analysis.unused,
  analysis.slots.filter(other => other !== slot),
  candidate,
  analysis.policy
 );
 analysis.viability.set(key, viable);
 return viable;
}

export function canFinishDraft(draft: Draft, manifest: Manifest): boolean {
 const analysis = analyzeDraft(draft, manifest);
 return analysis.policy.uniqueFranchises
  ? canFinishJointly(analysis.unused, analysis.slots)
  : canFinishByPlayer(analysis.unused, analysis.slots);
}
