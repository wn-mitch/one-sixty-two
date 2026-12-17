import { dailyDate, eventTheme } from '../game/daily.ts';
import { theme } from '../game/themes.ts';
import { database, RETENTION_DAYS, type DailyBindings } from './daily-standings.ts';

/**
 * Player analytics for the admin dashboard, read from the runs the Worker already keeps: one row per finished
 * season, keyed by the hashed device code. A "device" is one install or browser; a "day" is a New York date, the
 * same day the daily turns over on. Only finished seasons are recorded, so opening the game and leaving, or
 * abandoning a draft, is invisible here. Rows expire after `RETENTION_DAYS`, which bounds every number below.
 */

/** What one device finished on one day. */
export interface DeviceDay {
	device: string;
	day: string;
	/** Free-play Classic seasons, not counting the day's dailies. */
	free: number;
	daily: boolean;
	event: boolean;
	/** The best record among the day's seasons. */
	wins: number;
}

/** The first day a device did each thing; absent when it never has. */
export interface DeviceFirsts { named?: string; unlocked?: string }

export interface ActiveDay {
	date: string;
	devices: number;
	/** Devices whose first recorded day this is. */
	fresh: number;
	daily: number;
	event: number;
	free: number;
}

/** Of `eligible` new devices whose day N has passed, `exact` played on that day and `still` on that day or later. */
export interface RetentionPoint { day: number; eligible: number; exact: number; still: number }

/** New devices first seen in one week, and how many played again in each later week of their own. */
export interface WeeklyCohort {
	/** The first day of the cohort's week. */
	start: string;
	size: number;
	/** Week 1 onwards: `[returned, size]`, or null until the whole cohort has finished that week. */
	weeks: ([number, number] | null)[];
}

/** New devices grouped by what happened after their first day, with what they did on that first day. */
export interface Segment {
	id: 'one-and-done' | 'brief' | 'retained';
	devices: number;
	/** Averages and shares over the group's first day. */
	firstDay: { seasons: number; bestWins: number; daily: number; event: number; free: number; named: number; unlocked: number };
	/** Days played in the first 14. */
	activeDays: number;
}

export interface EventDay {
	date: string;
	theme: string;
	devices: number;
	/** Devices that played the classic daily that day, and how many of them also played the event. */
	dailyDevices: number;
	both: number;
	avgWins: number;
}

export interface PlayerReport {
	today: string;
	/** The earliest day with a recorded run. */
	since: string;
	devices: { total: number; today: number; yesterday: number; last7: number; last30: number; averageDaily7: number; fresh7: number; fresh30: number };
	series: ActiveDay[];
	/** New devices measured for retention; `established` were already playing when the kept history starts and are left out. */
	cohort: { fresh: number; established: number };
	retention: RetentionPoint[];
	weekly: WeeklyCohort[];
	segments: Segment[];
	/** Days a device came back on, over the last 30: what it played, and how long it had been away. */
	returns: {
		days: number;
		daily: number;
		event: number;
		free: number;
		mix: { label: string; days: number }[];
		gaps: { label: string; days: number }[];
	};
	/** Devices active in the last 7 days, by how many of those days they played. */
	habit: { label: string; devices: number }[];
	events: { runs: number; devices7: number; devices30: number; eventFirst: number; bothDays: number; days: EventDay[] };
}

const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
const dayString = (number: number) => new Date(number * DAY_MS).toISOString().slice(0, 10);
const RETENTION_POINTS = [1, 3, 7, 14, 30] as const;
/** A device first seen this soon after the kept history starts may be older than it looks. */
const WARM_UP_DAYS = 14;
const SEGMENT_AGE_DAYS = 14;
const WEEKLY_COHORTS = 8;

const bucket = <T extends { label: string }>(labels: readonly string[], make: (label: string) => T) => labels.map(make);

