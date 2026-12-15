import { compareId, type Candidate, type Draft, type Manifest, type RosterSlot, type Slot } from './types.ts';
import { draftRules, type DraftRulePolicy } from './rules.ts';
import { themeAllows, type Uniqueness } from './themes.ts';

interface CandidatePair {
 playerId: string;
 group: string;
}

/** What a pick uses up besides its athlete: its franchise, or its franchise-decade pack when a theme allows double-ups. */
function groupOf(item: { franchiseId: string; decade: number }, unique: Uniqueness): string {
 return unique === 'pack' ? `${item.franchiseId}-${item.decade}` : item.franchiseId;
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
 /** When the pool is not plentiful: each open slot's player and group pairs, and one completed roster (null when none exists). */
 pairs?: Pairs;
 witness?: Witness | null;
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
 const allows = themeAllows(manifest, draft.theme);
 const usedPlayers = new Set<string>();
 const usedGroups = new Set<string>();
 for (const pick of draft.picks) {
  const candidate = candidatesBySeason.get(pick.seasonId);
  if (candidate) usedPlayers.add(candidate.playerId);
  if (policy.unique !== 'player') usedGroups.add(groupOf(pick, policy.unique));
 }
 const openSlotSet = new Set<RosterSlot>(slots);
 return manifest.candidates.filter((candidate, index) => {
  const year = years[index];
  return year >= 0 && year >= policy.minYear && year <= policy.maxYear &&
   (!allows || allows[index] === 1) &&
   !usedPlayers.has(candidate.playerId) &&
   (policy.unique === 'player' || !usedGroups.has(groupOf(candidate, policy.unique))) &&
   candidate.eligibleSlots.some(slot => openSlotSet.has(slot));
 });
}

