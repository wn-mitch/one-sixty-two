import { dailyDate } from '../game/daily.ts';
import { isMonth, monthDates, MONTH_BEST, MONTHLY_BOARD_SIZE, type MonthlyBoardView, type MonthlyHonour, type MonthlyRow, type MonthlyRun, type MonthlyStanding, type MonthlyView } from '../game/monthly.ts';
import { boardTeam, DailyRequestError, database, deviceHash, isFinal, liveDates, validToken, type DailyBindings, type DailyDatabase } from './daily-standings.ts';

/**
 * Every device's verified classic dailies in the month (`?1` to `?2`), totalled over its best `MONTH_BEST` days (most wins,
 * then most runs, then fewest allowed), ranked by those wins, then runs scored, then fewest runs allowed. The board
 * holds the devices with `MONTH_BEST` days; until one has, the preliminary board holds every device. Verification
 * happens on the day a run is played (`verifyBoard`), so a later deploy never invalidates an earlier day.
 */
const ORDER = 'wins DESC, runs DESC, allowed';
const QUALIFIED = `WITH runs AS (
		SELECT device, date, entry, name, name_state, wins, runs_for, runs_against,
			ROW_NUMBER() OVER (PARTITION BY device ORDER BY wins DESC, runs_for DESC, runs_against, date) AS pick,
			ROW_NUMBER() OVER (PARTITION BY device ORDER BY date DESC) AS latest
		FROM daily_submissions WHERE date BETWEEN ?1 AND ?2 AND kind = 'classic' AND status = 'verified'
			AND device NOT IN (SELECT device FROM devices WHERE banned_at IS NOT NULL)),
	totals AS (
		SELECT device, COUNT(*) AS days,
			SUM(CASE WHEN pick <= ${MONTH_BEST} THEN wins ELSE 0 END) AS wins,
			SUM(CASE WHEN pick <= ${MONTH_BEST} THEN runs_for ELSE 0 END) AS runs,
			SUM(CASE WHEN pick <= ${MONTH_BEST} THEN runs_against ELSE 0 END) AS allowed,
			MAX(CASE WHEN latest = 1 THEN entry END) AS entry,
			(SELECT CASE WHEN named.name_state = 'shown' THEN named.name END FROM runs named
				WHERE named.device = runs.device AND named.name IS NOT NULL ORDER BY named.date DESC LIMIT 1) AS name,
			${boardTeam('runs.device', '(SELECT team FROM devices WHERE devices.device = runs.device)')} AS team
		FROM runs GROUP BY device),
	qualified AS (SELECT *, RANK() OVER (ORDER BY ${ORDER}) AS place FROM totals WHERE days >= ${MONTH_BEST}),
	provisional AS (SELECT *, RANK() OVER (ORDER BY ${ORDER}) AS place FROM totals WHERE days < ${MONTH_BEST}),
	preliminary AS (SELECT *, RANK() OVER (ORDER BY ${ORDER}) AS place FROM totals)`;

/**
 * Devices on a board other than `?3` that beat `?5` wins, `?6` runs and `?7` allowed. A board device's totals are
 * multiplied by `?4` and this device's by `?8`, so one short of `MONTH_BEST` days compares by its pace.
 */
const AHEAD = `device <> ?3 AND (wins * ?4 > ?5 * ?8 OR (wins * ?4 = ?5 * ?8 AND (runs * ?4 > ?6 * ?8 OR (runs * ?4 = ?6 * ?8 AND allowed * ?4 < ?7 * ?8))))`;

/** Until a device has `MONTH_BEST` days the month shows the preliminary board: every device, by its totals so far. */
type Board = 'qualified' | 'preliminary';

async function boardOf(db: DailyDatabase, first: string, last: string): Promise<Board> {
	const ranked = await db.prepare(`${QUALIFIED} SELECT COUNT(*) AS n FROM qualified`).bind(first, last).first<{ n: number }>();
	return ranked?.n ? 'qualified' : 'preliminary';
}

interface Row { entry: string; name: string | null; team: string | null; place: number; days: number; wins: number; runs: number; allowed: number }
const row = (r: Row): MonthlyRow => ({ entry: r.entry, name: r.name, team: r.team ?? null, place: r.place, days: r.days, wins: r.wins, runsFor: r.runs, runsAgainst: r.allowed });

function checkMonth(month: string, now: Date): [string, string] {
	if (!isMonth(month) || month > dailyDate(now).slice(0, 7)) throw new DailyRequestError(404, 'That month has no board.');
	return monthDates(month);
}

