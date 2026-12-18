import type { Db } from '../storage/sql.ts';
import { THEME_PREFIX } from '../share/style.ts';
import { decodeReplay, storeReplay } from './share.ts';
import type { Manifest } from './types.ts';
import type { DailyKind } from './daily.ts';
import type { MonthlyStanding } from './monthly.ts';

/** Why the server's filter refused a board name. */
export type NameRefusal = 'length' | 'characters' | 'link' | 'blocked';

export interface DailyStanding { rank: number; total: number; topPercent: number }

/** A day's standings as this device shows them: where its run stands and the spread of every counted run. */
export interface DailyStandingsView {
	date: string;
	/** Which of the day's dailies; absent means the classic daily. */
	kind?: DailyKind;
	wins: number;
	standing: DailyStanding;
	total: number;
	/** Counted runs at each win total, best first, as `[wins, count]`. */
	distribution: [number, number][];
	/** The day's grace period has ended, so the numbers are final. */
	final: boolean;
	/** This run's public id on the day's board, once the server has answered a submission. */
	entry: string | null;
	/** The board name the server holds for this run; null lists it as Anonymous. */
	name: string | null;
	/** Why the name just sent was refused, so the run stays Anonymous until another is accepted; null when none was refused. */
	nameRefusal: NameRefusal | null;
	/** The day's named board: verified runs only, best first. */
	board: DailyBoardRow[];
	/** This device's month on the Ball Knower board, once loaded. */
	month?: MonthlyStanding | null;
}

/** One row of a day's named board. */
export interface DailyBoardRow {
	entry: string;
	/** Null shows as Anonymous. */
	name: string | null;
	/** Chosen share-theme club id ('ATL', etc.), or null before the player picks one in the Shop. */
	team?: string | null;
	wins: number;
	losses: number;
	runDiff: number;
	runsFor: number;
	runsAgainst: number;
	topWar: DailyWarCard[] | null;
	replayId: string | null;
	/** Verified runs that drafted this exact roster and orders on the same versions. */
	copies: number;
}

export interface DailyWarCard {
	seasonId: string;
	playerId: string;
	name: string;
	year: number;
	franchiseId: string;
	slot: string;
	war: number;
}

/** A day's standings for any viewer: the spread of every counted run and the named board. */
export interface DailyBoardView {
	date: string;
	total: number;
	distribution: [number, number][];
	final: boolean;
	board: DailyBoardRow[];
	/** When the server last verified a run that day. */
	checkedAt: string | null;
}

/** Rows on the named board; a run ranked within this many is told it joins once checked. */
export const BOARD_SIZE = 25;

type FetchBoundary = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Answers that mean the run can never count; anything else (offline, 429, 5xx) is retried on the next view. */
const REFUSED = new Set([400, 404, 409]);

/** This device's standings token, made on first use: 128 random bits as 22 base64url characters. */
export async function deviceToken(db: Db): Promise<string> {
	const read = async () => (await db.all<{ token: string }>('SELECT token FROM device_identity WHERE id = 1'))[0]?.token;
	const existing = await read();
	if (existing) return existing;
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	// Two tabs may race; the first token stored is the device's.
	await db.run([{ sql: 'INSERT INTO device_identity (id, token) VALUES (1, ?) ON CONFLICT (id) DO NOTHING', bind: [token] }]);
	return (await read())!;
}

/** Extracts a club id (`'ATL'`) from a stored share theme (`'theme:ATL'`), or null. */
export function teamFromTheme(theme: string | null | undefined): string | null {
	return theme && theme.startsWith(THEME_PREFIX) ? theme.slice(THEME_PREFIX.length) : null;
}

/** This device's currently equipped share-theme club id, or null. */
export async function equippedTeam(db: Db): Promise<string | null> {
	try {
		const [row] = await db.all<{ theme: string | null }>('SELECT theme FROM share_style WHERE id = 1');
		return teamFromTheme(row?.theme);
	} catch {
		return null;
	}
}

/** Best-effort sync of this device's chosen club icon to the daily/monthly leaderboards. */
export async function syncBoardTeam(db: Db, theme: string | null | undefined, origin: string, fetcher: FetchBoundary = fetch): Promise<void> {
	try {
		await fetcher(new URL('/api/daily/team', origin), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ token: await deviceToken(db), team: teamFromTheme(theme) })
		});
	} catch { /* offline or unavailable; next daily submission syncs it */ }
}

interface FinishedDaily {
	submission: 'accepted' | 'rejected' | null;
	board_entry: string | null;
	board_name: string | null;
	replay: string | null;
	wins: number;
	losses: number;
	runs_scored: number | null;
	runs_allowed: number | null;
}

/**
 * Submits the day's first finished season to the standings, or refreshes an accepted one, and returns its
 * standing with the day's spread and board. Null when the run cannot count: never finished here, refused by the
 * server, or its saved season deleted before it was ever submitted. A closed day still shows its final spread.
 *
 * `name` asks for that board name and, once accepted, saves it as the device's. Without it, a run with no accepted
 * name offers the device's saved one.
 */
