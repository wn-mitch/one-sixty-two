import { describe, expect, it } from 'vitest';
import {
 availableCandidates,
 commitPick,
 createDraft,
 legalReassignments,
 legalSlots,
 reassignPick,
 replayInput,
 addPack,
 choosePack,
 extraPacksLeft,
 rollDraft,
 selectHomeStadium,
 validateDraft,
 validateReplay,
 reopenPacks
} from './draft.ts';
import { decodeReplay, encodeReplay } from './share.ts';
import { clearCompletedDraft, persistDraft, restoreDraft } from './persistence.ts';
import { saveSeason } from './library.ts';
import type { SeasonResult } from '../sim/types.ts';
import { brokenDb, memoryDb } from '../storage/test-db.ts';
import type { Db } from '../storage/sql.ts';
import { SLOTS, isJackpot, type Candidate, type Draft, type Manifest, type Roll, type Slot, type TeamRoll } from './types.ts';
import { randomStream } from './random.ts';
import { syntheticStadiumSummaries } from '../sim/fixtures.ts';

function makeManifest(candidates: Candidate[], dataVersion = 'synthetic-v1'): Manifest {
 const franchiseIds = [...new Set(candidates.map(candidate => candidate.franchiseId))].sort();
 return {
  jackpot: [], bust: [], players: {}, teams: {},
  schemaVersion: 1,
  dataVersion,
  sourceCommit: 'synthetic',
  candidates,
  franchises: franchiseIds.map(id => ({ id, name: `Club ${id}`, decades: [1980, 1990, 2020] })),
  chunks: {},
  stadiums: syntheticStadiumSummaries(franchiseIds),
  simulationUrl: '',
  attributionUrl: '',
  showcaseUrl: '',
  archiveUrl: '',
  approximations: [],
  coverage: [],
  diagnostics: { excludedBatting: 0, excludedPitching: 0, excludedProfiles: 0, estimatedProfiles: 0, reportUrl: '' },
  attribution: {
   title: 'Synthetic source',
   credit: 'Synthetic contributors',
   sourceUrl: 'https://data.invalid',
   license: 'CC BY-SA 3.0',
   licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
   sourceCommit: 'synthetic',
   changes: 'Synthetic data.',
   fullNotice: 'Synthetic notice.'
  }
 };
}

const candidates: Candidate[] = SLOTS.map((slot, index) => ({
 seasonId: `anon${index}:1982:AL:T${index}`,
 playerId: `anon${index}`,
 franchiseId: `F${index.toString().padStart(2, '0')}`,
 decade: index === 12 ? 2020 : 1980,
 eligibleSlots: [slot]
}));
candidates[0].eligibleSlots = ['C', '1B'];
candidates[0].seasonId = 'anon0:1982:AL:T0';
candidates[12].seasonId = 'anon12:2022:NL:T12';
candidates.push({ ...candidates[0], seasonId: 'anon0:1983:AL:T0' });
const manifest = makeManifest(candidates);

/** The roll as a franchise pack; these fixtures have no elite pool, so every roll is one. */
function team(roll: Roll | null): TeamRoll {
 if (!roll || isJackpot(roll)) throw new Error('Expected a franchise roll');
 return roll;
}

/** A new draft with its home stadium pinned, ready to roll. */
function startDraft(source: Manifest, seed: number): Draft {
 return selectHomeStadium(createDraft(source, seed), source, source.stadiums[0].ref.id);
}

describe('home stadium selection', () => {
 it('must precede the first roll and is recorded as the sole first action', () => {
  const draft = createDraft(manifest, 7);
  expect(() => rollDraft(draft, manifest)).toThrow('home stadium');
  const pinned = selectHomeStadium(draft, manifest, manifest.stadiums[1].ref.id);
  expect(pinned.homeStadium).toEqual(manifest.stadiums[1].ref);
  expect(pinned.actions).toEqual([{ type: 'select-stadium', stadiumId: manifest.stadiums[1].ref.id, stadiumVersion: manifest.stadiums[1].ref.version }]);
  expect(() => selectHomeStadium(pinned, manifest, manifest.stadiums[2].ref.id)).toThrow('already chosen');
  expect(() => selectHomeStadium(draft, manifest, 'nowhere-2025')).toThrow('current deck');
 });
 it('does not change the draft rolls for a seed', () => {
  const first = rollDraft(selectHomeStadium(createDraft(manifest, 9), manifest, manifest.stadiums[0].ref.id), manifest);
  const second = rollDraft(selectHomeStadium(createDraft(manifest, 9), manifest, manifest.stadiums[3].ref.id), manifest);
  expect(first.currentRoll).toEqual(second.currentRoll);
 });
 it('rejects a forged stadium snapshot or an unknown stadium version on replay', () => {
  const saved = rollDraft(startDraft(manifest, 11), manifest);
  expect(() => validateDraft({ ...saved, homeStadium: manifest.stadiums[2].ref }, manifest)).toThrow('snapshot');
  const forged = { ...saved, actions: [{ type: 'select-stadium', stadiumId: manifest.stadiums[0].ref.id, stadiumVersion: 'old' }, ...saved.actions.slice(1)] };
  expect(() => validateDraft(forged, manifest)).toThrow();
 });
 it('saves and resumes an unselected run in the stadium phase only', async () => {
  const { db } = await memoryDb();
  await persistDraft(db, createDraft(manifest, 3), 'stadium');
  expect(await restoreDraft(db, manifest)).toMatchObject({ kind: 'valid', phase: 'stadium' });
  await persistDraft(db, createDraft(manifest, 3), 'draft');
  expect((await restoreDraft(db, manifest)).kind).toBe('incompatible');
 });
});

