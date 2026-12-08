import { appearanceFor, colorwayItemId, COSMETICS, costOf, itemsForTier, type CustomTier } from './catalogue.ts';
import { CARD_ERAS, type CardEra } from '../cards/era.ts';
import type { Db, Row, Statement } from '../storage/sql.ts';
import { honourBrag } from '../game/monthly.ts';
import { isNameplateFinish, nameplateLadder, NO_SHARE_STYLE, SHARE_TIERS, TIER_PREFIX, tierLadder, type ShareStyleChoice } from '../share/style.ts';

/** A random draw: every owned finish for the tier, or only the ones the player ticked. */
export type FinishPool = 'all' | string[];
/** A pool draws one of its finishes per card; its item is null and a Gem colorway still recolors the drawn film. */
export type EquippedFinish = { itemId: string | null; colorway: string | null; pool?: FinishPool };

export type ShopSnapshot = {
 balance: number;
 /** No season has ever completed on this device, so the next own Classic season earns the first-season bonus. */
 firstSeasonBonus: boolean;
 owned: string[];
 equipped: Partial<Record<CustomTier, { itemId: string; colorway: string | null }>>;
 /** Card factory choices: one era's finish for one tier, overriding `equipped`. A null item keeps the era's own finish. */
 eras: Partial<Record<CustomTier, Partial<Record<CardEra, EquippedFinish>>>>;
 /** How this device's share images are drawn. */
 shareStyle: ShareStyleChoice;
 /** The board name the daily board last accepted from this device: the only name a nameplate prints. */
 tagName: string | null;
};

/** Coins earned by play, plus purchased coins not taken back by a refund, less what unlocks cost. */
export const BALANCE_SQL = `((SELECT COALESCE(SUM(credit), 0) FROM shop_completions)
  + (SELECT COALESCE(SUM(coins - clawback), 0) FROM shop_purchases)
  - (SELECT COALESCE(SUM(cost), 0) FROM shop_owned))`;

/** Read all three parts from one SQLite snapshot, even when another tab is buying a finish. */
export async function readShop(db: Db): Promise<ShopSnapshot> {
 const rows = await db.all<Row & { balance: number; first: number; owned: string; equipped: string; eras: string; style: string | null; tag_name: string | null }>(`SELECT
  ${BALANCE_SQL} AS balance,
  NOT EXISTS (SELECT 1 FROM shop_completions) AS first,
  (SELECT json_group_array(item_id) FROM (SELECT item_id FROM shop_owned ORDER BY item_id)) AS owned,
  (SELECT json_group_object(tier, json_object('itemId', item_id, 'colorway', colorway)) FROM shop_equipped) AS equipped,
  (SELECT json_group_array(json_object('tier', tier, 'era', era, 'itemId', item_id, 'colorway', colorway, 'pool', pool)) FROM shop_era_equipped) AS eras,
  (SELECT json_object('theme', theme, 'nameplate', nameplate, 'era', era, 'tier', tier, 'brag', brag) FROM share_style WHERE id = 1) AS style,
  (SELECT board_name FROM daily_runs WHERE board_name IS NOT NULL ORDER BY date DESC LIMIT 1) AS tag_name`);
 const row = rows[0];
 const eras: ShopSnapshot['eras'] = {};
 for (const { tier, era, itemId, colorway, pool } of JSON.parse(row.eras) as ({ tier: CustomTier; era: CardEra; pool: string | null } & Omit<EquippedFinish, 'pool'>)[]) {
  (eras[tier] ??= {})[era] = pool === null ? { itemId, colorway } : { itemId, colorway, pool: pool === 'all' ? 'all' : JSON.parse(pool) };
 }
 return {
  balance: row.balance, firstSeasonBonus: row.first === 1, owned: JSON.parse(row.owned), equipped: JSON.parse(row.equipped), eras,
  shareStyle: row.style ? JSON.parse(row.style) : NO_SHARE_STYLE, tagName: row.tag_name
 };
}

/** The caller includes this receipt in the same transaction as its own completed season. */
export function completionReward(key: string, stamp: string): Statement[] {
 return [{
  sql: 'INSERT INTO shop_completions (key, completed_at, credit) VALUES (?, ?, 1) ON CONFLICT (key) DO NOTHING',
  bind: [key, stamp]
 }];
}