export async function loadDailyStandings(db: Db, manifest: Manifest, date: string, origin: string, fetcher: FetchBoundary = fetch, name?: string, kind: DailyKind = 'classic'): Promise<DailyStandingsView | null> {
	const [run] = await db.all<FinishedDaily & Record<string, string | number | null>>(
		`SELECT daily_runs.submission, daily_runs.board_entry, daily_runs.board_name, seasons.token AS replay, daily_runs.wins, daily_runs.losses,
		 seasons.runs_scored, seasons.runs_allowed
		 FROM daily_runs LEFT JOIN seasons ON seasons.key = daily_runs.season_key
		 WHERE daily_runs.date = ? AND daily_runs.kind = ? AND daily_runs.wins IS NOT NULL`, [date, kind]);
	if (!run || run.submission === 'rejected') return null;
	let standing: DailyStanding | null = null;
	let wins = run.wins;
	let entry = run.board_entry;
	let boardName = run.board_name;
	let nameRefusal: NameRefusal | null = null;
	let draft = null;
	if (run.replay && run.runs_scored !== null && run.runs_allowed !== null) {
		try { draft = decodeReplay(run.replay, manifest); }
		catch (error) {
			// An accepted score can outlive the replay that produced it.
			if (run.submission !== 'accepted') throw error;
		}
	}
	if (draft && run.runs_scored !== null && run.runs_allowed !== null) {
		const requested = name ?? (boardName === null ? await savedBoardName(db) : null);
		const team = await equippedTeam(db);
		const replay = await storeReplay(draft, origin, fetcher);
		const response = await fetcher(dailyUrl(date, kind, origin), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				replayId: replay.id,
				token: await deviceToken(db),
				record: { wins: run.wins, losses: run.losses, runsFor: run.runs_scored, runsAgainst: run.runs_allowed },
				...(requested === null ? {} : { name: requested }),
				team
			})
		});
		if (response.ok) {
			const submitted = await response.json() as DailyStanding & { record: { wins: number }; entry: string; name: string | null; nameAccepted?: boolean; nameRefusal?: NameRefusal };
			standing = { rank: submitted.rank, total: submitted.total, topPercent: submitted.topPercent };
			wins = submitted.record.wins;
			entry = submitted.entry;
			boardName = submitted.name;
			// A refused saved name is reported too, so the player can change it.
			if (requested !== null && submitted.nameAccepted === false) nameRefusal = submitted.nameRefusal ?? 'blocked';
			else if (name !== undefined && submitted.nameAccepted) await saveBoardName(db, submitted.name);
			await db.run([{ sql: "UPDATE daily_runs SET submission = 'accepted', board_entry = ?, board_name = ? WHERE date = ? AND kind = ?", bind: [entry, boardName, date, kind] }]);
		} else if (REFUSED.has(response.status) && run.submission === null) {
			await db.run([{ sql: "UPDATE daily_runs SET submission = 'rejected' WHERE date = ? AND kind = ?", bind: [date, kind] }]);
			return null;
		} else if (response.status !== 410) throw new Error(`Daily standings answered ${response.status}`);
	}
	// A run never accepted cannot place itself in a closed day.
	if (!standing && run.submission !== 'accepted') return null;
	const url = dailyUrl(date, kind, origin);
	url.searchParams.set('wins', String(wins));
	const response = await fetcher(url);
	if (!response.ok) throw new Error(`Daily standings answered ${response.status}`);
	const day = await response.json() as DailyBoardView & { standing: DailyStanding };
	return {
		date, ...(kind === 'event' ? { kind } : {}), wins, standing: standing ?? day.standing, total: standing?.total ?? day.total, distribution: day.distribution, final: day.final,
		entry, name: boardName, nameRefusal, board: day.board
	};
}

/** The board name this device sends with each daily; null runs as Anonymous. */
export async function savedBoardName(db: Db): Promise<string | null> {
	const [row] = await db.all<{ board_name: string | null }>('SELECT board_name FROM device_profile WHERE id = 1');
	return row?.board_name ?? null;
}

/** Saves the board name sent with each daily; a blank name clears it. The server still checks it on each submission. */
export async function saveBoardName(db: Db, name: string | null): Promise<void> {
	const trimmed = name?.normalize('NFKC').trim().replace(/\s+/g, ' ') || null;
	await db.run([{ sql: 'INSERT INTO device_profile (id, board_name) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET board_name = excluded.board_name', bind: [trimmed] }]);
}

/** A daily's standings endpoint; the event's carries `?kind=event`. */
function dailyUrl(date: string, kind: DailyKind, origin: string): URL {
	const url = new URL(`/api/daily/${date}`, origin);
	if (kind === 'event') url.searchParams.set('kind', kind);
	return url;
}

/** A day's spread and named board, for any viewer. */
export async function loadDailyBoard(date: string, origin: string, fetcher: FetchBoundary = fetch, kind: DailyKind = 'classic'): Promise<DailyBoardView> {
	const response = await fetcher(dailyUrl(date, kind, origin));
	if (!response.ok) throw new Error(response.status === 404 ? 'That daily has no board.' : `Daily standings answered ${response.status}`);
	const day = await response.json() as DailyBoardView;
	return { date, total: day.total, distribution: day.distribution, final: day.final, board: day.board, checkedAt: day.checkedAt };
}

/** This device's own entry on a day's board, and whether it may report names there (a counted run of its own). */
export async function dailyEntry(db: Db, date: string, kind: DailyKind = 'classic'): Promise<string | null> {
	const [row] = await db.all<{ board_entry: string | null }>("SELECT board_entry FROM daily_runs WHERE date = ? AND kind = ? AND submission = 'accepted'", [date, kind]);
	return row?.board_entry ?? null;
}

/** Reports a board name from this device. The server answers the same whether or not the report counted. */
export async function reportDailyName(db: Db, date: string, entry: string, origin: string, fetcher: FetchBoundary = fetch): Promise<void> {
	const response = await fetcher(new URL(`/api/daily/${date}/report`, origin), {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ entry, token: await deviceToken(db) })
	});
	if (!response.ok) throw new Error(response.status === 429 ? 'Too many reports. Please wait a minute and retry.' : 'The report could not be sent. Please retry.');
}
