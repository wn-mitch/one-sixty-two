import type { Manifest, PlayerBio, Profile, TeamRecord } from '../../src/lib/game/types.ts';
import type { Tables } from './counts.ts';

/** Awards that make a season an Award Show season, beside any All-Star selection. */
const HONORS = new Set(['Most Valuable Player', 'Cy Young Award']);
/** The last season in the source; a player who played in it is still active. */
const LAST_SEASON = 2025;

const year = (date: string | undefined): number | null => {
	const value = Number(date?.slice(0, 4));
	return Number.isInteger(value) && value > 0 ? value : null;
};
const initial = (name: string): string => name.normalize('NFD').replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase();

/**
 * Biography and team results for the bio and team-result themes: each pool player's birth, debut, career
 * franchises and Hall of Fame plaque; each pool team-season's record and postseason; and the seasons
 * honored with an MVP, a Cy Young or an All-Star selection, as `playerId:year`.
 */
export function buildBios(tables: Tables, candidates: readonly Profile[]): { players: Manifest['players']; teams: Manifest['teams']; honored: Set<string> } {
	const franchiseOf = new Map(tables.Teams.map(row => [`${row.yearID}:${row.teamID}`, row.franchID]));
	const careers = new Map<string, Set<string>>();
	for (const row of tables.Appearances) {
		const franchise = franchiseOf.get(`${row.yearID}:${row.teamID}`);
		if (!franchise) continue;
		let set = careers.get(row.playerID);
		if (!set) careers.set(row.playerID, set = new Set());
		set.add(franchise);
	}
	const famers = new Set(tables.HallOfFame.filter(row => row.inducted === 'Y' && row.category === 'Player').map(row => row.playerID));
	const people = new Map(tables.People.map(row => [row.playerID, row]));
	const pool = new Set(candidates.filter(profile => !profile.bullpen).map(profile => profile.playerId));
	const players: Record<string, PlayerBio> = {};
	for (const id of [...pool].sort()) {
		const person = people.get(id);
		if (!person) continue;
		const born = Number(person.birthYear), month = Number(person.birthMonth);
		const first = initial(person.nameFirst ?? ''), last = initial(person.nameLast ?? '');
		players[id] = {
			bats: person.bats === 'L' || person.bats === 'R' || person.bats === 'B' ? person.bats : '',
			throws: person.throws === 'L' || person.throws === 'R' ? person.throws : '',
			...(Number.isInteger(born) && born > 0 ? { birthYear: born } : {}),
			...(Number.isInteger(month) && month >= 1 && month <= 12 ? { birthMonth: month } : {}),
			country: person.birthCountry ?? '',
			debut: year(person.debut) ?? 0,
			final: year(person.finalGame) ?? LAST_SEASON,
			franchises: careers.get(id)?.size ?? 0,
			...(famers.has(id) ? { hof: true as const } : {}),
			...(first && first === last ? { alliterative: true as const } : {})
		};
	}
	const codes = new Set(candidates.map(profile => profile.seasonId.split(':').slice(1).filter((_, index) => index !== 1).join(':')));
	const teams: Record<string, TeamRecord> = {};
	for (const row of tables.Teams) {
		const key = `${row.yearID}:${row.teamID}`;
		if (!codes.has(key)) continue;
		const w = Number(row.W), l = Number(row.L);
		if (!Number.isFinite(w) || !Number.isFinite(l)) continue;
		const ws = row.WSWin === 'Y', pennant = row.LgWin === 'Y';
		teams[key] = { w, l, ...(ws ? { ws: true as const } : {}), ...(pennant ? { pennant: true as const } : {}) };
	}
	const honored = new Set([
		...tables.AwardsPlayers.filter(row => HONORS.has(row.awardID)).map(row => `${row.playerID}:${row.yearID}`),
		...tables.AllstarFull.map(row => `${row.playerID}:${row.yearID}`)
	]);
	return { players, teams, honored };
}