function finish(seed = 162, source = manifest): Draft {
 let draft = startDraft(source, seed);
 while (draft.picks.length < SLOTS.length) {
  draft = rollDraft(draft, source);
  const candidate = availableCandidates(draft, source)[0];
  draft = commitPick(draft, source, candidate.seasonId, legalSlots(draft, candidate, source)[0]);
 }
 return draft;
}

/** Writes a raw draft row, standing in for a save from another version or a forgery. */
async function rawSave(db: Db, json: string): Promise<void> {
 await db.run([{ sql: 'INSERT OR REPLACE INTO draft (id, json, updated_at) VALUES (1, ?, ?)', bind: [json, '2026-01-01T00:00:00.000Z'] }]);
}
const rawRead = async (db: Db) => (await db.all<{ json: string }>('SELECT json FROM draft'))[0]?.json;

function draftWithOnlySlotsOpen(pool: Manifest, open: Slot[]): Draft {
 const openSet = new Set<Slot>(open);
 const picks = SLOTS.filter(slot => !openSet.has(slot)).map((slot, index) => {
  const candidate = pool.candidates.find(item => item.eligibleSlots.includes(slot) && item.playerId === `filled-${index}`)!;
  return { seasonId: candidate.seasonId, slot, franchiseId: candidate.franchiseId, decade: candidate.decade };
 });
 return { ...startDraft(pool, 1), picks };
}

function scarcePool(openCandidates: Candidate[], open: Slot[]): Manifest {
 let fillerIndex = 0;
 const fillers = SLOTS.filter(slot => !open.includes(slot)).map(slot => {
  const index = fillerIndex++;
  return {
   seasonId: `filled-${index}:1982:AL:Z${index}`,
   playerId: `filled-${index}`,
   franchiseId: `Z${index}`,
   decade: 1980,
   eligibleSlots: [slot]
  } satisfies Candidate;
 });
 return makeManifest([...fillers, ...openCandidates], 'scarce-v1');
}

