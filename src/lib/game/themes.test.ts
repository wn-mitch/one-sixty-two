import { describe, expect, it } from 'vitest';
import { classicBoardSource } from './board-source.ts';
import { availableCandidates, commitPick, createDailyDraft, legalSlots, replayInput, rollDraft, validateReplay } from './draft.ts';
import { isTheme, themeAllows, themeFor } from './themes.ts';
import { randomStream } from './random.ts';
import { syntheticStadiumSummaries } from '../sim/fixtures.ts';
import { SLOTS, type Candidate, type Draft, type Manifest, type PlayerBio, type Profile, type Slot } from './types.ts';

function manifestOf(candidates: Candidate[], jackpot: string[] = []): Manifest {
 const franchiseIds = [...new Set(candidates.map(candidate => candidate.franchiseId))];
 return {
  jackpot, bust: [], players: {}, teams: {}, schemaVersion: 1, dataVersion: 'themes-v1', sourceCommit: 'synthetic', candidates,
  franchises: franchiseIds.map(id => ({ id, name: id, decades: [] })),
  chunks: {}, stadiums: syntheticStadiumSummaries(franchiseIds), simulationUrl: '', attributionUrl: '', showcaseUrl: '', archiveUrl: '',
  approximations: [], coverage: [], diagnostics: { excludedBatting: 0, excludedPitching: 0, excludedProfiles: 0, estimatedProfiles: 0, reportUrl: '' },
  attribution: { title: '', credit: '', sourceUrl: '', license: '', licenseUrl: '', sourceCommit: '', changes: '', fullNotice: '' }
 } as Manifest;
}

const season = (seasonId: string, franchiseId: string, eligibleSlots = ['DH'] as Candidate['eligibleSlots']): Candidate =>
 ({ seasonId, playerId: seasonId.split(':')[0], franchiseId, decade: Math.floor(Number(seasonId.split(':')[1]) / 10) * 10, eligibleSlots });

function finish(draft: Draft, data: Manifest): Draft {
 while (draft.picks.length < SLOTS.length) {
  draft = rollDraft(draft, data);
  const candidate = availableCandidates(draft, data)[0];
  draft = commitPick(draft, data, candidate.seasonId, legalSlots(draft, candidate, data)[0]);
 }
 return draft;
}

