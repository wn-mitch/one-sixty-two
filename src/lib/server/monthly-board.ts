import { dailyDate } from '../game/daily.ts';
import { isMonth, monthDates, MONTH_BEST, MONTHLY_BOARD_SIZE, type MonthlyBoardView, type MonthlyHonour, type MonthlyRow, type MonthlyRun, type MonthlyStanding, type MonthlyView } from '../game/monthly.ts';
import { DailyRequestError, database, deviceHash, isFinal, liveDates, validToken, type DailyBindings, type DailyDatabase } from './daily-standings.ts';

/**
 * Every device's verified dailies in the month (`?1` to `?2`), totalled over its best `MONTH_BEST` days, and the
 * devices with that many days ranked by those wins, then run differential; the preliminary board ranks every device
 * by its pace over its best days so far. Verification happens on the day a run
 * is played (`verifyBoard`), so a later deploy never invalidates an earlier day of the month.
 */
/** Wins and run differential a day over a device's counted best days, for the preliminary board. */
const PACE = `wins * 1.0 / MIN(days, ${MONTH_BEST})`;
const DIFF_PACE = `diff * 1.0 / MIN(days, ${MONTH_BEST})`;

const QUALIFIED = `WITH runs AS (
		SELECT device, date, entry, name, name_state, wins, runs_for - runs_against AS diff,
			ROW_NUMBER() OVER (PARTITION BY device ORDER BY wins DESC, runs_for - runs_against DESC, date) AS pick,
			ROW_NUMBER() OVER (PARTITION BY device ORDER BY date DESC) AS latest
		FROM daily_submissions WHERE date BETWEEN ?1 AND ?2 AND status = 'verified'
			AND device NOT IN (SELECT device FROM devices WHERE banned_at IS NOT NULL)),
	totals AS (
		SELECT device, COUNT(*) AS days,
			SUM(CASE WHEN pick <= ${MONTH_BEST} THEN wins ELSE 0 END) AS wins,
			SUM(CASE WHEN pick <= ${MONTH_BEST} THEN diff ELSE 0 END) AS diff,
			MAX(CASE WHEN latest = 1 THEN entry END) AS entry,
			(SELECT CASE WHEN named.name_state = 'shown' THEN named.name END FROM runs named
				WHERE named.device = runs.device AND named.name IS NOT NULL ORDER BY named.date DESC LIMIT 1) AS name
		FROM runs GROUP BY device),
	qualified AS (SELECT *, RANK() OVER (ORDER BY wins DESC, diff DESC) AS place FROM totals WHERE days >= ${MONTH_BEST}),
	preliminary AS (SELECT *, RANK() OVER (ORDER BY ${PACE} DESC, ${DIFF_PACE} DESC) AS place FROM totals)`;

/** Devices on `board` other than `?3` whose pace beats `?5` wins and `?6` run differential over `?4` days. */
const AHEAD = `device <> ?3 AND (wins * ?4 > ?5 * MIN(days, ${MONTH_BEST}) OR (wins * ?4 = ?5 * MIN(days, ${MONTH_BEST}) AND diff * ?4 > ?6 * MIN(days, ${MONTH_BEST})))`;

/** Until a device has `MONTH_BEST` days the month shows the preliminary board: every device, by pace so far. */
type Board = 'qualified' | 'preliminary';

async function boardOf(db: DailyDatabase, first: string, last: string): Promise<Board> {
	const ranked = await db.prepare(`${QUALIFIED} SELECT COUNT(*) AS n FROM qualified`).bind(first, last).first<{ n: number }>();
	return ranked?.n ? 'qualified' : 'preliminary';
}

interface Row { entry: string; name: string | null; place: number; days: number; wins: number; diff: number }
const row = (r: Row): MonthlyRow => ({ entry: r.entry, name: r.name, place: r.place, days: r.days, wins: r.wins, runDiff: r.diff });

