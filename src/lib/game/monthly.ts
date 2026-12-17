/**
 * The monthly Ball Knower board: each device's best `MONTH_BEST` verified dailies of a New York calendar month,
 * totalled, ties broken on runs scored, then fewest runs allowed. A device ranks once it has that many days; until
 * any device has, a preliminary board ranks every device on its totals so far.
 */
export const MONTH_BEST = 10;
/** Rows on the monthly board; a finished month's place within it is an honour the share images can print. */
export const MONTHLY_BOARD_SIZE = 25;

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonth(value: unknown): value is string {
	return typeof value === 'string' && MONTH.test(value);
}

/** The month of a daily date, as `YYYY-MM`. */
export function monthOf(date: string): string {
	return date.slice(0, 7);
}

/** A month's first and last daily dates. */
export function monthDates(month: string): [string, string] {
	const [year, number] = month.split('-').map(Number);
	const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
	return [`${month}-01`, `${month}-${String(days).padStart(2, '0')}`];
}

/** `December 2026`, or `Dec 2026` when short. */
export function monthLabel(month: string, short = false): string {
	const [year, number] = month.split('-').map(Number);
	return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('en-US', { month: short ? 'short' : 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Wins per day over `days` counted dailies, to one decimal: `101.4`. */
export function perDay(wins: number, days: number): string {
	return (wins / days).toFixed(1);
}

/** One device on a month's board. `wins`, `runsFor` and `runsAgainst` sum its best `MONTH_BEST` days. */
export interface MonthlyRow {
	/** The public id of the device's latest counted daily that month, so a device can find its own row. */
	entry: string;
	/** The device's latest accepted board name; null shows as Anonymous. */
	name: string | null;
	/** Chosen share-theme club id ('ATL', etc.), or null before the player picks one in the Shop. */
	team?: string | null;
	/** Ties on wins, runs and runs allowed share the better place. */
	place: number;
	days: number;
	wins: number;
	runsFor: number;
	runsAgainst: number;
}

/** One of this device's dailies that month: counted once verified; a live day's run may still be checked. */
export interface MonthlyRun {
	date: string;
	wins: number;
	losses: number;
	runDiff: number;
	state: 'counted' | 'checking' | 'unchecked';
	/** Among the device's best `MONTH_BEST` counted days. */
	best: boolean;
}

/** This device's month: its runs, its place (or the place its pace would take), and the row just ahead. */
export interface MonthlyStanding {
	/** This device's row id on the board, once it has a counted day. */
	entry: string | null;
	/** Counted days. */
	days: number;
	/** Sums over the best `min(days, MONTH_BEST)` counted days. */
	wins: number;
	runsFor: number;
	runsAgainst: number;
	/** True with `MONTH_BEST` counted days; before that `place` is where the current pace would rank. */
	ranked: boolean;
	/** Nobody has `MONTH_BEST` days yet: `place` and `ahead` are on the preliminary board, by totals so far. */
	preliminary: boolean;
	/** Null without a counted day. */
	place: number | null;
	/** The device just ahead on the board; null in first place or without a counted day. */
	ahead: MonthlyRow | null;
	runs: MonthlyRun[];
}

/** A finished month this device placed on the board. */
export interface MonthlyHonour { month: string; place: number }

export interface MonthlyBoardView {
	month: string;
	/** True once the month's last daily has closed and the board no longer changes. */
	final: boolean;
	/** Nobody has `MONTH_BEST` counted days yet, so `board` lists every device by its totals so far. */
	preliminary: boolean;
	/** Devices on the board: ranked ones, or every device on a preliminary board. */
	total: number;
	/** Every device on the board, best first. */
	board: MonthlyRow[];
	/** Devices with fewer than `MONTH_BEST` days once at least one device has qualified; empty on a preliminary board. */
	provisional?: MonthlyRow[];
}

export interface MonthlyView extends MonthlyBoardView {
	/** Null when this device has no daily that month. */
	me: MonthlyStanding | null;
	honours: MonthlyHonour[];
}

const HONOUR = /^ball-knower:(\d{4}-(?:0[1-9]|1[0-2])):([1-9]\d?)$/;

/** The stored id of a monthly honour: `ball-knower:2026-11:3`. */
export function honourKey(honour: MonthlyHonour): string {
	return `ball-knower:${honour.month}:${honour.place}`;
}

/** The plaque a stored honour prints on share images, or null when it is not one. */
export function honourBrag(key: string | null | undefined): { label: string; detail: string } | null {
	const match = key ? HONOUR.exec(key) : null;
	return match ? { label: `#${Number(match[2])} Ball Knower`, detail: monthLabel(match[1], true) } : null;
}

type FetchBoundary = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** A month's board; with the device's standings token (`deviceToken`), also its standing and earned honours. */
export async function loadMonthly(month: string, origin: string, token: string | null, fetcher: FetchBoundary = fetch): Promise<MonthlyView> {
	const url = new URL(`/api/monthly/${month}`, origin);
	const response = token
		? await fetcher(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
		: await fetcher(url);
	if (!response.ok) throw new Error(response.status === 404 ? 'That month has no board.' : `Monthly standings answered ${response.status}`);
	const view = await response.json() as MonthlyBoardView & Partial<MonthlyView>;
	return { month, final: view.final, preliminary: view.preliminary, total: view.total, board: view.board, provisional: view.provisional ?? [], me: view.me ?? null, honours: view.honours ?? [] };
}

/** Daily dates left in the month from `today`, including today unless this device already played it. */
export function daysLeft(month: string, today: string, playedToday: boolean): number {
	const [, last] = monthDates(month);
	if (monthOf(today) !== month) return 0;
	return Number(last.slice(8)) - Number(today.slice(8)) + (playedToday ? 0 : 1);
}

/**
 * This device's month in two lines: the days it still needs before it ranks (null once ranked, when its place
 * and total are shown on their own), and its gap to the device just ahead. Before `MONTH_BEST` days the gap
 * compares the pace of its best days so far.
 */
export function standingLines(me: MonthlyStanding, month: string, today: string): { status: string | null; gap: string | null } {
	const counted = Math.min(me.days, MONTH_BEST);
	const needed = MONTH_BEST - me.days;
	const left = daysLeft(month, today, me.runs.some(run => run.date === today));
	const runs = needed === 1 ? 'run' : 'runs';
	const pending = me.runs.reduce((n, run) => run.state === 'checking' ? n + 1 : n, 0);
	const status = me.ranked ? null : needed > left + pending
		? `${needed} more verified ${runs} needed, ${left} ${left === 1 ? 'day' : 'days'} left this month`
		: `${needed} more verified ${runs} to rank`;
	if (me.place === null) return { status, gap: null };
	const pace = perDay(me.wins, counted);
	if (!me.ahead) return { status, gap: me.ranked ? 'Leading the month' : me.preliminary ? 'Provisional leader' : `Your ${pace}-win pace would lead the board` };
	const who = `${me.ahead.name ?? 'Anonymous'} (#${me.ahead.place})`;
	if (me.ranked || me.preliminary) {
		const wins = me.ahead.wins - me.wins;
		const gap = wins === 0 ? `level on wins with ${who}, behind on runs` : `${wins} ${wins === 1 ? 'win' : 'wins'} behind ${who}`;
		return { status, gap: me.ranked ? gap[0].toUpperCase() + gap.slice(1) : `Provisional #${me.place}, ${gap}` };
	}
	const behind = me.ahead.wins / MONTH_BEST - me.wins / counted;
	const amount = behind < 0.05 ? 'Just' : `${behind.toFixed(1)} wins a day`;
	return { status, gap: `At a ${pace}-win pace you'd rank #${me.place}, ${amount.toLowerCase()} behind ${who}` };
}