describe('extra packs', () => {
 it('deals up to two extra packs per draft beside a roll and keeps only the chosen one', () => {
  const rolled = rollDraft(startDraft(manifest, 5), manifest);
  const first = team(rolled.currentRoll);
  expect(rolled.packs).toEqual([first]);
  expect(extraPacksLeft(rolled)).toBe(2);
  const two = addPack(rolled, manifest);
  expect(two.currentRoll).toBeNull();
  expect(two.packs).toHaveLength(2);
  expect(two.packs[0]).toEqual(first);
  // Another franchise is on the table, not another decade of the same one.
  expect(team(two.packs[1]).franchiseId).not.toBe(first.franchiseId);
  expect(two.actions.at(-1)).toEqual({ type: 'add-pack' });
  const pick = availableCandidates(rolled, manifest)[0];
  expect(() => commitPick(two, manifest, pick.seasonId, legalSlots(two, pick, manifest)[0])).toThrow('Roll before choosing a player');
  const three = addPack(two, manifest);
  expect(three.packs).toHaveLength(3);
  expect(new Set(three.packs.map(pack => team(pack).franchiseId)).size).toBe(3);
  expect(extraPacksLeft(three)).toBe(0);
  expect(() => addPack(three, manifest)).toThrow('No extra packs left');
  expect(() => choosePack(three, 3)).toThrow('Choose one of the open packs');
  const chosen = choosePack(three, 1);
  expect(chosen.currentRoll).toEqual(three.packs[1]);
  expect(chosen.packs).toEqual([three.packs[1]]);
  expect(chosen.actions.at(-1)).toEqual({ type: 'choose-pack', pack: 1 });
  // Going back puts all three packs on the table again, and a reload rebuilds the same table.
  const back = reopenPacks(chosen, manifest);
  expect(back.currentRoll).toBeNull();
  expect(back.packs).toEqual(three.packs);
  expect(back.passed).toEqual(three.passed);
  expect(validateDraft(back, manifest).packs).toEqual(three.packs);
  expect(() => reopenPacks(back, manifest)).toThrow('There are no packs to go back to');
  const original = choosePack(back, 0);
  expect(original.currentRoll).toEqual(first);
  expect(original.passed.map(roll => roll.franchiseId)).toEqual([1, 2].map(index => team(three.packs[index]).franchiseId));
  expect(availableCandidates(chosen, manifest).every(candidate => candidate.franchiseId === team(three.packs[1]).franchiseId)).toBe(true);
  expect(() => addPack(startDraft(manifest, 5), manifest)).toThrow('Roll before adding a pack');
 });

 it('never deals a pack passed over for an added pack again while others remain', () => {
  // Seventeen franchises with a card for every slot in two decades: one franchise to spare, so the passed
  // pack's franchise keeps coming up, while its other decade means another pack always remains.
  const roomy = makeManifest(Array.from({ length: 17 }, (_, club) => [1980, 1990].flatMap(decade => SLOTS.map((slot, index) => ({
   seasonId: `p${club}x${index}:${decade + 2}:AL:C${club}`, playerId: `p${club}x${index}x${decade}`,
   franchiseId: `R${club.toString().padStart(2, '0')}`, decade, eligibleSlots: [slot]
  })))).flat(), 'roomy-v1');
  for (let seed = 1; seed <= 10; seed++) {
   let draft = rollDraft(startDraft(roomy, seed), roomy);
   draft = choosePack(addPack(draft, roomy), 1);
   const passed = team(draft.passed[0]);
   expect(draft.passed).toEqual([passed]);
   const candidate = availableCandidates(draft, roomy)[0];
   draft = commitPick(draft, roomy, candidate.seasonId, legalSlots(draft, candidate, roomy)[0]);
   while (draft.picks.length < SLOTS.length) {
    draft = rollDraft(draft, roomy);
    const roll = draft.currentRoll!;
    if (!isJackpot(roll)) expect(`${roll.franchiseId}:${roll.decade}`).not.toBe(`${passed.franchiseId}:${passed.decade}`);
    const next = availableCandidates(draft, roomy)[0];
    draft = commitPick(draft, roomy, next.seasonId, legalSlots(draft, next, roomy)[0]);
   }
   // A reload rebuilds the passed packs from the action history.
   expect(validateDraft(draft, roomy, true).passed).toEqual(draft.passed);
  }
 }, 60_000);

 it('gives a first draft one bonus extra pack, never a fourth pack on one roll, and keeps the bonus through replays', () => {
  const bonus = selectHomeStadium(createDraft(manifest, 5, true), manifest, manifest.stadiums[0].ref.id);
  expect(bonus.bonusPack).toBe(true);
  let draft = rollDraft(bonus, manifest);
  expect(extraPacksLeft(draft)).toBe(3);
  draft = addPack(addPack(draft, manifest), manifest);
  // The bonus adds to the draft's total, not to one roll's table.
  expect(() => addPack(draft, manifest)).toThrow('This roll holds no more packs');
  draft = choosePack(draft, 0);
  const pick = availableCandidates(draft, manifest)[0];
  draft = commitPick(draft, manifest, pick.seasonId, legalSlots(draft, pick, manifest)[0]);
  draft = addPack(rollDraft(draft, manifest), manifest);
  expect(extraPacksLeft(draft)).toBe(0);
  expect(() => addPack(draft, manifest)).toThrow('No extra packs left');
  expect(replayInput(draft).bonusPack).toBe(true);
  expect(validateDraft(draft, manifest)).toEqual(draft);
  // The same history without the bonus spends one pack more than the rules allow.
  const { bonusPack: _, ...plain } = draft;
  expect(() => validateDraft(plain, manifest)).toThrow('No extra packs left');
  expect(() => validateDraft({ ...draft, bonusPack: false as unknown as true }, manifest)).toThrow('Invalid bonus pack');
  expect(createDraft(manifest, 5).bonusPack).toBeUndefined();
 });

 it('replays added and chosen packs exactly from the seed, through saves and share links', async () => {
  let draft = addPack(rollDraft(startDraft(manifest, 21), manifest), manifest);
  // An undecided table survives a reload.
  const { db } = await memoryDb();
  expect(await persistDraft(db, draft, 'draft')).toBeNull();
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'valid', draft, phase: 'draft' });
  expect(() => validateDraft({ ...draft, packs: [draft.packs[1], draft.packs[0]] }, manifest)).toThrow('Invalid saved roll');
  draft = choosePack(draft, 1);
  const candidate = availableCandidates(draft, manifest)[0];
  draft = commitPick(draft, manifest, candidate.seasonId, legalSlots(draft, candidate, manifest)[0]);
  draft = addPack(rollDraft(draft, manifest), manifest);
  draft = choosePack(draft, 0);
  expect(validateDraft(draft, manifest)).toEqual(draft);
  // A forged roll does not match the seeded stream.
  expect(() => validateDraft({ ...draft, currentRoll: { franchiseId: candidate.franchiseId, decade: candidate.decade }, packs: [{ franchiseId: candidate.franchiseId, decade: candidate.decade }] }, manifest)).toThrow();
  while (draft.picks.length < SLOTS.length) {
   if (!draft.currentRoll) draft = rollDraft(draft, manifest);
   const next = availableCandidates(draft, manifest)[0];
   draft = commitPick(draft, manifest, next.seasonId, legalSlots(draft, next, manifest)[0]);
  }
  expect(decodeReplay(encodeReplay(draft), manifest)).toEqual(draft);
  expect(validateReplay(replayInput(draft), manifest)).toEqual(draft);
 });
});

