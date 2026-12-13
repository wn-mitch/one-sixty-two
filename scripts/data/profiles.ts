import { compareId, HITTER_SLOTS, POSITIONS, RELIEF_SLOTS, type Franchise, type Position, type Profile, type Slot } from '../../src/lib/game/types.ts';
import { contactRecord } from '../../src/lib/sim/contact-profile.ts';
import { battingEvents, pitchingEvents, prepareRates, translateBatting } from '../../src/lib/sim/rates.ts';
import { buildBaselines, type Baselines } from './baselines.ts';
import { inEra, leagueKey, numberField, teamKey, type Row, type Tables } from './counts.ts';
import { applyFielding, buildFielding, type FieldingData } from './fielding.ts';

export interface CompiledProfiles {
 profiles: Profile[]; candidates: Profile[]; franchises: Franchise[]; currentTeams: Row[];
 baselines: Baselines; fielding: FieldingData; diagnostics: string[];
}
const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
/** First season in which the sacrifice fly was scored separately and excluded from at-bats. */
const SACRIFICE_FLY_RULE_YEAR = 1954;

export function compileProfiles(tables: Tables): CompiledProfiles {
 const currentTeams = tables.Teams.filter(row => row.yearID === '2025' && (row.lgID === 'AL' || row.lgID === 'NL')).sort((a, b) => compareId(a.franchID, b.franchID));
 if (currentTeams.length !== 30 || new Set(currentTeams.map(row => row.franchID)).size !== 30) throw new Error('Expected thirty distinct current franchises');
 const current = new Set(currentTeams.map(row => row.franchID));
 const franchiseHistory = new Set(tables.TeamsFranchises.map(row => row.franchID));
 const teams = new Map<string, Row>();
 for (const row of tables.Teams.filter(inEra)) {
  if (teams.has(teamKey(row))) throw new Error(`Duplicate team key: ${teamKey(row)}`);
  if (!franchiseHistory.has(row.franchID)) throw new Error(`Unknown franchise mapping: ${teamKey(row)}`);
  teams.set(teamKey(row), row);
 }
 for (const table of ['Batting', 'Pitching', 'Fielding', 'FieldingOFsplit', 'Appearances']) {
  for (const row of tables[table]) {
   if (inEra(row) && !teams.has(teamKey(row))) throw new Error(`Missing ${table} team mapping: ${row.playerID}:${teamKey(row)}`);
  }
 }
 const baselines = buildBaselines(tables);
 const fielding = buildFielding(tables);
 const diagnostics = baselines.diagnostics;
 const people = new Map(tables.People.map(row => [row.playerID, row]));
 const profiles: Profile[] = [];
 const ids = [...new Set([...baselines.batters.keys(), ...baselines.pitchers.keys()])].sort(compareId);
 for (const id of ids) {
  const batter = baselines.batters.get(id);
  const pitcher = baselines.pitchers.get(id);
  const row = (batter ?? pitcher)!.group.row;
  const team = teams.get(teamKey(row))!;
  if (!current.has(team.franchID)) continue;
  const person = people.get(row.playerID);
  if (!person?.nameFirst || !person.nameLast) { diagnostics.push(`${id}: profile excluded: missing display identity`); continue; }
  const teamGames = numberField(team, 'G');
  if (!teamGames) { diagnostics.push(`${id}: profile excluded: invalid team games`); continue; }
  const league = baselines.leagues.get(leagueKey(row))!;
  const profile: Profile = {
   seasonId: id, playerId: row.playerID, displayName: `${person.nameFirst} ${person.nameLast}`, franchiseId: team.franchID,
   teamId: row.teamID, year: Number(row.yearID), league: row.lgID, historicalTeam: team.name, teamGames,
   bats: ['L', 'R', 'B'].includes(person.bats) ? person.bats : '', throws: ['L', 'R'].includes(person.throws) ? person.throws : '',
   eligibleSlots: [], primaryHitterSlot: null, appearances: {}, fielding: {}, defense: { positions: {} },
   speed: 0.5, stealAttempt: clamp(league.stealAttempt, 0, 0.25), stealSuccess: league.stealSuccess, doublePlay: league.doublePlay, estimatedFields: []
  };
  if (!profile.bats) profile.estimatedFields.push('bats.neutral');
  if (!profile.throws) profile.estimatedFields.push('throws.neutral');
  applyFielding(profile, fielding);
  if (batter) {
   profile.batting = { ...batter.counts };
   const park = Math.sqrt(parkFactor(team, 'BPF', profile));
   profile.battingRates = translateBatting(battingEvents(batter.counts), league.batting, baselines.target, park);
   const missing = batter.group.missing;
   // Before 1954 the sacrifice fly was not a scoring category: a run-scoring fly counted as an at-bat,
   // so zero is the season's real count and OBP and OPS are measured, not estimated.
   if (missing.has('SF') && profile.year >= SACRIFICE_FLY_RULE_YEAR) profile.estimatedFields.push('batting.SF.estimated');
   if (missing.has('SB') || missing.has('CS')) {
    profile.estimatedFields.push('baserunning.league');
    const opportunities = batter.counts.H + batter.counts.BB + batter.counts.HBP;
    profile.batting.SB = opportunities * league.stealAttempt * league.stealSuccess;
    profile.batting.CS = opportunities * league.stealAttempt * (1 - league.stealSuccess);
   } else {
    const singles = batter.counts.H - batter.counts.doubles - batter.counts.triples - batter.counts.HR;
    profile.stealAttempt = stealChance((batter.counts.SB + batter.counts.CS) / Math.max(1, singles + batter.counts.BB + batter.counts.HBP));
    const success = (batter.counts.SB + 10 * league.stealSuccess) / (batter.counts.SB + batter.counts.CS + 10);
    profile.stealSuccess = Math.min(0.95, odds(success) * odds(baselines.targetStealSuccess) / odds(league.stealSuccess) / (1 + odds(success) * odds(baselines.targetStealSuccess) / odds(league.stealSuccess)));
   }
   if (missing.has('GIDP')) profile.estimatedFields.push('doublePlay.league');
   else {
    const outs = battingEvents(batter.counts)[7];
    profile.doublePlay = outs > 0 ? clamp(4 * batter.counts.GIDP / outs, 0, 0.4) : 0;
   }
   if (batter.counts.PA >= 200) {
    profile.eligibleSlots = POSITIONS.filter(position => (profile.appearances[position] ?? 0) >= 10);
    profile.eligibleSlots.push('DH');
    const eligibleHitterSlots = HITTER_SLOTS.filter(slot => profile.eligibleSlots.includes(slot));
    let primary = eligibleHitterSlots[0] ?? 'DH';
    for (const slot of eligibleHitterSlots.slice(1)) {
     if ((profile.appearances[slot] ?? 0) > (profile.appearances[primary] ?? 0)) primary = slot;
    }
    profile.primaryHitterSlot = primary;
   } else if (profile.primaryHitterSlot === null) profile.primaryHitterSlot = 'DH';
  } else profile.primaryHitterSlot = null;
  if (pitcher) {
   profile.pitching = { ...pitcher.counts };
   profile.pitchingRates = prepareRates(pitchingEvents(pitcher.counts, league.hitShares), league.pitching, baselines.target, parkFactor(team, 'PPF', profile));
   profile.estimatedFields.push('pitching.allowedExtraBaseHits.league');
   for (const field of pitcher.group.missing) profile.estimatedFields.push(`pitching.${field}.estimated`);
   const counts = pitcher.counts;
   if (counts.GS >= 10 && counts.IPouts >= 180 && counts.GS / counts.G >= 0.6) profile.eligibleSlots.push('SP1', 'SP2', 'SP3');
   if (counts.IPouts >= 60 && counts.G > 0 && counts.GS / counts.G <= 0.2) profile.eligibleSlots.push('CL', ...RELIEF_SLOTS);
  }
  profile.contact = contactRecord(profile);
  profiles.push(profile);
 }
 const speedPopulation = profiles.filter(profile => profile.batting && profile.batting.PA >= 200).map(profile => (profile.batting!.SB + profile.batting!.CS) / Math.max(1, profile.batting!.H + profile.batting!.BB + profile.batting!.HBP)).sort((a, b) => a - b);
 for (const profile of profiles) {
  if (!profile.batting || profile.estimatedFields.includes('baserunning.league')) { profile.estimatedFields.push('speed.league'); continue; }
  const count = profile.batting;
  profile.speed = percentile(speedPopulation, (count.SB + count.CS) / Math.max(1, count.H + count.BB + count.HBP));
 }
 const candidates = profiles.filter(profile => profile.eligibleSlots.length > 0);
 const franchises = currentTeams.map(team => ({ id: team.franchID, name: team.name, decades: [...new Set(candidates.filter(profile => profile.franchiseId === team.franchID).map(profile => Math.floor(profile.year / 10) * 10))].sort((a, b) => a - b) }));
 return { profiles, candidates, franchises, currentTeams, baselines, fielding, diagnostics };
}