/** Hall's condition for themes where only athlete identity is unique. */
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
function jointPoolIsPlentiful(candidates: Candidate[], slots: Slot[], unique: Uniqueness): boolean {
 const bySlot = new Map<RosterSlot, Map<string, Set<string>>>(slots.map(slot => [slot, new Map<string, Set<string>>()]));
 for (const candidate of candidates) {
  for (const slot of candidate.eligibleSlots) {
   const franchises = bySlot.get(slot);
   if (!franchises) continue;
   const group = groupOf(candidate, unique);
   let players = franchises.get(group);
   if (!players) {
    players = new Set();
    franchises.set(group, players);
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

type Pairs = Map<RosterSlot, CandidatePair[]>;
type Witness = Map<Slot, CandidatePair>;

/** Each open slot's distinct player and group pairs, in a stable order. */
function jointPairs(candidates: Candidate[], slots: Slot[], unique: Uniqueness): Pairs {
 const pairsBySlot: Pairs = new Map(slots.map(slot => [slot, []]));
 const seenBySlot = new Map<RosterSlot, Set<string>>(slots.map(slot => [slot, new Set()]));
 for (const candidate of candidates) {
  const group = groupOf(candidate, unique);
  const key = `${group}|${candidate.playerId}`;
  for (const slot of candidate.eligibleSlots) {
   const seen = seenBySlot.get(slot);
   if (!seen || seen.has(key)) continue;
   seen.add(key);
   pairsBySlot.get(slot)!.push({ playerId: candidate.playerId, group });
  }
 }
 for (const pairs of pairsBySlot.values()) {
  pairs.sort((a, b) => compareId(a.group, b.group) || compareId(a.playerId, b.playerId));
 }
 return pairsBySlot;
}

/** Exact joint athlete/group search: a full assignment of `slots` avoiding the used players and groups, or null. */
function searchJointly(pairsBySlot: Pairs, slots: Slot[], usedPlayers: Set<string>, usedGroups: Set<string>): Witness | null {
 const failed = new Set<string>();
 const assigned: Witness = new Map();
 const free = (pair: CandidatePair) => !usedPlayers.has(pair.playerId) && !usedGroups.has(pair.group);
 const search = (remaining: Slot[]): boolean => {
  if (remaining.length === 0) return true;
  const key = JSON.stringify([
   remaining,
   [...usedPlayers].sort(compareId),
   [...usedGroups].sort(compareId)
  ]);
  if (failed.has(key)) return false;

  let chosen = remaining[0];
  let options = pairsBySlot.get(chosen)!.filter(free);
  for (const slot of remaining.slice(1)) {
   const available = pairsBySlot.get(slot)!.filter(free);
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
   usedGroups.add(pair.group);
   assigned.set(chosen, pair);
   const possible = next.every(slot => pairsBySlot.get(slot)!.some(free));
   if (possible && search(next)) return true;
   usedPlayers.delete(pair.playerId);
   usedGroups.delete(pair.group);
   assigned.delete(chosen);
  }
  failed.add(key);
  return false;
 };
 return search(slots) ? assigned : null;
}

/**
 * Whether the completed roster `witness` still fills `slots` once `player` and `group` are taken: the slots
 * that clash with them (at most two) each get another free pair, greedily. False only means "search instead".
 */
function repairs(pairsBySlot: Pairs, witness: Witness, slots: Slot[], player: string, group: string): boolean {
 const clash = slots.filter(slot => witness.get(slot)!.playerId === player || witness.get(slot)!.group === group);
 if (!clash.length) return true;
 const players = new Set([player]);
 const groups = new Set([group]);
 for (const slot of slots) {
  if (clash.includes(slot)) continue;
  players.add(witness.get(slot)!.playerId);
  groups.add(witness.get(slot)!.group);
 }
 return clash.every(slot => {
  const pair = pairsBySlot.get(slot)!.find(option => !players.has(option.playerId) && !groups.has(option.group));
  if (!pair) return false;
  players.add(pair.playerId);
  groups.add(pair.group);
  return true;
 });
}

function canFinishJointly(candidates: Candidate[], slots: Slot[], unique: Uniqueness): boolean {
 if (slots.length === 0) return true;
 if (jointPoolIsPlentiful(candidates, slots, unique)) return true;
 return searchJointly(jointPairs(candidates, slots, unique), slots, new Set(), new Set()) !== null;
}

export function analyzeDraft(draft: Draft, manifest: Manifest): DraftAnalysis {
 let byPicks = analysisCache.get(manifest);
 if (!byPicks) {
  byPicks = new Map();
  analysisCache.set(manifest, byPicks);
 }
 const key = JSON.stringify([draft.schemaVersion, draft.theme ?? null, draft.picks.map(pick => [pick.slot, pick.seasonId, pick.franchiseId])]);
 const cached = byPicks.get(key);
 if (cached) return cached;
 if (byPicks.size >= ANALYSIS_CACHE_LIMIT) byPicks.clear();
 const policy = draftRules(draft.schemaVersion, draft.theme);
 const slots = openSlots(draft, policy);
 const unused = unusedCandidates(draft, manifest, policy, slots);
 const analysis: DraftAnalysis = {
  policy,
  slots,
  unused,
  unusedSeasons: new Set(unused.map(candidate => candidate.seasonId)),
  plentiful: policy.unique === 'player'
   ? playerPoolIsPlentiful(unused, slots)
   : jointPoolIsPlentiful(unused, slots, policy.unique),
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
  analysis.policy.unique === 'player' ? '' : groupOf(candidate, analysis.policy.unique),
  slot
 ]);
 const cached = analysis.viability.get(key);
 if (cached !== undefined) return cached;
 const others = analysis.slots.filter(other => other !== slot);
 const { unique } = analysis.policy;
 let viable: boolean;
 if (unique === 'player') {
  viable = canFinishByPlayer(analysis.unused.filter(item => item.playerId !== candidate.playerId), others);
 } else {
  // One completed roster answers most seasons at once: a season that shares no player or group with its
  // other slots can take its slot. Only the rest need their own search.
  const group = groupOf(candidate, unique);
  analysis.pairs ??= jointPairs(analysis.unused, analysis.slots, unique);
  if (analysis.witness === undefined) analysis.witness = searchJointly(analysis.pairs, analysis.slots, new Set(), new Set());
  const witness = analysis.witness;
  viable = !!witness && (repairs(analysis.pairs, witness, others, candidate.playerId, group) ||
   searchJointly(analysis.pairs, others, new Set([candidate.playerId]), new Set([group])) !== null);
 }
 analysis.viability.set(key, viable);
 return viable;
}

export function canFinishDraft(draft: Draft, manifest: Manifest): boolean {
 const analysis = analyzeDraft(draft, manifest);
 return analysis.policy.unique === 'player'
  ? canFinishByPlayer(analysis.unused, analysis.slots)
  : canFinishJointly(analysis.unused, analysis.slots, analysis.policy.unique);
}
