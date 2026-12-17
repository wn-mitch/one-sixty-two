import { COSMETICS, finishName, type CosmeticItem } from '../cosmetics/catalogue.ts';
import { loadPlayerReport, type PlayerReport } from './admin-players.ts';
import { database, type DailyBindings } from './daily-standings.ts';

export type CosmeticKind = CosmeticItem['kind'];

export interface RunBucketAdoption {
	bucket: string;
	devices: number;
	totalRuns: number;
	buyers: number;
	unlocks: number;
	coinsSpent: number;
}

export interface CategoryBreakdown {
	kind: CosmeticKind;
	label: string;
	catalogCount: number;
	unlockedCatalogCount: number;
	totalUnlocks: number;
	uniqueBuyers: number;
	coinsSpent: number;
}

export interface ItemBreakdown {
	id: string;
	name: string;
	kind: CosmeticKind;
	cost: number;
	unlocks: number;
	coinsSpent: number;
	lastUnlockedAt: string | null;
}

export interface RecentUnlock {
	itemId: string;
	name: string;
	kind: CosmeticKind | 'unknown';
	cost: number;
	unlockedAt: string;
	deviceShort: string;
}

export interface DailyActivityPoint {
	date: string;
	classicRuns: number;
	classicDevices: number;
	dailyRuns: number;
	dailyDevices: number;
	unlocks: number;
}

export interface ParkActivity {
	stadium: string;
	runs: number;
	devices: number;
	avgWins: number;
}

export interface ModerationOverview {
	heldNames: { date: string; entry: string; name: string | null; replayId: string; submittedAt: string }[];
	reports: { date: string; entry: string; name: string | null; nameState: string | null; reportCount: number; latestReportedAt: string }[];
	flaggedDevices: { deviceShort: string; flags: number; bannedAt: string | null; note: string | null }[];
	blockRules: number;
	allowRules: number;
}

export interface AdminDashboardData {
	generatedAt: string;
	shop: {
		totalUnlocks: number;
		totalCoinsSpent: number;
		buyingDevices: number;
		activeDevices: number;
		adoptionRate: number;
		avgUnlocksPerBuyer: number;
		avgCoinsPerBuyer: number;
		unlocksLast7d: number;
		unlocksLast30d: number;
		adoptionByRunBucket: RunBucketAdoption[];
		categories: CategoryBreakdown[];
		items: ItemBreakdown[];
		recentUnlocks: RecentUnlock[];
	};
	activity: {
		totalClassicRuns: number;
		totalClassicDevices: number;
		totalDailyRuns: number;
		totalDailyDevices: number;
		runsLast7d: number;
		devicesLast7d: number;
		runsLast30d: number;
		devicesLast30d: number;
		dailySeries: DailyActivityPoint[];
		topParks: ParkActivity[];
	};
	/** Unique devices, retention, return habits and event plays (`admin-players.ts`). */
	players: PlayerReport;
	moderation: ModerationOverview;
}

const KIND_LABELS: Record<CosmeticKind, string> = {
	plate: 'Foil plates',
	film: 'Gem holo films',
	colorway: 'Holo colorways',
	theme: 'Share themes',
	nameplate: 'Nameplate',
	'share-era': 'Share era looks',
	'share-tier': 'Share tiers'
};

const KIND_ORDER: readonly CosmeticKind[] = ['plate', 'film', 'colorway', 'theme', 'nameplate', 'share-era', 'share-tier'];
const CATALOG_BY_ID = new Map(COSMETICS.map(item => [item.id, item]));

