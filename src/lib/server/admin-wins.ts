import { runCount, winsAtShare, type WinDistribution } from '../game/win-distribution.ts';
import { database, type DailyBindings } from './daily-standings.ts';
import { loadCurrentDataVersion } from './replays.ts';

/** Summary numbers for one set of season records. */
export interface WinStats {
	runs: number;
	devices: number;
	mean: number;
	median: number;
	/** The wins the best tenth of runs reached. */
	top10: number;
	best: number;
	/** Seasons of 150 wins or more, and perfect 162-0 seasons. */
	over150: number;
	perfect: number;
}

export interface ParkWins extends WinStats {
	stadium: string;
	name: string;
	distribution: [number, number][];
}

/** One device's seasons: every own season at a home park, and its daily runs. */
export interface PlayerWins {
	deviceShort: string;
	/** The latest daily board name the device sent, and whether the board shows it. */
	name: string | null;
	nameState: string | null;
	runs: number;
	mean: number;
	best: number;
	over150: number;
	perfect: number;
	parks: number;
	lastPlayed: string;
	dailies: number;
	dailyBest: number | null;
	dailyMean: number | null;
	/** Place by best season, then mean wins; ties share the better place. */
	rank: number;
}

export interface RecordRun {
	deviceShort: string;
	name: string | null;
	stadium: string;
	park: string;
	wins: number;
	replayId: string;
	submittedAt: string;
}

export interface AdminWinsData {
	generatedAt: string;
	overall: WinStats & { distribution: [number, number][] };
	parks: ParkWins[];
	players: PlayerWins[];
	records: RecordRun[];
}

/** Rows that count: retained runs from devices not banned. */
const NOT_BANNED = 'device NOT IN (SELECT device FROM devices WHERE banned_at IS NOT NULL)';
const PLAYER_LIMIT = 200;
const RECORD_LIMIT = 25;

function stats(distribution: WinDistribution, devices: number): WinStats {
	const runs = runCount(distribution);
	const total = distribution.reduce((sum, [wins, count]) => sum + wins * count, 0);
	return {
		runs, devices,
		mean: runs ? total / runs : 0,
		median: winsAtShare(distribution, 0.5) ?? 0,
		top10: winsAtShare(distribution, 0.1) ?? 0,
		best: distribution.reduce((best, [wins]) => Math.max(best, wins), 0),
		over150: distribution.reduce((sum, [wins, count]) => sum + (wins >= 150 ? count : 0), 0),
		perfect: distribution.reduce((sum, [wins, count]) => sum + (wins === 162 ? count : 0), 0)
	};
}

/** Park names from the deployed manifest; an unknown or retired park keeps its id. */
async function parkNames(bindings: DailyBindings): Promise<Map<string, string>> {
	try {
		const version = await loadCurrentDataVersion(bindings.ASSETS);
		const response = await bindings.ASSETS.fetch(`https://162-zero.internal/data/${version}/manifest.json`);
		const manifest = await response.json() as { stadiums?: { ref: { id: string }; name: string }[] };
		return new Map((manifest.stadiums ?? []).map(stadium => [stadium.ref.id, stadium.name]));
	} catch {
		return new Map();
	}
}

/**
 * Season records across every retained run (`stadium_runs`, 90 days, every game version): the overall spread,
 * each home park's, each device's record and place, and the best single seasons.
 */