describe('permanent deterministic drafting', () => {
 it.each(Array.from({ length: 32 }, (_, seed) => seed))('finishes seed %i with fourteen distinct identities and franchises', seed => {
  const initial = createDraft(manifest, seed);
  expect(initial.homeStadium).toBeNull();
  expect(initial.schemaVersion).toBe(8);
  expect(legalSlots(initial, candidates[0], manifest)).toEqual(['C']);
  const draft = finish(seed);
  const selected = draft.picks.map(pick => manifest.candidates.find(item => item.seasonId === pick.seasonId)!);
  expect(new Set(selected.map(candidate => candidate.playerId)).size).toBe(SLOTS.length);
  expect(new Set(selected.map(candidate => candidate.franchiseId)).size).toBe(SLOTS.length);
  expect(draft.picks.map(pick => pick.slot).sort()).toEqual([...SLOTS].sort());
  expect(draft.battingOrder).toHaveLength(9);
  expect(draft.starterOrder).toHaveLength(3);
  expect(validateDraft(draft, manifest, true)).toEqual(draft);
 });

 it('gives a complete roster default relief roles and rejects malformed ones', () => {
  const draft = finish(3);
  expect(draft.reliefRoles).toEqual([
   { slot: 'CL', primary: 'closer', secondary: 'setup' }, { slot: 'RP1', primary: 'setup', secondary: 'stopper' },
   { slot: 'RP2', primary: 'setup', secondary: 'middle' }, { slot: 'RP3', primary: 'middle', secondary: 'long' }
  ]);
  const changed = draft.reliefRoles.map(assignment => assignment.slot === 'RP3' ? { ...assignment, primary: 'stopper' as const, secondary: null } : assignment);
  expect(validateDraft({ ...draft, reliefRoles: changed }, manifest, true).reliefRoles[3]).toEqual({ slot: 'RP3', primary: 'stopper', secondary: null });
  const swap = (index: number, value: object) => draft.reliefRoles.map((assignment, at) => at === index ? { ...assignment, ...value } : assignment);
  for (const reliefRoles of [
   draft.reliefRoles.slice(1), [...draft.reliefRoles].reverse(), swap(1, { secondary: 'setup' }), swap(2, { primary: 'fireman' }), swap(0, { extra: true }), undefined
  ]) {
   expect(() => validateDraft({ ...draft, reliefRoles }, manifest, true)).toThrow('Invalid relief roles');
  }
  // Before the roster is complete there are no roles to set.
  expect(createDraft(manifest, 3).reliefRoles).toEqual([]);
 });

 it('removes every decade of a used franchise and every incarnation of a used athlete', () => {
  const expanded = makeManifest(candidates.flatMap((candidate, index) => [
   candidate,
   {
    seasonId: `alternate${index}:1992:NL:R${index}`,
    playerId: `alternate${index}`,
    franchiseId: candidate.franchiseId,
    decade: 1990,
    eligibleSlots: candidate.eligibleSlots
   },
   {
    seasonId: `${candidate.playerId}:1992:NL:X${index}`,
    playerId: candidate.playerId,
    franchiseId: `X${index}`,
    decade: 1990,
    eligibleSlots: candidate.eligibleSlots
   }
  ]));
  const rolled = rollDraft(startDraft(expanded, 19), expanded);
  const selected = availableCandidates(rolled, expanded)[0];
  const next = commitPick(rolled, expanded, selected.seasonId, legalSlots(rolled, selected, expanded)[0]);
  const unused = availableCandidates(next, expanded, null);
  expect(unused.some(candidate => candidate.franchiseId === selected.franchiseId)).toBe(false);
  expect(unused.some(candidate => candidate.playerId === selected.playerId)).toBe(false);
  expect(team(rollDraft(next, expanded).currentRoll).franchiseId).not.toBe(selected.franchiseId);
 });

 it('rejects a joint player/franchise trap that two independent matchings would accept', () => {
  const trap = [
   { seasonId: 'x:1982:AL:A', playerId: 'x', franchiseId: 'A', decade: 1980, eligibleSlots: ['C'] },
   { seasonId: 'y:1982:AL:A', playerId: 'y', franchiseId: 'A', decade: 1980, eligibleSlots: ['1B'] },
   { seasonId: 'y:1982:AL:B', playerId: 'y', franchiseId: 'B', decade: 1980, eligibleSlots: ['C'] },
   { seasonId: 'x:1982:AL:B', playerId: 'x', franchiseId: 'B', decade: 1980, eligibleSlots: ['1B'] }
  ] satisfies Candidate[];
  const pool = scarcePool(trap, ['C', '1B']);
  const draft = draftWithOnlySlotsOpen(pool, ['C', '1B']);
  expect(availableCandidates(draft, pool, null)).toEqual([]);
 });

 it('only offers slot choices that leave a joint completion', () => {
  const scarce = [
   { seasonId: 'x:1982:AL:A', playerId: 'x', franchiseId: 'A', decade: 1980, eligibleSlots: ['C', '1B'] },
   { seasonId: 'y:1982:AL:B', playerId: 'y', franchiseId: 'B', decade: 1980, eligibleSlots: ['1B'] },
   { seasonId: 'x:1982:AL:B', playerId: 'x', franchiseId: 'B', decade: 1980, eligibleSlots: ['C'] }
  ] satisfies Candidate[];
  const pool = scarcePool(scarce, ['C', '1B']);
  const draft = draftWithOnlySlotsOpen(pool, ['C', '1B']);
  expect(legalSlots(draft, scarce[0], pool)).toEqual(['C']);
  expect(availableCandidates(draft, pool, null).map(candidate => candidate.seasonId)).toContain(scarce[0].seasonId);
 });

 it('does not invent early decades for a newer franchise', () => {
  const rolls = Array.from({ length: 64 }, (_, seed) => team(rollDraft(startDraft(manifest, seed), manifest).currentRoll));
  expect(rolls.some(roll => roll.franchiseId === 'F12')).toBe(true);
  expect(rolls.filter(roll => roll.franchiseId === 'F12').every(roll => roll.decade === 2020)).toBe(true);
 });

 it('keeps an unresolved roll across saves and rejects double assignment', async () => {
  const { db } = await memoryDb();
  const draft = rollDraft(startDraft(manifest, 162), manifest);
  expect(await persistDraft(db, draft, 'draft')).toBeNull();
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'valid', draft, phase: 'draft' });
  expect(rollDraft(draft, manifest)).toBe(draft);
  expect(() => validateDraft({
   ...draft,
   currentRoll: { ...team(draft.currentRoll), decade: team(draft.currentRoll).decade + 10 }
  }, manifest)).toThrow('saved roll');
  const candidate = availableCandidates(draft, manifest)[0];
  const next = commitPick(draft, manifest, candidate.seasonId, legalSlots(draft, candidate, manifest)[0]);
  expect(() => commitPick(next, manifest, candidate.seasonId, candidate.eligibleSlots[0] as Slot)).toThrow('Roll before');
  expect(availableCandidates(next, manifest, null).some(item => item.playerId === candidate.playerId)).toBe(false);
  expect(availableCandidates(next, manifest, null).some(item => item.franchiseId === candidate.franchiseId)).toBe(false);
 });

 it('preserves a closing-pitcher-only final roll', () => {
  // The first seed whose first-legal-season drafting leaves the closer for last.
  const finalDraft = Array.from({ length: 64 }, (_, seed) => {
   let draft = startDraft(manifest, seed);
   while (draft.picks.length < SLOTS.length - 1) {
    draft = rollDraft(draft, manifest);
    const candidate = availableCandidates(draft, manifest)[0];
    draft = commitPick(draft, manifest, candidate.seasonId, legalSlots(draft, candidate, manifest)[0]);
   }
   return draft;
  }).find(draft => draft.picks.every(pick => pick.slot !== 'CL'));
  if (!finalDraft) throw new Error('No seed left the closer for the final roll');
  const rolled = rollDraft(finalDraft, manifest);
  const remaining = availableCandidates(rolled, manifest);
  expect(remaining).toHaveLength(1);
  expect(legalSlots(rolled, remaining[0], manifest)).toEqual(['CL']);
  expect(validateDraft(commitPick(rolled, manifest, remaining[0].seasonId, 'CL'), manifest, true).picks).toHaveLength(SLOTS.length);
 });

 it('rejects duplicate-franchise forgeries in saves and current replays', async () => {
  const draft = finish();
  const forged = {
   ...draft,
   picks: draft.picks.map((pick, index) => index === 12 ? { ...pick, franchiseId: draft.picks[0].franchiseId } : pick)
  };
  expect(() => validateDraft(forged, manifest, true)).toThrow();
  expect(() => validateReplay(replayInput(forged), manifest)).toThrow();
  const { db } = await memoryDb();
  await rawSave(db, JSON.stringify({ ...forged, phase: 'results' }));
  expect((await restoreDraft(db, manifest)).kind).toBe('incompatible');
 });

 it('rejects out-of-era seasons and illegal lineup orders', () => {
  const draft = finish();
  expect(() => validateDraft({ ...draft, battingOrder: Array(9).fill(draft.battingOrder[0]) }, manifest, true)).toThrow('lineup');
  const oldCandidates = candidates.map(candidate => ({
   ...candidate,
   seasonId: candidate.seasonId.replace(/:(?:19|20)\d{2}:/, ':1949:'),
   decade: 1950
  }));
  const old = makeManifest(oldCandidates, 'old');
  const candidate = oldCandidates[0];
  const rolled = {
   ...startDraft(old, 0),
   currentRoll: { franchiseId: candidate.franchiseId, decade: candidate.decade }
  };
  expect(() => commitPick(rolled, old, candidate.seasonId, 'C')).toThrow('supported era');
  const boundaryCandidates = candidates.map(candidate => ({
   ...candidate,
   seasonId: candidate.seasonId.replace(/:(?:19|20)\d{2}:/, ':1950:'),
   decade: 1950
  }));
  const boundary = makeManifest(boundaryCandidates, 'boundary');
  expect(finish(0, boundary).picks).toHaveLength(SLOTS.length);
 });

 it('validates current replay inputs and isolates random streams', () => {
  const draft = finish();
  draft.battingOrder.reverse();
  draft.starterOrder.reverse();
  const replay = validateReplay(replayInput(draft), manifest);
  expect(replay).toEqual(draft);
  const schedule = randomStream(draft.seed, 'schedule');
  const restoredSchedule = randomStream(replay.seed, 'schedule');
  randomStream(draft.seed, 'draft')();
  expect(Array.from({ length: 162 }, () => schedule())).toEqual(Array.from({ length: 162 }, () => restoredSchedule()));
  expect(() => validateReplay({ ...replayInput(draft), dataVersion: 'new' }, manifest)).toThrow('incompatible');
 });

 it('moves a drafted hitter while preserving a pending roll and replays the exact selected season', () => {
  const flexible = makeManifest(candidates.map(candidate => {
   if (candidate.eligibleSlots.includes('RF') || candidate.eligibleSlots.includes('DH')) {
    return { ...candidate, eligibleSlots: ['RF', 'DH'] as Slot[] };
   }
   return { ...candidate, eligibleSlots: [...candidate.eligibleSlots] };
  }), 'flexible-v1');
  let pending: Draft | undefined;
  for (let seed = 0; seed < 256 && !pending; seed++) {
   let draft = startDraft(flexible, seed);
   while (draft.picks.length < SLOTS.length) {
    draft = rollDraft(draft, flexible);
    const options = availableCandidates(draft, flexible);
    const rfPick = draft.picks.find(pick => pick.slot === 'RF');
    const dhCandidate = options.find(candidate => candidate.eligibleSlots.includes('DH') && candidate.seasonId !== rfPick?.seasonId);
    if (rfPick && dhCandidate && draft.picks.length < SLOTS.length - 1 && draft.picks.every(pick => pick.slot !== 'DH')) {
     pending = draft;
     break;
    }
    const candidate = options[0];
    const slot = legalSlots(draft, candidate, flexible).find(value => value !== 'DH') ??
     legalSlots(draft, candidate, flexible)[0];
    draft = commitPick(draft, flexible, candidate.seasonId, slot);
   }
  }
  expect(pending).toBeDefined();
  const original = pending!.picks.find(pick => pick.slot === 'RF')!;
  const roll = pending!.currentRoll;
  const pickCount = pending!.picks.length;
  const moved = reassignPick(pending!, flexible, original.seasonId, 'DH');
  if (moved.schemaVersion !== 8) throw new Error('Expected current draft');
  expect(moved.currentRoll).toEqual(roll);
  expect(moved.seed).toBe(pending!.seed);
  expect(moved.picks).toHaveLength(pickCount);
  expect(moved.actions.at(-1)).toEqual({ type: 'reassign', seasonId: original.seasonId, slot: 'DH' });
  const target = availableCandidates(moved, flexible)[0];
  expect(legalSlots(moved, target, flexible)).toContain('RF');
  let completed = commitPick(moved, flexible, target.seasonId, 'RF');
  completed = reassignPick(completed, flexible, original.seasonId, 'RF');
  while (completed.picks.length < SLOTS.length) {
   completed = rollDraft(completed, flexible);
   const candidate = availableCandidates(completed, flexible)[0];
   completed = commitPick(completed, flexible, candidate.seasonId, legalSlots(completed, candidate, flexible)[0]);
  }
  expect(decodeReplay(encodeReplay(completed), flexible)).toEqual(completed);
 });

 it('swaps reciprocal hitter assignments without changing chronology or lineup order', () => {
  const flexible = makeManifest(candidates.map(candidate => {
   if (candidate.eligibleSlots.includes('C') || candidate.eligibleSlots.includes('1B')) {
    return { ...candidate, eligibleSlots: ['C', '1B'] as Slot[] };
   }
   return { ...candidate, eligibleSlots: [...candidate.eligibleSlots] };
  }), 'swap-v1');
  const draft = finish(162, flexible);
  const catcher = draft.picks.find(pick => pick.slot === 'C')!;
  const firstBaseman = draft.picks.find(pick => pick.slot === '1B')!;
  const battingOrder = [...draft.battingOrder];
  const starterOrder = [...draft.starterOrder];
  expect(legalReassignments(draft, flexible, catcher.seasonId)).toContainEqual({
   slot: '1B',
   swapWith: firstBaseman.seasonId
  });
  const swapped = reassignPick(draft, flexible, catcher.seasonId, '1B');
  expect(swapped.picks.map(pick => pick.seasonId)).toEqual(draft.picks.map(pick => pick.seasonId));
  expect(swapped.picks.find(pick => pick.seasonId === catcher.seasonId)?.slot).toBe('1B');
  expect(swapped.picks.find(pick => pick.seasonId === firstBaseman.seasonId)?.slot).toBe('C');
  expect(swapped.battingOrder).toEqual(battingOrder);
  expect(swapped.starterOrder).toEqual(starterOrder);
  expect(validateReplay(replayInput(swapped), flexible)).toEqual(swapped);
  expect(reassignPick(swapped, flexible, catcher.seasonId, '1B')).toBe(swapped);
 });

 it('rejects incompatible swaps, non-hitters, and moves that strand completion', () => {
  const selected: Candidate = {
   seasonId: 'selected:1982:AL:A',
   playerId: 'selected',
   franchiseId: 'A',
   decade: 1980,
   eligibleSlots: ['C', '1B']
  };
  const remaining: Candidate = {
   seasonId: 'remaining:1982:AL:B',
   playerId: 'remaining',
   franchiseId: 'B',
   decade: 1980,
   eligibleSlots: ['1B']
  };
  const fillers = SLOTS.filter(slot => slot !== 'C' && slot !== '1B').map((slot, index) => ({
   seasonId: `fixed${index}:1982:AL:T${index}`,
   playerId: `fixed${index}`,
   franchiseId: `F${index}`,
   decade: 1980,
   eligibleSlots: [slot]
  } satisfies Candidate));
  const source = makeManifest([selected, remaining, ...fillers], 'stranding-v1');
  const picked = [selected, ...fillers].map(candidate => ({
   seasonId: candidate.seasonId,
   slot: candidate === selected ? 'C' as const : candidate.eligibleSlots[0] as Slot,
   franchiseId: candidate.franchiseId,
   decade: candidate.decade
  }));
  const draft = { ...startDraft(source, 1), picks: picked };
  expect(() => reassignPick(draft, source, selected.seasonId, '1B')).toThrow('prevent completing');

  const reciprocal = makeManifest([selected, remaining, ...fillers], 'incompatible-swap-v1');
  const starter = fillers.find(candidate => candidate.eligibleSlots.includes('SP1'))!;
  const occupied = {
   ...startDraft(reciprocal, 1),
   picks: [
    { seasonId: selected.seasonId, slot: 'C' as const, franchiseId: 'A', decade: 1980 },
    { seasonId: remaining.seasonId, slot: '1B' as const, franchiseId: 'B', decade: 1980 },
    { seasonId: starter.seasonId, slot: 'SP1' as const, franchiseId: starter.franchiseId, decade: starter.decade }
   ]
  };
  expect(() => reassignPick(occupied, reciprocal, selected.seasonId, '1B')).toThrow('other player');
  expect(() => reassignPick(occupied, reciprocal, selected.seasonId, 'DH')).toThrow('does not qualify');
  expect(() => reassignPick(occupied, reciprocal, starter.seasonId, 'DH')).toThrow('Choose a drafted position player');
  expect(() => reassignPick(occupied, reciprocal, 'not-drafted', 'DH')).toThrow('Choose a drafted position player');
 });

 it('rejects a reassignment that leaves its exact pending roll without a legal pick', () => {
  const selected: Candidate = {
   seasonId: 'selected:1982:AL:A',
   playerId: 'selected',
   franchiseId: 'A',
   decade: 1980,
   eligibleSlots: ['C', '1B']
  };
  const pendingCandidate: Candidate = {
   seasonId: 'pending:1982:AL:P',
   playerId: 'pending',
   franchiseId: 'P',
   decade: 1980,
   eligibleSlots: ['1B']
  };
  const rescue: Candidate = {
   seasonId: 'rescue:1982:AL:Q',
   playerId: 'rescue',
   franchiseId: 'Q',
   decade: 1980,
   eligibleSlots: ['C']
  };
  const fillers = SLOTS.filter(slot => slot !== 'C' && slot !== '1B').map((slot, index) => ({
   seasonId: `pending-fixed${index}:1982:AL:T${index}`,
   playerId: `pending-fixed${index}`,
   franchiseId: `PF${index}`,
   decade: 1980,
   eligibleSlots: [slot]
  } satisfies Candidate));
  const source = makeManifest([selected, pendingCandidate, rescue, ...fillers], 'pending-stranding-v1');
  const draft = {
   ...startDraft(source, 1),
   picks: [selected, ...fillers].map(candidate => ({
    seasonId: candidate.seasonId,
    slot: candidate === selected ? 'C' as const : candidate.eligibleSlots[0] as Slot,
    franchiseId: candidate.franchiseId,
    decade: candidate.decade
   })),
   currentRoll: { franchiseId: 'P', decade: 1980 },
   packs: [{ franchiseId: 'P', decade: 1980 }]
  };
  expect(() => reassignPick(draft, source, selected.seasonId, '1B')).toThrow('current roll');
 });

 it('reserves a scarce relief franchise when evaluating individual picks', () => {
  const open = [
   { seasonId: 'hitter-a:1982:AL:A', playerId: 'hitter-a', franchiseId: 'A', decade: 1980, eligibleSlots: ['C'] },
   { seasonId: 'hitter-b:1982:AL:B', playerId: 'hitter-b', franchiseId: 'B', decade: 1980, eligibleSlots: ['C'] },
   { seasonId: 'reliever-a:1982:AL:A', playerId: 'reliever-a', franchiseId: 'A', decade: 1980, eligibleSlots: ['RP1'] }
  ] satisfies Candidate[];
  const pool = scarcePool(open, ['C', 'RP1']);
  const draft = draftWithOnlySlotsOpen(pool, ['C', 'RP1']);
  expect(legalSlots(draft, open[0], pool)).toEqual([]);
  expect(legalSlots(draft, open[1], pool)).toEqual(['C']);
 });

 it('rejects forged snapshots and malformed or reordered action histories', () => {
  const flexible = makeManifest(candidates.map(candidate => {
   if (candidate.eligibleSlots.includes('C') || candidate.eligibleSlots.includes('1B')) {
    return { ...candidate, eligibleSlots: ['C', '1B'] as Slot[] };
   }
   return { ...candidate, eligibleSlots: [...candidate.eligibleSlots] };
  }), 'forgery-v1');
  const complete = finish(162, flexible);
  const catcher = complete.picks.find(pick => pick.slot === 'C')!;
  const moved = reassignPick(complete, flexible, catcher.seasonId, '1B');
  if (moved.schemaVersion !== 8) throw new Error('Expected current replay');
  const input = replayInput(moved);
  if (input.schemaVersion !== 8) throw new Error('Expected current replay');
  const forgedPick = {
   ...input,
   picks: input.picks.map((pick, index) => index === 0 ? { ...pick, slot: 'DH' as const } : pick)
  };
  expect(() => validateReplay(forgedPick, flexible)).toThrow('snapshot');
  expect(() => validateReplay({ ...input, actions: input.actions.slice(0, -1) }, flexible)).toThrow('snapshot');
  expect(() => validateReplay({ ...input, actions: [...input.actions, input.actions.at(-1)!] }, flexible)).toThrow('Invalid draft action');
  expect(() => validateReplay({ ...input, actions: [input.actions.at(-1)!, ...input.actions.slice(0, -1)] }, flexible)).toThrow();
  expect(() => validateReplay({ ...input, actions: [input.actions[1], input.actions[0], ...input.actions.slice(2)] }, flexible)).toThrow();
  expect(() => validateReplay({ ...input, actions: [input.actions[0], input.actions[0], ...input.actions.slice(1)] }, flexible)).toThrow();
  expect(() => validateReplay({
   ...input,
   actions: [...input.actions.slice(0, -1), { type: 'reassign', seasonId: 'undrafted:1982:AL:X', slot: 'C' }]
  }, flexible)).toThrow('Choose a drafted position player');
  expect(() => validateReplay({ ...input, actions: [...input.actions, { type: 'unknown' }] }, flexible)).toThrow('Invalid draft action');
 });

 it('rejects every pre-cutover replay schema and model at replay, URL, and persistence boundaries', async () => {
  const current = replayInput(finish());
  for (const schemaVersion of [1, 2, 3]) {
   const obsolete = { ...current, schemaVersion };
   expect(() => validateReplay(obsolete, manifest)).toThrow('incompatible');
   const token = btoa(JSON.stringify(obsolete)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
   expect(() => decodeReplay(token, manifest)).toThrow('incompatible');
  }

  const obsoleteModel = { ...current, modelVersion: 'pa-v2' };
  expect(() => validateReplay(obsoleteModel, manifest)).toThrow('incompatible');

  const { db } = await memoryDb();
  const saved = JSON.stringify({ ...current, schemaVersion: 3, modelVersion: 'pa-v2', phase: 'results' });
  await rawSave(db, saved);
  expect(await restoreDraft(db, manifest)).toMatchObject({ kind: 'incompatible' });
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'empty' });
 });

 it('reports an incompatible active save once and allows blocked-storage play', async () => {
  const { db } = await memoryDb();
  const obsolete = JSON.stringify({ ...finish(), schemaVersion: 1 });
  await rawSave(db, obsolete);
  await db.run([{ sql: "INSERT INTO series (id, recorded_at, json) VALUES ('kept', 'synthetic', '{}')" }]);
  expect((await restoreDraft(db, manifest)).kind).toBe('incompatible');
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'empty' });
  expect(await db.all('SELECT id FROM series')).toEqual([{ id: 'kept' }]);
  expect((await restoreDraft(brokenDb, manifest)).kind).toBe('unavailable');
  expect(await persistDraft(brokenDb, finish(), 'simulating')).toContain('Resume unavailable');
 });

 it('keeps a concurrent replacement and reports a failed incompatible cleanup honestly', async () => {
  const { db } = await memoryDb();
  const obsolete = JSON.stringify({ ...finish(), schemaVersion: 1 });
  await rawSave(db, obsolete);
  const replacement = createDraft(manifest, 99);
  const racing: Db = {
   all: db.all,
   run: async statements => {
    await persistDraft(db, replacement, 'stadium');
    await db.run(statements);
   }
  };
  expect((await restoreDraft(racing, manifest)).kind).toBe('incompatible');
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'valid', draft: replacement, phase: 'stadium' });
  await rawSave(db, obsolete);
  expect(await restoreDraft({ all: db.all, run: brokenDb.run }, manifest)).toMatchObject({ kind: 'unavailable', message: expect.stringContaining('could not resume or be cleared') });
  expect(await rawRead(db)).toBe(obsolete);
 });

 it('retires a completed active snapshot only after history succeeds and retains replay access', async () => {
  const { db } = await memoryDb();
  const draft = finish();
  const result = { wins: 90, losses: 72, runsFor: 700, runsAgainst: 600, batting: [], pitching: [], games: [] } as unknown as SeasonResult;
  await persistDraft(db, draft, 'results');
  expect(await saveSeason(brokenDb, draft, result, [], manifest)).toContain('unavailable');
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'valid', draft, phase: 'results' });
  expect(await saveSeason(db, draft, result, [], manifest)).toBeNull();
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'empty' });
  expect(await db.all('SELECT key FROM seasons')).toHaveLength(1);
  expect(decodeReplay(encodeReplay(draft), manifest).picks).toEqual(draft.picks);
  // An earlier phase may remain if the final active-save write failed but history succeeded.
  await persistDraft(db, draft, 'simulating');
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'empty' });
  const replacement = createDraft(manifest, 100);
  await persistDraft(db, replacement, 'stadium');
  expect(await clearCompletedDraft(db, draft)).toBeNull();
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'valid', draft: replacement, phase: 'stadium' });
 });

 it('preserves exact simulation inputs on reload', async () => {
  const { db } = await memoryDb();
  const draft = finish();
  expect(await persistDraft(db, draft, 'simulating')).toBeNull();
  expect(await restoreDraft(db, manifest)).toEqual({ kind: 'valid', draft, phase: 'simulating' });
 });
});