function checkMonth(month: string, now: Date): [string, string] {
	if (!isMonth(month) || month > dailyDate(now).slice(0, 7)) throw new DailyRequestError(404, 'That month has no board.');
	return monthDates(month);
}

/** The month's board for any viewer: ranked devices, best first. */
export async function monthlyBoard(bindings: DailyBindings, month: string, now = new Date()): Promise<MonthlyBoardView> {
	const [first, last] = checkMonth(month, now);
	const db = await database(bindings);
	const board = await boardOf(db, first, last);
	const { results } = await db.prepare(`${QUALIFIED} SELECT entry, name, place, days, wins, diff, COUNT(*) OVER () AS total
		FROM ${board} ORDER BY place, days DESC, entry LIMIT ${MONTHLY_BOARD_SIZE}`).bind(first, last).all<Row & { total: number }>();
	return { month, final: isFinal(last, now), preliminary: board === 'preliminary', total: results[0]?.total ?? 0, board: results.map(row) };
}

/** One device's month: its runs, best first, its place or its pace's place, and the ranked device just ahead. */
async function standingOf(db: DailyDatabase, month: string, device: string, now: Date): Promise<MonthlyStanding | null> {
	const [first, last] = monthDates(month);
	const { results } = await db.prepare(`SELECT date, entry, wins, losses, runs_for - runs_against AS diff, status FROM daily_submissions
		WHERE device = ? AND date BETWEEN ? AND ? AND status NOT IN ('rejected', 'retired')
		ORDER BY wins DESC, diff DESC, date`).bind(device, first, last)
		.all<{ date: string; entry: string; wins: number; losses: number; diff: number; status: string }>();
	if (!results.length) return null;
	const live = liveDates(now);
	const counted = results.filter(run => run.status === 'verified');
	const best = counted.slice(0, MONTH_BEST);
	const runs: MonthlyRun[] = results.map(run => ({
		date: run.date, wins: run.wins, losses: run.losses, runDiff: run.diff,
		state: run.status === 'verified' ? 'counted' : live.includes(run.date) ? 'checking' : 'unchecked',
		best: best.includes(run)
	}));
	const wins = best.reduce((sum, run) => sum + run.wins, 0);
	const runDiff = best.reduce((sum, run) => sum + run.diff, 0);
	const base = { entry: counted.toSorted((a, b) => b.date.localeCompare(a.date))[0]?.entry ?? null, days: counted.length, wins, runDiff, ranked: counted.length >= MONTH_BEST, runs };
	const board = await boardOf(db, first, last);
	if (!best.length) return { ...base, preliminary: board === 'preliminary', place: null, ahead: null };
	const binds = [first, last, device, best.length, wins, runDiff];
	const [better, ahead] = await Promise.all([
		db.prepare(`${QUALIFIED} SELECT COUNT(*) AS n FROM ${board} WHERE ${AHEAD}`).bind(...binds).first<{ n: number }>(),
		db.prepare(`${QUALIFIED} SELECT entry, name, place, days, wins, diff FROM ${board} WHERE ${AHEAD} ORDER BY ${PACE}, ${DIFF_PACE} LIMIT 1`).bind(...binds).first<Row>()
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
	const { results } = await db.prepare("SELECT DISTINCT substr(date, 1, 7) AS month FROM daily_submissions WHERE device = ? AND status = 'verified' ORDER BY month DESC")
		.bind(device).all<{ month: string }>();
	const finished = results.map(r => r.month).filter(m => isFinal(monthDates(m)[1], now));
	const [me, ...past] = await Promise.all([standingOf(db, month, device, now), ...finished.map(m => standingOf(db, m, device, now))]);
	const honours: MonthlyHonour[] = finished.flatMap((m, index) => {
		const standing = past[index];
		return standing?.ranked && standing.place! <= MONTHLY_BOARD_SIZE ? [{ month: m, place: standing.place! }] : [];
	});
	return { ...view, me, honours };
}