const odds = (p: number): number => p / (1 - p);
// Attempts per time reaching first by single, walk or hit batter -> the engine's per-plate-appearance chance a
// runner on first goes, measured in native seasons (standard rules steal only second).
const STEAL_CURVE: [number, number][] = [[0, 0], [0.1, 0.096], [0.25, 0.21], [0.4, 0.33], [0.6, 0.47], [0.95, 0.59]];
function stealChance(perReach: number): number {
 for (let i = 1; i < STEAL_CURVE.length; i++) {
  const [p0, a0] = STEAL_CURVE[i - 1], [p1, a1] = STEAL_CURVE[i];
  if (perReach <= a1) return p0 + (p1 - p0) * (perReach - a0) / (a1 - a0);
 }
 return 0.95;
}

function parkFactor(team: Row, column: string, profile: Profile): number {
 const raw = team[column];
 if (!raw?.trim()) { profile.estimatedFields.push(`${column}.neutral`); return 1; }
 const value = Number(raw);
 if (!Number.isFinite(value) || value <= 0) throw new Error(`Invalid ${column}: ${teamKey(team)}`);
 return value / 100;
}

export function percentile(sorted: number[], value: number): number {
 if (!sorted.length) throw new Error('Empty speed population');
 let low = 0, high = sorted.length;
 while (low < high) { const mid = (low + high) >>> 1; if (sorted[mid] < value) low = mid + 1; else high = mid; }
 const first = low;
 high = sorted.length;
 while (low < high) { const mid = (low + high) >>> 1; if (sorted[mid] <= value) low = mid + 1; else high = mid; }
 return clamp((first + low - 1) / (2 * Math.max(1, sorted.length - 1)), 0, 1);
}

export function opponentSlots(profile: Profile): Slot[] {
 return profile.batting && profile.batting.PA > 0 ? [...POSITIONS.filter(position => (profile.appearances[position] ?? 0) >= 1), 'DH'] : [];
}