function utcDay(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function lastNDays(n: number, now: Date): string[] {
	const days: string[] = [];
	for (let offset = n - 1; offset >= 0; offset--) {
		days.push(utcDay(new Date(now.getTime() - offset * 86_400_000)));
	}
	return days;
}

/** Loads all four admin BI panels from the D1 database. */
export async function loadAdminDashboard(
	bindings: Pick<DailyBindings, 'DAILY'>,
	now = new Date()
): Promise<AdminDashboardData> {
	const db = await database(bindings as DailyBindings);
	const cutoff7d = new Date(now.getTime() - 7 * 86_400_000).toISOString();
	const cutoff30d = new Date(now.getTime() - 30 * 86_400_000).toISOString();
	const startDay30 = utcDay(new Date(now.getTime() - 29 * 86_400_000));

	const [
		shopTotals,
		activeDeviceCount,
		unlockWindows,
		bucketRows,
		itemRows,
		categoryBuyerRows,
		recentUnlockRows,
		classicTotals,
		dailyTotals,
		recent7dActivity,
		recent30dActivity,
		classicByDay,
		dailyByDay,
		unlocksByDay,
		topParkRows,
		heldNameRows,
		reportRows,
		flaggedDeviceRows,
		ruleRows,
		players
	] = await Promise.all([
		db.prepare('SELECT COUNT(*) AS unlocks, COALESCE(SUM(cost), 0) AS coins, COUNT(DISTINCT device) AS buyers FROM shop_unlocks')
			.first<{ unlocks: number; coins: number; buyers: number }>(),
		db.prepare(`SELECT COUNT(*) AS count FROM (
			SELECT device FROM stadium_runs
			UNION SELECT device FROM daily_submissions
			UNION SELECT device FROM shop_unlocks
		)`).first<{ count: number }>(),
		db.prepare(`SELECT
			SUM(CASE WHEN unlocked_at >= ?1 THEN 1 ELSE 0 END) AS last7,
			SUM(CASE WHEN unlocked_at >= ?2 THEN 1 ELSE 0 END) AS last30
			FROM shop_unlocks`).bind(cutoff7d, cutoff30d).first<{ last7: number | null; last30: number | null }>(),
		db.prepare(`WITH runs AS (
				SELECT device, COUNT(*) AS run_count FROM stadium_runs GROUP BY device
			),
			buys AS (
				SELECT device, COUNT(*) AS unlocks, COALESCE(SUM(cost), 0) AS coins FROM shop_unlocks GROUP BY device
			)
			SELECT
				CASE
					WHEN r.run_count = 1 THEN '1'
					WHEN r.run_count BETWEEN 2 AND 4 THEN '2-4'
					WHEN r.run_count BETWEEN 5 AND 14 THEN '5-14'
					WHEN r.run_count BETWEEN 15 AND 49 THEN '15-49'
					ELSE '50+'
				END AS bucket,
				COUNT(*) AS devices,
				SUM(r.run_count) AS totalRuns,
				SUM(CASE WHEN b.unlocks > 0 THEN 1 ELSE 0 END) AS buyers,
				COALESCE(SUM(b.unlocks), 0) AS unlocks,
				COALESCE(SUM(b.coins), 0) AS coinsSpent
			FROM runs r
			LEFT JOIN buys b ON b.device = r.device
			GROUP BY bucket
			ORDER BY MIN(r.run_count)`).all<RunBucketAdoption>(),
		db.prepare(`SELECT item_id, COUNT(*) AS unlocks, COALESCE(SUM(cost), 0) AS coins, MAX(unlocked_at) AS last_unlocked_at
			FROM shop_unlocks GROUP BY item_id`)
			.all<{ item_id: string; unlocks: number; coins: number; last_unlocked_at: string }>(),
		db.prepare(`SELECT CASE
				WHEN item_id = 'nameplate' THEN 'nameplate'
				WHEN instr(item_id, ':') > 0 THEN substr(item_id, 1, instr(item_id, ':') - 1)
				ELSE item_id
			END AS kind, COUNT(DISTINCT device) AS buyers
			FROM shop_unlocks GROUP BY kind`).all<{ kind: string; buyers: number }>(),
		db.prepare('SELECT device, item_id, cost, unlocked_at FROM shop_unlocks ORDER BY unlocked_at DESC LIMIT 15')
			.all<{ device: string; item_id: string; cost: number; unlocked_at: string }>(),
		db.prepare('SELECT COUNT(*) AS runs, COUNT(DISTINCT device) AS devices FROM stadium_runs')
			.first<{ runs: number; devices: number }>(),
		db.prepare('SELECT COUNT(*) AS runs, COUNT(DISTINCT device) AS devices FROM daily_submissions')
			.first<{ runs: number; devices: number }>(),
		db.prepare('SELECT COUNT(*) AS runs, COUNT(DISTINCT device) AS devices FROM stadium_runs WHERE submitted_at >= ?')
			.bind(cutoff7d).first<{ runs: number; devices: number }>(),
		db.prepare('SELECT COUNT(*) AS runs, COUNT(DISTINCT device) AS devices FROM stadium_runs WHERE submitted_at >= ?')
			.bind(cutoff30d).first<{ runs: number; devices: number }>(),
		db.prepare(`SELECT substr(submitted_at, 1, 10) AS day, COUNT(*) AS runs, COUNT(DISTINCT device) AS devices
			FROM stadium_runs WHERE submitted_at >= ? GROUP BY day`)
			.bind(startDay30).all<{ day: string; runs: number; devices: number }>(),
		db.prepare(`SELECT date AS day, COUNT(*) AS runs, COUNT(DISTINCT device) AS devices
			FROM daily_submissions WHERE date >= ? GROUP BY date`)
			.bind(startDay30).all<{ day: string; runs: number; devices: number }>(),
		db.prepare(`SELECT substr(unlocked_at, 1, 10) AS day, COUNT(*) AS unlocks
			FROM shop_unlocks WHERE unlocked_at >= ? GROUP BY day`)
			.bind(startDay30).all<{ day: string; unlocks: number }>(),
		db.prepare(`SELECT stadium, COUNT(*) AS runs, COUNT(DISTINCT device) AS devices, ROUND(AVG(wins), 1) AS avgWins
			FROM stadium_runs GROUP BY stadium ORDER BY runs DESC, stadium ASC LIMIT 12`)
			.all<ParkActivity>(),
		db.prepare(`SELECT date, COALESCE(entry, '') AS entry, name, replay_id AS replayId, submitted_at AS submittedAt
			FROM daily_submissions WHERE name_state = 'held' ORDER BY submitted_at DESC LIMIT 25`)
			.all<{ date: string; entry: string; name: string | null; replayId: string; submittedAt: string }>(),
		db.prepare(`SELECT r.date, r.entry, s.name, s.name_state AS nameState, COUNT(*) AS reportCount, MAX(r.reported_at) AS latestReportedAt
			FROM name_reports r
			LEFT JOIN daily_submissions s ON s.date = r.date AND s.entry = r.entry
			GROUP BY r.date, r.entry
			ORDER BY latestReportedAt DESC LIMIT 25`)
			.all<{ date: string; entry: string; name: string | null; nameState: string | null; reportCount: number; latestReportedAt: string }>(),
		db.prepare(`SELECT substr(device, 1, 10) AS deviceShort, flags, banned_at AS bannedAt, note
			FROM devices WHERE flags > 0 OR banned_at IS NOT NULL ORDER BY banned_at DESC, flags DESC LIMIT 25`)
			.all<{ deviceShort: string; flags: number; bannedAt: string | null; note: string | null }>(),
		db.prepare('SELECT kind, COUNT(*) AS count FROM name_rules GROUP BY kind')
			.all<{ kind: string; count: number }>(),
		loadPlayerReport(bindings, now)
	]);

	const statsByItem = new Map(itemRows.results.map(row => [row.item_id, row]));
	const buyersByKind = new Map<string, number>(categoryBuyerRows.results.map(row => [row.kind, row.buyers]));

	const items: ItemBreakdown[] = COSMETICS.map(item => {
		const stat = statsByItem.get(item.id);
		return {
			id: item.id,
			name: finishName(item),
			kind: item.kind,
			cost: item.cost,
			unlocks: stat?.unlocks ?? 0,
			coinsSpent: stat?.coins ?? 0,
			lastUnlockedAt: stat?.last_unlocked_at ?? null
		};
	}).sort((a, b) => b.unlocks - a.unlocks || b.coinsSpent - a.coinsSpent || a.name.localeCompare(b.name));

	const categories: CategoryBreakdown[] = KIND_ORDER.map(kind => {
		const inKind = items.filter(item => item.kind === kind);
		return {
			kind,
			label: KIND_LABELS[kind],
			catalogCount: inKind.length,
			unlockedCatalogCount: inKind.filter(item => item.unlocks > 0).length,
			totalUnlocks: inKind.reduce((sum, item) => sum + item.unlocks, 0),
			uniqueBuyers: buyersByKind.get(kind) ?? 0,
			coinsSpent: inKind.reduce((sum, item) => sum + item.coinsSpent, 0)
		};
	});

	const recentUnlocks: RecentUnlock[] = recentUnlockRows.results.map(row => {
		const item = CATALOG_BY_ID.get(row.item_id);
		return {
			itemId: row.item_id,
			name: item ? finishName(item) : row.item_id,
			kind: item ? item.kind : 'unknown',
			cost: row.cost,
			unlockedAt: row.unlocked_at,
			deviceShort: row.device.slice(0, 8)
		};
	});

	const classicDayMap = new Map(classicByDay.results.map(r => [r.day, r]));
	const dailyDayMap = new Map(dailyByDay.results.map(r => [r.day, r]));
	const unlockDayMap = new Map(unlocksByDay.results.map(r => [r.day, r.unlocks]));
	const dailySeries: DailyActivityPoint[] = lastNDays(30, now).map(date => ({
		date,
		classicRuns: classicDayMap.get(date)?.runs ?? 0,
		classicDevices: classicDayMap.get(date)?.devices ?? 0,
		dailyRuns: dailyDayMap.get(date)?.runs ?? 0,
		dailyDevices: dailyDayMap.get(date)?.devices ?? 0,
		unlocks: unlockDayMap.get(date) ?? 0
	}));

	const totalUnlocks = shopTotals?.unlocks ?? 0;
	const totalCoinsSpent = shopTotals?.coins ?? 0;
	const buyingDevices = shopTotals?.buyers ?? 0;
	const activeDevices = activeDeviceCount?.count ?? 0;

	return {
		generatedAt: now.toISOString(),
		shop: {
			totalUnlocks,
			totalCoinsSpent,
			buyingDevices,
			activeDevices,
			adoptionRate: activeDevices > 0 ? buyingDevices / activeDevices : 0,
			avgUnlocksPerBuyer: buyingDevices > 0 ? totalUnlocks / buyingDevices : 0,
			avgCoinsPerBuyer: buyingDevices > 0 ? totalCoinsSpent / buyingDevices : 0,
			unlocksLast7d: unlockWindows?.last7 ?? 0,
			unlocksLast30d: unlockWindows?.last30 ?? 0,
			adoptionByRunBucket: bucketRows.results,
			categories,
			items,
			recentUnlocks
		},
		activity: {
			totalClassicRuns: classicTotals?.runs ?? 0,
			totalClassicDevices: classicTotals?.devices ?? 0,
			totalDailyRuns: dailyTotals?.runs ?? 0,
			totalDailyDevices: dailyTotals?.devices ?? 0,
			runsLast7d: recent7dActivity?.runs ?? 0,
			devicesLast7d: recent7dActivity?.devices ?? 0,
			runsLast30d: recent30dActivity?.runs ?? 0,
			devicesLast30d: recent30dActivity?.devices ?? 0,
			dailySeries,
			topParks: topParkRows.results
		},
		players,
		moderation: {
			heldNames: heldNameRows.results,
			reports: reportRows.results,
			flaggedDevices: flaggedDeviceRows.results,
			blockRules: ruleRows.results.find(r => r.kind === 'block')?.count ?? 0,
			allowRules: ruleRows.results.find(r => r.kind === 'allow')?.count ?? 0
		}
	};
}
