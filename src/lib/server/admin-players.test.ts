import { describe, expect, it } from 'vitest';
import { playerReport, type DeviceDay } from './admin-players.ts';

const TODAY = '2026-12-31';
const day = (offset: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - offset * 86_400_000).toISOString().slice(0, 10);
/** One device's days, as days before today. */
const plays = (device: string, offsets: number[], what: Partial<DeviceDay> = { daily: true }): DeviceDay[] =>
	offsets.map(offset => ({ device, day: day(offset), free: 0, daily: false, event: false, wins: 90, ...what }));

describe('player report', () => {
	// Four devices that all started 20 days ago, and one that started yesterday.
	const rows = [
		...plays('gone', [20]),
		...plays('brief', [20, 19, 17]),
		...plays('habit', [20, 19, 13, 6, 5, 4, 3, 2, 1, 0]),
		...plays('weekly', [20, 13, 6], { free: 2, wins: 120 }),
		...plays('rookie', [1], { event: true })
	];
	const report = playerReport(rows, new Map([['habit', { named: day(20), unlocked: day(19) }]]), TODAY);

	it('counts unique devices by window and tells new from returning', () => {
		expect(report.devices).toMatchObject({ total: 5, today: 1, yesterday: 2, last7: 3, last30: 5, fresh7: 1, fresh30: 5 });
		expect(report.series).toHaveLength(30);
		expect(report.series.at(-2)).toMatchObject({ date: day(1), devices: 2, fresh: 1, daily: 1, event: 1, free: 0 });
		// The seven finished days before today: habit on six, weekly on one, the rookie on one.
		expect(report.devices.averageDaily7).toBeCloseTo(8 / 7);
	});

	it('measures retention only on days that have ended', () => {
		const at = (n: number) => report.retention.find(point => point.day === n)!;
		// The rookie's day 1 is today, which is not over.
		expect(at(1)).toEqual({ day: 1, eligible: 4, exact: 2, still: 3 });
		expect(at(7)).toEqual({ day: 7, eligible: 4, exact: 2, still: 2 });
		expect(at(14)).toEqual({ day: 14, eligible: 4, exact: 2, still: 2 });
		expect(at(30).eligible).toBe(0);
	});

	it('follows each starting week through its later weeks', () => {
		const cohort = report.weekly.find(week => week.size === 4)!;
		expect(cohort.start).toBe(day(21));
		// Week 1 is days 7–13 after the first day; week 2 (days 14–20) ends today, so it is not counted yet.
		expect(cohort.weeks[0]).toEqual([2, 4]);
		expect(cohort.weeks[1]).toBeNull();
	});

	it('splits aged devices by what happened next and describes their first day', () => {
		const segment = (id: string) => report.segments.find(item => item.id === id)!;
		expect(report.segments.map(item => item.devices)).toEqual([1, 1, 2]);
		expect(segment('retained').firstDay).toMatchObject({ seasons: 1.5, bestWins: 105, daily: 0.5, free: 0.5, named: 0.5, unlocked: 0 });
		expect(segment('one-and-done').firstDay).toMatchObject({ daily: 1, named: 0 });
		expect(segment('brief').activeDays).toBe(3);
	});

	it('describes return days by what was played and the gap before them', () => {
		// brief 2, habit 9, weekly 2.
		expect(report.returns).toMatchObject({ days: 13, daily: 11, free: 2, event: 0 });
		expect(report.returns.mix[0]).toEqual({ label: 'Daily', days: 11 });
		expect(Object.fromEntries(report.returns.gaps.map(gap => [gap.label, gap.days]))).toEqual({ 'Next day': 8, '2–3 days': 1, '4–7 days': 4, '8–14 days': 0, '15+ days': 0 });
		expect(Object.fromEntries(report.habit.map(item => [item.label, item.devices]))).toEqual({ '1 day': 2, '2–3 days': 0, '4–6 days': 0, 'All 7': 1 });
	});

	it('leaves out devices already playing when a full history begins', () => {
		const old = playerReport([...plays('regular', [89, 40, 1]), ...plays('newcomer', [50, 49])], new Map(), TODAY);
		expect(old.cohort).toEqual({ fresh: 1, established: 1 });
		expect(old.retention[0]).toMatchObject({ eligible: 1, exact: 1 });
	});
});