describe('daily themes', () => {
 it('reads the team that played that season, not the franchise today', () => {
  const seasons = [
   season('a:2007:AL:TBA', 'TBD'), season('b:2008:AL:TBA', 'TBD'), season('c:2021:AL:CLE', 'CLE'),
   season('d:1960:AL:WS1', 'MIN'), season('e:2012:NL:HOU', 'HOU'), season('f:2013:AL:HOU', 'HOU'), season('g:1990:AL:TOR', 'TOR')
  ];
  const data = manifestOf(seasons);
  const dealt = (theme: string) => seasons.filter((_, index) => themeAllows(data, theme)![index]).map(item => item.playerId).join('');
  // The Devil Rays name ended after 2007 and the Indians name is not an old one; the Senators moved.
  expect(dealt('throwback-night')).toBe('ad');
  expect(dealt('circuit:NL')).toBe('e');
  // Toronto reaches the ocean through Hudson Bay; Cleveland's lake does not count.
  expect(dealt('coast-or-toast')).toBe('abefg');
  expect(dealt('saints-and-sinners')).toBe('a');
 });

 it('filters on the finish the card prints as dealt, leaving out finishless team bullpens', () => {
  const seasons: Candidate[] = [
   { ...season('a:1990:AL:NYA', 'NYY'), finish: 'base' }, { ...season('b:1990:AL:NYA', 'NYY'), finish: 'foil' },
   { ...season('c:1990:AL:NYA', 'NYY'), finish: 'emboss' }, { ...season('d:1990:AL:NYA', 'NYY'), finish: 'gem' },
   season('e:1990:AL:NYA', 'NYY', ['BP'])
  ];
  const data = manifestOf(seasons);
  const dealt = (theme: string) => seasons.filter((_, index) => themeAllows(data, theme)![index]).map(item => item.playerId).join('');
  expect(dealt('diamonds-in-the-rough')).toBe('a');
  expect(dealt('shiny:foil')).toBe('b');
  expect(dealt('shiny:emboss')).toBe('c');
 });

 it('keeps Mendoza Line to hitters under .200 and pitchers over a 5.50 ERA, and deals its jackpots from the bust list', () => {
  const seasons: Candidate[] = [
   { ...season('a:1990:AL:NYA', 'NYY'), avg: 0.199 }, { ...season('b:1990:AL:NYA', 'NYY'), avg: 0.2 },
   { ...season('c:1990:AL:NYA', 'NYY', ['SP1', 'SP2', 'SP3']), era: 5.51 }, { ...season('d:1990:AL:NYA', 'NYY', ['CL', 'RP1']), era: 5.5 },
   // A hitter's ERA from mop-up innings does not qualify him.
   { ...season('e:1990:AL:NYA', 'NYY'), avg: 0.25, era: 9 }
  ];
  expect(seasons.filter((_, index) => themeAllows(manifestOf(seasons), 'mendoza-line')![index]).map(item => item.playerId).join('')).toBe('ac');

  // Two qualifiers per slot from different packs; the worse one of each is on the bust list.
  const pool = SLOTS.flatMap((slot, index) => [0, 1].map(copy => {
   const pitcher = !['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'].includes(slot);
   return { ...season(`m${copy}x${index}:19${70 + copy * 10 + (index % 10)}:AL:NYA`, `F${copy}${index}`, [slot]), ...(pitcher ? { era: 6 } : { avg: 0.18 }) };
  }));
  const bust = pool.filter(item => item.playerId.startsWith('m0')).map(item => item.seasonId);
  const data = { ...manifestOf(pool, pool.map(item => item.seasonId)), bust };
  let packs = 0;
  let draft: Draft = { ...createDailyDraft(data, '2026-10-17', 'event'), theme: 'mendoza-line' };
  while (draft.picks.length < SLOTS.length) {
   draft = rollDraft(draft, data);
   const roll = draft.currentRoll!;
   if ('jackpot' in roll) { packs++; expect(roll.jackpot.every(id => bust.includes(id))).toBe(true); }
   const candidate = availableCandidates(draft, data)[0];
   draft = commitPick(draft, data, candidate.seasonId, legalSlots(draft, candidate, data)[0]);
  }
  expect(packs).toBeGreaterThanOrEqual(2);
 });

 it('deals only the theme\'s seasons and lets a narrow pool repeat a franchise from another decade', () => {
  // Four franchises across sixteen packs, one season per pack, beside a Yankee for every slot. Classic's
  // one-per-franchise rule could not fill this roster without the Yankees.
  const packs: [string, string, number][] = [
   ['CLE', 'CLE', 1950], ['CLE', 'CLE', 1960], ['CLE', 'CLE', 1970], ['CLE', 'CLE', 2020],
   ['KCR', 'KCA', 1970], ['KCR', 'KCA', 1980], ['KCR', 'KCA', 1990], ['KCR', 'KCA', 2000],
   ['PIT', 'PIT', 1960], ['PIT', 'PIT', 1970], ['PIT', 'PIT', 1980], ['PIT', 'PIT', 1990],
   ['MIL', 'ML4', 1970], ['MIL', 'ML4', 1980], ['MIL', 'ML4', 1990], ['MIL', 'MIL', 2000]
  ];
  const jobs = SLOTS.map((slot, index) => {
   const [franchise, team, decade] = packs[index];
   return season(`job${index}:${decade + 5}:AL:${team}`, franchise, [slot]);
  });
  const yankees = SLOTS.map((slot, index) => season(`nyy${index}:1975:AL:NYA`, 'NYY', [slot]));
  const data = manifestOf([...jobs, ...yankees]);
  const event = finish({ ...createDailyDraft(data, '2026-10-17', 'event'), theme: 'jobs-draft' }, data);
  expect(event.picks.map(pick => pick.seasonId).sort()).toEqual(jobs.map(item => item.seasonId).sort());
  expect(validateReplay(replayInput(event), data).picks).toEqual(event.picks);
 });

 it('reads ages as of June 30, team records by season, and careers from the player table', () => {
  const seasons = [season('a:1990:AL:NYA', 'NYY'), season('b:1990:AL:NYA', 'NYY'), season('c:1990:AL:BOS', 'BOS'), season('d:1990:AL:BOS', 'BOS')];
  const bio: PlayerBio = { bats: 'R', throws: 'R', country: 'USA', debut: 1985, final: 1995, franchises: 1 };
  const players: Record<string, PlayerBio> = {
   // Born June 1966: 24 on June 30, 1990. Born July 1965: still 24.
   a: { ...bio, birthYear: 1966, birthMonth: 6, bats: 'B' }, b: { ...bio, birthYear: 1965, birthMonth: 7, franchises: 6 },
   // Born June 1965: 25. Still active, so never a one-club man.
   c: { ...bio, birthYear: 1965, birthMonth: 6, final: 2025, throws: 'L' }, d: { ...bio, birthMonth: 3, country: 'D.R.', bats: 'L' }
  };
  const data = {
   ...manifestOf(seasons),
   players,
   teams: { '1990:NYA': { w: 67, l: 95 }, '1990:BOS': { w: 88, l: 74, pennant: true as const, ws: true as const } }
  };
  const dealt = (theme: string) => seasons.filter((_, index) => themeAllows(data, theme)![index]).map(item => item.playerId).join('');
  expect(dealt('young-guns')).toBe('ab');
  expect(dealt('one-club-man')).toBe('ad');
  expect(dealt('journeyman')).toBe('b');
  // These are all hitters: a switch hitter counts, a lefty arm alone doesn't.
  expect(dealt('southpaws')).toBe('ad');
  // A two-way player who bats left and throws right still qualifies as a hitter in Southpaws.
  const twoWay = season('ohtani:2023:AL:ANA', 'LAA', ['DH', 'SP1']);
  const twoWayData = { ...manifestOf([twoWay]), players: { ohtani: { ...bio, bats: 'L' as const, throws: 'R' as const } } };
  expect(themeAllows(twoWayData, 'southpaws')![0]).toBe(1);
  expect(dealt('passport-stamp')).toBe('d');
  expect(dealt('lovable-losers')).toBe('ab');
  expect(dealt('postseason:champions')).toBe('cd');
  expect(dealt('postseason:runners-up')).toBe('');
  // A random draw that lands on Birthday Month takes the month from the date, not from the stream.
  const birthday = (date: string) => {
   let tries = 0;
   while (true) { const id = themeFor(() => (tries++ % 997) / 997, date); if (id.startsWith('birthday-month')) return id; }
  };
  expect(birthday('2026-03-05')).toBe('birthday-month:3');
  expect(birthday('2026-11-30')).toBe('birthday-month:11');
 });

 it('picks a built theme and a variant from the seed, and accepts only those', () => {
  const random = randomStream(162, 'theme');
  for (let day = 0; day < 200; day++) expect(isTheme(themeFor(random, '2026-10-17'))).toBe(true);
  expect(isTheme('circuit:AL')).toBe(true);
  expect(isTheme('circuit')).toBe(false);
  expect(isTheme('farm-system:AL')).toBe(false);
  expect(isTheme('dynasty-day:XYZ')).toBe(false);
 });

 it('completes a unique: player theme (Dynasty Day) and exposes repeat-franchise offers through classicBoardSource', () => {
  const yankees = SLOTS.map((slot, index) => season(`nyy${index}:1975:AL:NYA`, 'NYY', [slot]));
  const redSox = [season('bos0:1975:AL:BOS', 'BOS', ['C'])];
  const data = manifestOf([...yankees, ...redSox]);
  const profiles: Profile[] = data.candidates.map(candidate => ({
   seasonId: candidate.seasonId, playerId: candidate.playerId, displayName: candidate.playerId,
   year: 1975, league: 'AL', teamId: candidate.franchiseId === 'NYY' ? 'NYA' : 'BOS',
   franchiseId: candidate.franchiseId, historicalTeam: candidate.franchiseId,
   decade: candidate.decade, eligibleSlots: candidate.eligibleSlots
  } as unknown as Profile));

  let draft: Draft = { ...createDailyDraft(data, '2026-10-17', 'event'), theme: 'dynasty-day:NYY' };
  for (let pick = 0; pick < SLOTS.length; pick++) {
   draft = rollDraft(draft, data);
   const source = classicBoardSource(draft, data, profiles);
   // Every rolled pack offers only allowed NYY seasons and never empties after the first NYY pick.
   expect(source.offer.length).toBeGreaterThan(0);
   expect(source.offer.every(profile => profile.franchiseId === 'NYY')).toBe(true);
   const chosen = source.offer.find(profile => source.viable(profile.seasonId))!;
   expect(chosen).toBeDefined();
   draft = commitPick(draft, data, chosen.seasonId, source.destinations(chosen.seasonId)[0] as Slot);
  }
  expect(draft.picks).toHaveLength(SLOTS.length);
  expect(validateReplay(replayInput(draft), data).picks).toEqual(draft.picks);
 });

 it('handles witness repair, augmenting-path fallback, and dead-end rejection on a tight pool', () => {
  const fixed = SLOTS.slice(2).map((slot, index) => season(`fix${index}:1980:AL:T${index}`, `F${index + 10}`, [slot]));
  const baseDraft: Draft = {
   ...createDailyDraft(manifestOf(fixed), '2026-10-17', 'event'),
   theme: 'farm-system',
   picks: fixed.map((item, index) => ({
    slot: SLOTS[index + 2], seasonId: item.seasonId, franchiseId: item.franchiseId, decade: item.decade
   }))
  };
  // With p0(NYY: C,1B), p1(BOS: C), p2(LAD: 1B): p0 is viable at both C and 1B via witness repair / swap.
  const swapData = manifestOf([
   ...fixed,
   season('p0:1980:AL:NYA', 'NYY', ['C', '1B']),
   season('p1:1980:AL:BOS', 'BOS', ['C']),
   season('p2:1980:AL:LAD', 'LAD', ['1B'])
  ]);
  expect(legalSlots(baseDraft, swapData.candidates.find(c => c.seasonId === 'p0:1980:AL:NYA')!, swapData)).toEqual(['C', '1B']);
  // Without p1(BOS: C), taking pdead(NYY: 1B) consumes NYY and blocks p0(NYY: C,1B), leaving nobody for C.
  const deadData = manifestOf([
   ...fixed,
   season('p0:1980:AL:NYA', 'NYY', ['C', '1B']),
   season('p2:1980:AL:LAD', 'LAD', ['1B']),
   season('pdead:1980:AL:NYA', 'NYY', ['1B'])
  ]);
  expect(legalSlots(baseDraft, deadData.candidates.find(c => c.seasonId === 'p0:1980:AL:NYA')!, deadData)).toEqual(['C']);
  expect(legalSlots(baseDraft, deadData.candidates.find(c => c.seasonId === 'pdead:1980:AL:NYA')!, deadData)).toEqual([]);
 });
});