export const FIRST_SEASON_BONUS_KEY = 'bonus:first-season';

/**
 * The one-time first-season bonus token. It must run in the same transaction as, and before, the season's
 * own receipt: it pays only while the device has no completion receipt at all. Profiles that completed
 * anything before (including history migrated as zero-credit receipts) never qualify, and deleting saved
 * seasons does not remove receipts, so the bonus cannot recur.
 */
export function firstSeasonBonus(stamp: string): Statement[] {
 return [{
  sql: 'INSERT INTO shop_completions (key, completed_at, credit) SELECT ?, ?, 1 WHERE NOT EXISTS (SELECT 1 FROM shop_completions)',
  bind: [FIRST_SEASON_BONUS_KEY, stamp]
 }];
}

/** Tokens one save granted: the season's own, the first-season bonus, and a daily run's bonus. */
export type SeasonReward = { season: number; bonus: number; daily: number };

/** Tokens granted by the write stamped `stamp`; a revisit keeps its earlier stamp and so reads as nothing new. */
export async function grantedReward(db: Db, key: string, stamp: string, dailyKey: string | null = null): Promise<SeasonReward> {
 const rows = await db.all<Row & { key: string; credit: number }>(
  'SELECT key, credit FROM shop_completions WHERE completed_at = ? AND key IN (?, ?, ?)', [stamp, key, FIRST_SEASON_BONUS_KEY, dailyKey]);
 const credit = (wanted: string | null) => rows.find(row => row.key === wanted)?.credit ?? 0;
 return { season: credit(key), bonus: credit(FIRST_SEASON_BONUS_KEY), daily: credit(dailyKey) };
}

const ownStatement = (id: string): Statement => ({
 sql: 'INSERT INTO shop_owned (item_id, cost) VALUES (?, ?) ON CONFLICT (item_id) DO NOTHING',
 bind: [id, costOf(id)]
});

/** SQLite checks the balance inside the write transaction; repeated purchases cannot spend twice. */
export async function unlockCosmetic(db: Db, id: string): Promise<void> {
 if (!COSMETICS.some(item => item.id === id)) throw new Error('Unknown cosmetic finish.');
 await db.run([ownStatement(id)]);
}

/** Where a choice applies: every card of a tier, or only that tier's cards from one era (the card factory). */
export type FinishTarget = { tier: CustomTier; era?: CardEra | null };

function checkChoice({ tier, era }: FinishTarget, id: string | null, colorway: string | null): void {
 if (tier !== 'foil' && tier !== 'emboss' && tier !== 'gem') throw new Error('Base cards keep their original finish.');
 if (era != null && !CARD_ERAS.includes(era)) throw new Error('Unknown card era.');
 if (colorway !== null && tier !== 'gem') throw new Error('Colorways are only available for Gem holo patterns.');
 appearanceFor(id, colorway);
 if (id !== null && !itemsForTier(tier).some(item => item.id === id)) throw new Error('That finish is not compatible with this card tier.');
 if (id === null && colorway !== null && era == null) throw new Error('Recolor an era’s own holo in the card factory, or choose a holo pattern.');
}

function equipStatement({ tier, era }: FinishTarget, id: string | null, colorway: string | null): Statement {
 if (era != null) return {
  sql: `INSERT INTO shop_era_equipped (tier, era, item_id, colorway, pool) VALUES (?, ?, ?, ?, NULL)
   ON CONFLICT (tier, era) DO UPDATE SET item_id = excluded.item_id, colorway = excluded.colorway, pool = NULL`,
  bind: [tier, era, id, colorway]
 };
 if (id === null) return { sql: 'DELETE FROM shop_equipped WHERE tier = ?', bind: [tier] };
 return {
  sql: `INSERT INTO shop_equipped (tier, item_id, colorway) VALUES (?, ?, ?)
   ON CONFLICT (tier) DO UPDATE SET item_id = excluded.item_id, colorway = excluded.colorway`,
  bind: [tier, id, colorway]
 };
}

/** The unlocks a choice needs: its plate or pattern and its colorway. */
export function unlocksFor(id: string | null, colorway: string | null): string[] {
 return [...(id === null ? [] : [id]), ...(colorway === null ? [] : [colorwayItemId(colorway)])];
}

