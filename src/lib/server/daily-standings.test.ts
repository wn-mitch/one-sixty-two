import { describe, expect, it } from 'vitest';
import { createDailyDraft, createDraft, selectHomeStadium } from '../game/draft.ts';
import { eventTheme } from '../game/daily.ts';
import { dailyStandings, setDeviceTeam, submitDaily } from './daily-standings.ts';
import { monthlyBoard } from './monthly-board.ts';
import { complete, d1, DATE, manifest, NOON, record, setup, stored, token } from './daily-test-fixtures.ts';

describe('daily standings', () => {
	it('ranks each device by wins with ties sharing the better rank, and counts each device once', async () => {
		const { bindings } = setup();
		const replay = await stored(bindings, complete(createDailyDraft(manifest, DATE), 0));
		await submitDaily(bindings, DATE, { replayId: replay, token: token(1), record: record(120) }, NOON);
		await submitDaily(bindings, DATE, { replayId: replay, token: token(2), record: record(130) }, NOON);
		const tied = await submitDaily(bindings, DATE, { replayId: replay, token: token(3), record: record(130) }, NOON);
		expect(tied).toMatchObject({ rank: 1, total: 3, topPercent: 34 });
		// A repeat keeps the device's first record and standing.
		const repeat = await submitDaily(bindings, DATE, { replayId: replay, token: token(1), record: record(150) }, NOON);
		expect(repeat).toMatchObject({ rank: 3, total: 3, topPercent: 100, record: record(120) });
		const day = await dailyStandings(bindings, DATE, 125, NOON);
		expect(day).toMatchObject({ total: 3, distribution: [[130, 2], [120, 1]], standing: { rank: 3, total: 4 }, final: false });
	});

	it('takes only a live daily\'s own replay with a full-season record', async () => {
		const { bindings } = setup();
		const daily = await stored(bindings, complete(createDailyDraft(manifest, DATE), 1));
		const classic = await stored(bindings, complete(selectHomeStadium(createDraft(manifest, 7), manifest, manifest.stadiums[0].ref.id), 1));
		const reject = (date: string, body: unknown, now = NOON) => submitDaily(bindings, date, body, now).then(() => 200, (error: { status: number }) => error.status);
		expect(await reject(DATE, { replayId: classic, token: token(1), record: record(100) })).toBe(409);
		expect(await reject(DATE, { replayId: daily, token: token(1), record: { ...record(100), losses: 61 } })).toBe(400);
		expect(await reject(DATE, { replayId: daily, token: 'short', record: record(100) })).toBe(400);
		expect(await reject(DATE, { replayId: 'b'.repeat(22), token: token(1), record: record(100) })).toBe(404);
		// 1:30 a.m. the next New York day is inside the two-hour grace; 2:30 a.m. is not.
		expect(await reject(DATE, { replayId: daily, token: token(1), record: record(100) }, new Date('2026-10-21T05:30:00Z'))).toBe(200);
		expect(await reject(DATE, { replayId: daily, token: token(2), record: record(100) }, new Date('2026-10-21T06:30:00Z'))).toBe(410);
		expect(await reject('2026-10-21', { replayId: daily, token: token(3), record: record(100) })).toBe(410);
	});

	it('excludes banned devices and incompatible pending runs from public standings', async () => {
		const { sqlite, bindings } = setup();
		const replay = await stored(bindings, complete(createDailyDraft(manifest, DATE), 2));
		for (const [n, wins] of [[1, 110], [2, 140], [3, 150]] as const) await submitDaily(bindings, DATE, { replayId: replay, token: token(n), record: record(wins) }, NOON);
		const device3 = (sqlite.prepare('SELECT device FROM daily_submissions WHERE wins = 150').get() as { device: string }).device;
		sqlite.prepare('INSERT INTO devices (device, banned_at) VALUES (?, ?)').run(device3, NOON.toISOString());
		sqlite.prepare("UPDATE daily_submissions SET data_version = 'old' WHERE wins = 110").run();
		expect(await dailyStandings(bindings, DATE, null, NOON)).toMatchObject({ total: 1, distribution: [[140, 1]] });
		// The banned device still sees its own run placed among the counted ones.
		expect(await submitDaily(bindings, DATE, { replayId: replay, token: token(3), record: record(150) }, NOON)).toMatchObject({ rank: 1, total: 2 });
	});

	it('keeps the day’s event on its own board, apart from the classic daily and Ball Knower', async () => {
		const { sqlite, bindings } = setup();
		// A Farm System day: its rules fit the fixture's synthetic teams. Adding a theme moves which days pick it.
		const DATE = Array.from({ length: 365 }, (_, day) => new Date(Date.UTC(2026, 9, 1 + day)).toISOString().slice(0, 10)).find(date => eventTheme(date) === 'farm-system')!;
		const NOON = new Date(`${DATE}T16:00:00Z`);
		const classic = await stored(bindings, complete(createDailyDraft(manifest, DATE), 5));
		const event = await stored(bindings, complete(createDailyDraft(manifest, DATE, 'event'), 5));
		const easier = await stored(bindings, complete({ ...createDailyDraft(manifest, DATE, 'event'), theme: 'short-stack' }, 5));
		const reject = (body: unknown, kind: 'classic' | 'event') => submitDaily(bindings, DATE, body, NOON, kind).then(() => 200, (error: { status: number }) => error.status);
		// The event board ranks only the day's theme.
		expect(await reject({ replayId: easier, token: token(1), record: record(100) }, 'event')).toBe(409);
		// Each board takes only its own daily's replay.
		expect(await reject({ replayId: event, token: token(1), record: record(100) }, 'classic')).toBe(409);
		expect(await reject({ replayId: classic, token: token(1), record: record(100) }, 'event')).toBe(409);
		// One device plays both, once each.
		await submitDaily(bindings, DATE, { replayId: classic, token: token(1), record: record(120) }, NOON);
		expect(await submitDaily(bindings, DATE, { replayId: event, token: token(1), record: record(90) }, NOON, 'event')).toMatchObject({ rank: 1, total: 1, record: record(90) });
		expect(await submitDaily(bindings, DATE, { replayId: event, token: token(2), record: record(95) }, NOON, 'event')).toMatchObject({ rank: 1, total: 2 });
		expect(await dailyStandings(bindings, DATE, null, NOON)).toMatchObject({ total: 1, distribution: [[120, 1]] });
		expect(await dailyStandings(bindings, DATE, null, NOON, 'event')).toMatchObject({ total: 2, distribution: [[95, 1], [90, 1]] });
		// Ball Knower counts only the classic daily.
		sqlite.prepare("UPDATE daily_submissions SET status = 'verified'").run();
		const month = await monthlyBoard(bindings, DATE.slice(0, 7), NOON);
		expect(month.board.map(row => row.wins)).toEqual([120]);
	});

	it('closes a day after its grace period and deletes rows past retention', async () => {
		const { sqlite, bindings } = setup();
		const replay = await stored(bindings, complete(createDailyDraft(manifest, DATE), 3));
		await submitDaily(bindings, DATE, { replayId: replay, token: token(1), record: record(120) }, NOON);
		sqlite.prepare("UPDATE daily_submissions SET date = '2026-07-01'").run();
		await submitDaily(bindings, DATE, { replayId: replay, token: token(2), record: record(125) }, NOON);
		expect(sqlite.prepare('SELECT date FROM daily_submissions').all()).toEqual([{ date: DATE }]);
		expect((await dailyStandings(bindings, '2026-10-19', null, NOON)).final).toBe(true);
		expect((await dailyStandings(bindings, DATE, null, NOON)).final).toBe(false);
		await expect(dailyStandings(bindings, '2026-10-21', null, NOON)).rejects.toMatchObject({ status: 404 });
	});

	it('applies its schema once per database, even from a second isolate', async () => {
		const { sqlite, bindings } = setup();
		const replay = await stored(bindings, complete(createDailyDraft(manifest, DATE), 4));
		await submitDaily(bindings, DATE, { replayId: replay, token: token(1), record: record(120) }, NOON);
		const second = { ...bindings, DAILY: d1(sqlite) };
		expect(await dailyStandings(second, DATE, null, NOON)).toMatchObject({ total: 1 });
		expect(sqlite.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }, { version: 4 }, { version: 5 }, { version: 6 }, { version: 7 }]);
	});

	it('upgrades a populated v5 daily_submissions table to v6 without losing rows', async () => {
		const { sqlite, bindings } = setup();
		// Build a fresh v5 schema directly and populate it with a verified named run and an unverified anonymous run.
		sqlite.exec(`
			CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
			CREATE TABLE daily_submissions (
				date TEXT NOT NULL, device TEXT NOT NULL, replay_id TEXT NOT NULL,
				data_version TEXT NOT NULL, model_version TEXT NOT NULL, rules_version TEXT NOT NULL,
				wins INTEGER NOT NULL, losses INTEGER NOT NULL, runs_for INTEGER NOT NULL, runs_against INTEGER NOT NULL,
				name TEXT, name_state TEXT NOT NULL DEFAULT 'shown' CHECK (name_state IN ('shown', 'held', 'hidden')),
				status TEXT NOT NULL CHECK (status IN ('unverified', 'verified', 'rejected', 'retired')),
				submitted_at TEXT NOT NULL, verifying_at TEXT, verified_at TEXT,
				entry TEXT, roster_key TEXT,
				PRIMARY KEY (date, device)
			);
			CREATE INDEX daily_board ON daily_submissions (date, data_version, status, wins DESC);
			CREATE UNIQUE INDEX daily_entry ON daily_submissions (date, entry) WHERE entry IS NOT NULL;
			CREATE TABLE devices (device TEXT PRIMARY KEY, banned_at TEXT, flags INTEGER NOT NULL DEFAULT 0, note TEXT, team TEXT);
			CREATE TABLE name_reports (date TEXT NOT NULL, entry TEXT NOT NULL, reporter TEXT NOT NULL, reported_at TEXT NOT NULL, PRIMARY KEY (date, entry, reporter));
			CREATE TABLE name_rules (term TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('block', 'allow')));
			INSERT INTO schema_migrations (version, applied_at) VALUES (1, 't'), (2, 't'), (3, 't'), (4, 't'), (5, 't');
			INSERT INTO daily_submissions (date, device, replay_id, data_version, model_version, rules_version, wins, losses, runs_for, runs_against, name, name_state, status, submitted_at, verified_at, entry, roster_key)
			VALUES
				('${DATE}', 'dev1', 'rep1', '${manifest.dataVersion}', 'contact-v2', 'classic-v9', 130, 32, 800, 500, 'Slugger', 'shown', 'verified', '2026-10-20T15:00:00Z', '2026-10-20T15:01:00Z', 'aaaaaaaaaaaaaaaa', 'rk1'),
				('${DATE}', 'dev2', 'rep2', '${manifest.dataVersion}', 'contact-v2', 'classic-v9', 110, 52, 700, 550, NULL, 'shown', 'unverified', '2026-10-20T15:02:00Z', NULL, 'bbbbbbbbbbbbbbbb', NULL);
		`);
		// Trigger migration step 6 through dailyStandings.
		expect(await dailyStandings(bindings, DATE, null, NOON)).toMatchObject({ total: 1, distribution: [[130, 1]] });
		expect(sqlite.prepare('SELECT device, kind, name, status, entry FROM daily_submissions ORDER BY device').all()).toEqual([
			{ device: 'dev1', kind: 'classic', name: 'Slugger', status: 'verified', entry: 'aaaaaaaaaaaaaaaa' },
			{ device: 'dev2', kind: 'classic', name: null, status: 'unverified', entry: 'bbbbbbbbbbbbbbbb' }
		]);
		// Same device can now insert an event row on the same date, but not a duplicate classic row or duplicate entry.
		sqlite.prepare(`INSERT INTO daily_submissions (date, kind, device, replay_id, data_version, model_version, rules_version, wins, losses, runs_for, runs_against, status, submitted_at, entry)
			VALUES (?, 'event', 'dev1', 'rep3', ?, 'contact-v2', 'classic-v9', 95, 67, 650, 580, 'unverified', '2026-10-20T15:05:00Z', 'cccccccccccccccc')`)
			.run(DATE, manifest.dataVersion);
		expect(() => sqlite.prepare(`INSERT INTO daily_submissions (date, kind, device, replay_id, data_version, model_version, rules_version, wins, losses, runs_for, runs_against, status, submitted_at, entry)
			VALUES (?, 'classic', 'dev1', 'rep4', ?, 'contact-v2', 'classic-v9', 90, 72, 600, 600, 'unverified', '2026-10-20T15:06:00Z', 'dddddddddddddddd')`)
			.run(DATE, manifest.dataVersion)).toThrow();
		expect(() => sqlite.prepare(`INSERT INTO daily_submissions (date, kind, device, replay_id, data_version, model_version, rules_version, wins, losses, runs_for, runs_against, status, submitted_at, entry)
			VALUES (?, 'event', 'dev2', 'rep5', ?, 'contact-v2', 'classic-v9', 90, 72, 600, 600, 'unverified', '2026-10-20T15:07:00Z', 'aaaaaaaaaaaaaaaa')`)
			.run(DATE, manifest.dataVersion)).toThrow();
	});

	it('stores and validates a device’s chosen club icon', async () => {
		const { bindings } = setup();
		expect(await setDeviceTeam(bindings, { token: token(1), team: 'ATL' })).toEqual({ team: 'ATL' });
		expect(await setDeviceTeam(bindings, { token: token(1), team: null })).toEqual({ team: null });
		await expect(setDeviceTeam(bindings, { token: token(1), team: 'NOPE' })).rejects.toMatchObject({ status: 400 });
	});
});