/** The month's board for any viewer: every device on it, best first, so each can find its own row. */
export async function monthlyBoard(bindings: DailyBindings, month: string, now = new Date()): Promise<MonthlyBoardView> {
	const [first, last] = checkMonth(month, now);
	const db = await database(bindings);
	const board = await boardOf(db, first, last);
	const [{ results }, provisional] = await Promise.all([
		db.prepare(`${QUALIFIED} SELECT entry, name, team, place, days, wins, runs, allowed, COUNT(*) OVER () AS total
			FROM ${board} ORDER BY place, days DESC, entry`).bind(first, last).all<Row & { total: number }>(),
		board === 'qualified'
			? db.prepare(`${QUALIFIED} SELECT entry, name, team, place, days, wins, runs, allowed
				FROM provisional ORDER BY place, days DESC, entry`).bind(first, last).all<Row>().then(r => r.results.map(row))
			: Promise.resolve<MonthlyRow[]>([])
	]);
	return { month, final: isFinal(last, now), preliminary: board === 'preliminary', total: results[0]?.total ?? 0, board: results.map(row), provisional };
}

/** One device's month: its runs, best first, its place or its pace's place, and the ranked device just ahead. */
async function standingOf(db: DailyDatabase, month: string, device: string, now: Date): Promise<MonthlyStanding | null> {
	const [first, last] = monthDates(month);
	const { results } = await db.prepare(`SELECT date, entry, wins, losses, runs_for, runs_against, status FROM daily_submissions
		WHERE device = ? AND date BETWEEN ? AND ? AND kind = 'classic' AND status NOT IN ('rejected', 'retired')
		ORDER BY wins DESC, runs_for DESC, runs_against, date`).bind(device, first, last)
		.all<{ date: string; entry: string; wins: number; losses: number; runs_for: number; runs_against: number; status: string }>();
	if (!results.length) return null;
	const live = liveDates(now);
	const counted = results.filter(run => run.status === 'verified');
	const best = counted.slice(0, MONTH_BEST);
	const runs: MonthlyRun[] = results.map(run => ({
		date: run.date, wins: run.wins, losses: run.losses, runDiff: run.runs_for - run.runs_against,
		state: run.status === 'verified' ? 'counted' : live.includes(run.date) ? 'checking' : 'unchecked',
		best: best.includes(run)
	}));
	const wins = best.reduce((sum, run) => sum + run.wins, 0);
	const scored = best.reduce((sum, run) => sum + run.runs_for, 0);
	const allowed = best.reduce((sum, run) => sum + run.runs_against, 0);
	const base = { entry: counted.toSorted((a, b) => b.date.localeCompare(a.date))[0]?.entry ?? null, days: counted.length, wins, runsFor: scored, runsAgainst: allowed, ranked: counted.length >= MONTH_BEST, runs };
	const board = await boardOf(db, first, last);
	if (!best.length) return { ...base, preliminary: board === 'preliminary', place: null, ahead: null };
	// The preliminary board compares totals; the full board compares this device's pace over its best days.
	const binds = board === 'preliminary' ? [first, last, device, 1, wins, scored, allowed, 1] : [first, last, device, best.length, wins, scored, allowed, MONTH_BEST];
	const [better, ahead] = await Promise.all([
		db.prepare(`${QUALIFIED} SELECT COUNT(*) AS n FROM ${board} WHERE ${AHEAD}`).bind(...binds).first<{ n: number }>(),
		db.prepare(`${QUALIFIED} SELECT entry, name, team, place, days, wins, runs, allowed FROM ${board} WHERE ${AHEAD} ORDER BY wins, runs, allowed DESC LIMIT 1`).bind(...binds).first<Row>()
	]);
	return { ...base, preliminary: board === 'preliminary', place: 1 + (better?.n ?? 0), ahead: ahead ? row(ahead) : null };
}

/**
 * The month's board with this device's standing, from `{ token }`, and the finished months it placed on the board,
 * which it may print on its share images.
 */
export async function monthlyView(bindings: DailyBindings, month: string, body: unknown, now = new Date()): Promise<MonthlyView> {
	const input = body as Record<string, unknown> | null;
	if (!input || !validToken(input.token)) throw new DailyRequestError(400, 'The request is invalid.');
	const view = await monthlyBoard(bindings, month, now);
	const db = await database(bindings);
	const device = await deviceHash(input.token);
	const { results } = await db.prepare("SELECT DISTINCT substr(date, 1, 7) AS month FROM daily_submissions WHERE device = ? AND kind = 'classic' AND status = 'verified' ORDER BY month DESC")
		.bind(device).all<{ month: string }>();
	const finished = results.map(r => r.month).filter(m => isFinal(monthDates(m)[1], now));
	const [me, ...past] = await Promise.all([standingOf(db, month, device, now), ...finished.map(m => standingOf(db, m, device, now))]);
	const honours: MonthlyHonour[] = finished.flatMap((m, index) => {
		const standing = past[index];
		return standing?.ranked && standing.place! <= MONTHLY_BOARD_SIZE ? [{ month: m, place: standing.place! }] : [];
	});
	return { ...view, me, honours };
}