/**
 * Unlocks whatever the choice still needs and applies it in one transaction: a refused purchase applies
 * nothing, and an applied finish or colorway is always owned.
 */
export async function unlockAndEquip(db: Db, target: FinishTarget, id: string | null, colorway: string | null = null): Promise<void> {
 checkChoice(target, id, colorway);
 await db.run([...unlocksFor(id, colorway).map(ownStatement), equipStatement(target, id, colorway)]);
}

/** Applies an owned choice; SQLite refuses anything not yet unlocked. A deck-wide null restores the era originals. */
export async function equipCosmetic(db: Db, target: FinishTarget, id: string | null, colorway: string | null = null): Promise<void> {
 checkChoice(target, id, colorway);
 await db.run([equipStatement(target, id, colorway)]);
}

/**
 * Gives one era's cards a random finish each, drawn from every owned finish for the tier or from a ticked
 * selection of owned ones. SQLite refuses a selection with anything not yet unlocked.
 */
export async function equipRandom(db: Db, { tier, era }: { tier: CustomTier; era: CardEra }, pool: FinishPool, colorway: string | null = null, unlockColorway = false): Promise<void> {
 checkChoice({ tier, era }, null, colorway);
 if (pool !== 'all' && (pool.length === 0 || pool.some(id => !itemsForTier(tier).some(item => item.id === id)))) throw new Error('Pick at least one finish for this card tier.');
 await db.run([
  ...(unlockColorway && colorway ? [ownStatement(colorwayItemId(colorway))] : []),
  {
   sql: `INSERT INTO shop_era_equipped (tier, era, item_id, colorway, pool) VALUES (?, ?, NULL, ?, ?)
    ON CONFLICT (tier, era) DO UPDATE SET item_id = NULL, colorway = excluded.colorway, pool = excluded.pool`,
   bind: [tier, era, colorway, pool === 'all' ? 'all' : JSON.stringify([...pool].sort())]
  }
 ]);
}

/** Returns one era to the deck-wide choice for its tier. */
export async function resetEra(db: Db, tier: CustomTier, era: CardEra): Promise<void> {
 checkChoice({ tier, era }, null, null);
 await db.run([{ sql: 'DELETE FROM shop_era_equipped WHERE tier = ? AND era = ?', bind: [tier, era] }]);
}

/** The unlocks a share style needs: its theme, the nameplate metal and every metal below it when the tag shows, its era, and its tier with every rung below. */
export function shareStyleUnlocks(choice: ShareStyleChoice): string[] {
 const tier = SHARE_TIERS.find(entry => `${TIER_PREFIX}${entry.id}` === choice.tier);
 return [choice.theme, ...(choice.nameplate ? nameplateLadder(choice.nameplate) : []), choice.era, ...(tier ? tierLadder(tier.id) : [])].filter((id): id is string => id !== null);
}

/** Unlocks what the style still needs and applies it in one transaction, like `unlockAndEquip`. The honour is earned, not bought. */
export async function setShareStyle(db: Db, choice: ShareStyleChoice): Promise<void> {
 const kind = (id: string | null) => id === null ? null : COSMETICS.find(item => item.id === id)?.kind;
 if (choice.theme !== null && kind(choice.theme) !== 'theme') throw new Error('Unknown team theme.');
 if (choice.nameplate !== null && !isNameplateFinish(choice.nameplate)) throw new Error('Unknown nameplate finish.');
 if (choice.era !== null && kind(choice.era) !== 'share-era') throw new Error('Unknown share look.');
 if (choice.tier !== null && kind(choice.tier) !== 'share-tier') throw new Error('Unknown share tier.');
 if (choice.era !== null && choice.tier === null) throw new Error('A share look needs a tier.');
 if (choice.brag !== null && !honourBrag(choice.brag)) throw new Error('Unknown honour.');
 await db.run([...shareStyleUnlocks(choice).map(ownStatement), {
  sql: `INSERT INTO share_style (id, theme, nameplate, era, tier, brag) VALUES (1, ?, ?, ?, ?, ?)
   ON CONFLICT (id) DO UPDATE SET theme = excluded.theme, nameplate = excluded.nameplate, era = excluded.era, tier = excluded.tier, brag = excluded.brag`,
  bind: [choice.theme, choice.nameplate, choice.era, choice.tier, choice.brag]
 }]);
}