/** Builds every player metric from the device-days; pure, so the definitions are testable without a database. */
export function playerReport(rows: readonly DeviceDay[], firsts: ReadonlyMap<string, DeviceFirsts>, today: string): Omit<PlayerReport, 'events'> {
	const now = dayNumber(today);
	const byDevice = new Map<string, Map<number, DeviceDay>>();
	for (const row of rows) {
		const number = dayNumber(row.day);
		if (number > now) continue;
		const days = byDevice.get(row.device) ?? new Map<number, DeviceDay>();
		days.set(number, row);
		byDevice.set(row.device, days);
	}
	const devices = [...byDevice.entries()].map(([device, days]) => {
		const played = [...days.keys()].sort((a, b) => a - b);
		return { device, days, played, first: played[0], last: played[played.length - 1] };
	});
	const since = devices.length ? Math.min(...devices.map(device => device.first)) : now;
	// Once the kept history is full, its first days mix real newcomers with regulars whose earlier runs expired.
	const historyFull = now - since >= RETENTION_DAYS - WARM_UP_DAYS;
	const fresh = devices.filter(device => !historyFull || device.first - since >= WARM_UP_DAYS);

	const activeIn = (from: number, to: number) => devices.filter(device => device.played.some(day => day >= from && day <= to)).length;
	const firstIn = (from: number, to: number) => devices.filter(device => device.first >= from && device.first <= to).length;
	const series: ActiveDay[] = [];
	for (let day = now - 29; day <= now; day++) {
		const active = devices.flatMap(device => { const row = device.days.get(day); return row ? [{ device, row }] : []; });
		series.push({
			date: dayString(day), devices: active.length, fresh: active.filter(item => item.device.first === day).length,
			daily: active.filter(item => item.row.daily).length, event: active.filter(item => item.row.event).length, free: active.filter(item => item.row.free > 0).length
		});
	}
	const week = series.slice(-8, -1);

	// Today is still being played, so a device's day N counts only once that day has ended.
	const retention = RETENTION_POINTS.map(day => {
		const eligible = fresh.filter(device => device.first + day < now);
		return {
			day, eligible: eligible.length,
			exact: eligible.filter(device => device.days.has(device.first + day)).length,
			still: eligible.filter(device => device.last >= device.first + day).length
		};
	});

	const weekly: WeeklyCohort[] = [];
	for (let index = WEEKLY_COHORTS; index >= 1; index--) {
		const start = now - index * 7;
		const members = fresh.filter(device => device.first >= start && device.first < start + 7);
		if (start + 6 < since) continue;
		weekly.push({
			start: dayString(start), size: members.length,
			weeks: Array.from({ length: WEEKLY_COHORTS - 1 }, (_, offset) => {
				const from = (offset + 1) * 7;
				const eligible = members.filter(device => device.first + from + 6 < now);
				// A week counts once every device in the cohort has finished it; a partial week would read off a few early starters.
				return members.length && eligible.length === members.length ? [eligible.filter(device => device.played.some(day => day >= device.first + from && day <= device.first + from + 6)).length, eligible.length] : null;
			})
		});
	}

	const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
	const aged = fresh.filter(device => device.first + SEGMENT_AGE_DAYS < now);
	const segmentOf = (device: typeof devices[number]): Segment['id'] =>
		device.last >= device.first + 7 ? 'retained' : device.played.length === 1 ? 'one-and-done' : 'brief';
	const segments = (['one-and-done', 'brief', 'retained'] as const).map(id => {
		const members = aged.filter(device => segmentOf(device) === id);
		const openers = members.map(device => device.days.get(device.first)!);
		const share = (test: (device: typeof devices[number], opener: DeviceDay) => boolean) => mean(members.map((device, index) => test(device, openers[index]) ? 1 : 0));
		return {
			id, devices: members.length,
			firstDay: {
				seasons: mean(openers.map(row => row.free + Number(row.daily) + Number(row.event))),
				bestWins: mean(openers.map(row => row.wins)),
				daily: share((_, row) => row.daily), event: share((_, row) => row.event), free: share((_, row) => row.free > 0),
				named: share(device => { const named = firsts.get(device.device)?.named; return !!named && dayNumber(named) <= device.first; }),
				unlocked: share(device => { const unlocked = firsts.get(device.device)?.unlocked; return !!unlocked && dayNumber(unlocked) <= device.first; })
			},
			activeDays: mean(members.map(device => device.played.filter(day => day < device.first + 14).length))
		};
	});

	const mixLabels = new Map<string, number>();
	const gapLabels = ['Next day', '2–3 days', '4–7 days', '8–14 days', '15+ days'] as const;
	const gaps = new Map<string, number>();
	const returns = { days: 0, daily: 0, event: 0, free: 0 };
	for (const device of devices) {
		device.played.forEach((day, index) => {
			if (index === 0 || day < now - 29) return;
			const row = device.days.get(day)!;
			returns.days++;
			if (row.daily) returns.daily++;
			if (row.event) returns.event++;
			if (row.free > 0) returns.free++;
			const label = [row.daily && 'Daily', row.event && 'Event', row.free > 0 && 'Free play'].filter(Boolean).join(' + ');
			mixLabels.set(label, (mixLabels.get(label) ?? 0) + 1);
			const gap = day - device.played[index - 1];
			const gapLabel = gapLabels[gap === 1 ? 0 : gap <= 3 ? 1 : gap <= 7 ? 2 : gap <= 14 ? 3 : 4];
			gaps.set(gapLabel, (gaps.get(gapLabel) ?? 0) + 1);
		});
	}

	const habitLabels = ['1 day', '2–3 days', '4–6 days', 'All 7'] as const;
	const habit = new Map<string, number>();
	for (const device of devices) {
		const count = device.played.filter(day => day > now - 7 && day <= now).length;
		if (!count) continue;
		const label = habitLabels[count === 1 ? 0 : count <= 3 ? 1 : count <= 6 ? 2 : 3];
		habit.set(label, (habit.get(label) ?? 0) + 1);
	}

	return {
		today, since: dayString(since),
		devices: {
			total: devices.length, today: activeIn(now, now), yesterday: activeIn(now - 1, now - 1), last7: activeIn(now - 6, now), last30: activeIn(now - 29, now),
			averageDaily7: mean(week.map(day => day.devices)), fresh7: firstIn(now - 6, now), fresh30: firstIn(now - 29, now)
		},
		series,
		cohort: { fresh: fresh.length, established: devices.length - fresh.length },
		retention, weekly, segments,
		returns: {
			...returns,
			mix: [...mixLabels.entries()].map(([label, days]) => ({ label, days })).sort((a, b) => b.days - a.days),
			gaps: bucket(gapLabels, label => ({ label, days: gaps.get(label) ?? 0 }))
		},
		habit: bucket(habitLabels, label => ({ label, devices: habit.get(label) ?? 0 }))
	};
}

