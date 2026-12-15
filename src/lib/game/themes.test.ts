import { describe, expect, it } from 'vitest';
import { availableCandidates, commitPick, createDailyDraft, legalSlots, replayInput, rollDraft, validateReplay } from './draft.ts';
import { isTheme, themeAllows, themeFor } from './themes.ts';
import { randomStream } from './random.ts';
import { syntheticStadiumSummaries } from '../sim/fixtures.ts';
import { SLOTS, type Candidate, type Draft, type Manifest } from './types.ts';

function manifestOf(candidates: Candidate[], jackpot: string[] = []): Manifest {
 const franchiseIds = [...new Set(candidates.map(candidate => candidate.franchiseId))];
 return {
  jackpot, bust: [], schemaVersion: 1, dataVersion: 'themes-v1', sourceCommit: 'synthetic', candidates,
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

 it('picks a built theme and a variant from the seed, and accepts only those', () => {
  const random = randomStream(162, 'theme');
  for (let day = 0; day < 200; day++) expect(isTheme(themeFor(random))).toBe(true);
  expect(isTheme('circuit:AL')).toBe(true);
  expect(isTheme('circuit')).toBe(false);
  expect(isTheme('farm-system:AL')).toBe(false);
  expect(isTheme('dynasty-day:XYZ')).toBe(false);
 });
});