export async function loadAdminWins(bindings: DailyBindings, now = new Date()): Promise<AdminWinsData> {
	const db = await database(bindings);
	const [names, parkRows, parkDevices, overallDevices, playerRows, dailyRows, nameRows, recordRows] = await Promise.all([
		parkNames(bindings),
		db.prepare(`SELECT stadium, wins, COUNT(*) AS count FROM stadium_runs WHERE ${NOT_BANNED} GROUP BY stadium, wins`)
			.all<{ stadium: string; wins: number; count: number }>(),
		db.prepare(`SELECT stadium, COUNT(DISTINCT device) AS devices FROM stadium_runs WHERE ${NOT_BANNED} GROUP BY stadium`)
			.all<{ stadium: string; devices: number }>(),
		db.prepare(`SELECT COUNT(DISTINCT device) AS devices FROM stadium_runs WHERE ${NOT_BANNED}`).first<{ devices: number }>(),
		db.prepare(`SELECT device, COUNT(*) AS runs, AVG(wins) AS mean, MAX(wins) AS best, SUM(wins >= 150) AS over150, SUM(wins = 162) AS perfect,
			COUNT(DISTINCT stadium) AS parks, MAX(submitted_at) AS last_played,
			RANK() OVER (ORDER BY MAX(wins) DESC, AVG(wins) DESC) AS rank
			FROM stadium_runs WHERE ${NOT_BANNED} GROUP BY device ORDER BY rank, runs DESC LIMIT ${PLAYER_LIMIT}`)
			.all<{ device: string; runs: number; mean: number; best: number; over150: number; perfect: number; parks: number; last_played: string; rank: number }>(),
		db.prepare(`SELECT device, COUNT(*) AS dailies, MAX(wins) AS best, AVG(wins) AS mean FROM daily_submissions
			WHERE kind = 'classic' AND status NOT IN ('rejected', 'retired') AND ${NOT_BANNED} GROUP BY device`)
			.all<{ device: string; dailies: number; best: number; mean: number }>(),
		db.prepare(`SELECT device, name, name_state FROM (SELECT device, name, name_state,
			ROW_NUMBER() OVER (PARTITION BY device ORDER BY date DESC) AS latest FROM daily_submissions WHERE name IS NOT NULL) WHERE latest = 1`)
			.all<{ device: string; name: string; name_state: string }>(),
		db.prepare(`SELECT device, stadium, wins, replay_id, submitted_at FROM stadium_runs WHERE ${NOT_BANNED}
			ORDER BY wins DESC, submitted_at ASC LIMIT ${RECORD_LIMIT}`)
			.all<{ device: string; stadium: string; wins: number; replay_id: string; submitted_at: string }>()
	]);

	const park = (id: string) => names.get(id) ?? id;
	const byPark = new Map<string, [number, number][]>();
	for (const row of parkRows.results) {
		const list = byPark.get(row.stadium) ?? [];
		list.push([row.wins, row.count]);
		byPark.set(row.stadium, list);
	}
	const devicesAt = new Map(parkDevices.results.map(row => [row.stadium, row.devices]));
	const overallCounts = new Map<number, number>();
	for (const row of parkRows.results) overallCounts.set(row.wins, (overallCounts.get(row.wins) ?? 0) + row.count);
	const overall = [...overallCounts].sort((a, b) => b[0] - a[0]);

	const dailies = new Map(dailyRows.results.map(row => [row.device, row]));
	const named = new Map(nameRows.results.map(row => [row.device, row]));
	const short = (device: string) => device.slice(0, 8);

	return {
		generatedAt: now.toISOString(),
		overall: { ...stats(overall, overallDevices?.devices ?? 0), distribution: overall },
		parks: [...byPark].map(([stadium, distribution]) => {
			distribution.sort((a, b) => b[0] - a[0]);
			return { stadium, name: park(stadium), distribution, ...stats(distribution, devicesAt.get(stadium) ?? 0) };
		}).sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name)),
		players: playerRows.results.map(row => {
			const daily = dailies.get(row.device);
			const name = named.get(row.device);
			return {
				deviceShort: short(row.device), name: name?.name ?? null, nameState: name?.name_state ?? null,
				runs: row.runs, mean: row.mean, best: row.best, over150: row.over150, perfect: row.perfect, parks: row.parks,
				lastPlayed: row.last_played, dailies: daily?.dailies ?? 0, dailyBest: daily?.best ?? null, dailyMean: daily?.mean ?? null, rank: row.rank
			};
		}),
		records: recordRows.results.map(row => ({
			deviceShort: short(row.device), name: named.get(row.device)?.name ?? null, stadium: row.stadium, park: park(row.stadium),
			wins: row.wins, replayId: row.replay_id, submittedAt: row.submitted_at
		}))
	};
}