/** A day's event theme by name; a date from before a theme existed still reads. */
function themeName(date: string): string {
	try { return theme(eventTheme(date)).name; } catch { return 'Unknown theme'; }
}

export async function loadPlayerReport(bindings: Pick<DailyBindings, 'DAILY'>, now = new Date()): Promise<PlayerReport> {
	const db = await database(bindings as DailyBindings);
	const today = dailyDate(now);
	const from14 = new Date(Date.parse(`${today}T00:00:00Z`) - 13 * DAY_MS).toISOString().slice(0, 10);
	const from30 = new Date(Date.parse(`${today}T00:00:00Z`) - 29 * DAY_MS).toISOString().slice(0, 10);
	const from7 = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * DAY_MS).toISOString().slice(0, 10);
	// Park runs are stamped in UTC; five hours back is New York's day, give or take the summer hour.
	const [days, named, unlocked, eventTotals, eventOrder] = await Promise.all([
		db.prepare(`SELECT device, day, SUM(free) AS free, MAX(daily) AS daily, MAX(event) AS event, MAX(wins) AS wins FROM (
				SELECT s.device, date(s.submitted_at, '-5 hours') AS day, 1 AS free, 0 AS daily, 0 AS event, s.wins FROM stadium_runs s
					WHERE NOT EXISTS (SELECT 1 FROM daily_submissions d WHERE d.device = s.device AND d.replay_id = s.replay_id)
				UNION ALL
				SELECT device, date AS day, 0, kind = 'classic', kind = 'event', wins FROM daily_submissions
			) GROUP BY device, day`).all<{ device: string; day: string; free: number; daily: number; event: number; wins: number }>(),
		db.prepare('SELECT device, MIN(date) AS day FROM daily_submissions WHERE name IS NOT NULL GROUP BY device').all<{ device: string; day: string }>(),
		db.prepare("SELECT device, MIN(date(unlocked_at, '-5 hours')) AS day FROM shop_unlocks GROUP BY device").all<{ device: string; day: string }>(),
		db.prepare(`SELECT COUNT(*) AS runs,
				COUNT(DISTINCT CASE WHEN date >= ?1 THEN device END) AS devices7,
				COUNT(DISTINCT CASE WHEN date >= ?2 THEN device END) AS devices30
			FROM daily_submissions WHERE kind = 'event'`).bind(from7, from30).first<{ runs: number; devices7: number; devices30: number }>(),
		db.prepare(`SELECT COUNT(*) AS bothDays, COALESCE(SUM(e.submitted_at < c.submitted_at), 0) AS eventFirst
			FROM daily_submissions e JOIN daily_submissions c ON c.date = e.date AND c.device = e.device AND c.kind = 'classic'
			WHERE e.kind = 'event' AND e.date >= ?`).bind(from30).first<{ bothDays: number; eventFirst: number }>()
	]);
	const rows: DeviceDay[] = days.results.map(row => ({ device: row.device, day: row.day, free: row.free, daily: !!row.daily, event: !!row.event, wins: row.wins }));
	const firsts = new Map<string, DeviceFirsts>();
	for (const row of named.results) firsts.set(row.device, { ...firsts.get(row.device), named: row.day });
	for (const row of unlocked.results) firsts.set(row.device, { ...firsts.get(row.device), unlocked: row.day });

	const eventDays = new Map<string, EventDay>();
	for (const row of rows) {
		if (row.day < from14 || row.day > today || (!row.daily && !row.event)) continue;
		const day = eventDays.get(row.day) ?? { date: row.day, theme: themeName(row.day), devices: 0, dailyDevices: 0, both: 0, avgWins: 0 };
		if (row.daily) day.dailyDevices++;
		if (row.daily && row.event) day.both++;
		eventDays.set(row.day, day);
	}
	const eventWins = await db.prepare("SELECT date, COUNT(*) AS devices, AVG(wins) AS avgWins FROM daily_submissions WHERE kind = 'event' AND date >= ? GROUP BY date")
		.bind(from14).all<{ date: string; devices: number; avgWins: number }>();
	for (const row of eventWins.results) {
		const day = eventDays.get(row.date);
		if (day) { day.devices = row.devices; day.avgWins = row.avgWins; }
	}
	return {
		...playerReport(rows, firsts, today),
		events: {
			runs: eventTotals?.runs ?? 0, devices7: eventTotals?.devices7 ?? 0, devices30: eventTotals?.devices30 ?? 0,
			eventFirst: eventOrder?.eventFirst ?? 0, bothDays: eventOrder?.bothDays ?? 0,
			days: [...eventDays.values()].filter(day => day.devices > 0).sort((a, b) => b.date.localeCompare(a.date))
		}
	};
}
