import { describe, expect, it } from 'vitest';
import { brokenDb, memoryDb } from '../storage/test-db.ts';
import type { CustomTier } from './catalogue.ts';
import { completionReward, equipCosmetic, equipRandom, readShop, resetEra, setShareStyle, unlockAndEquip, unlockCosmetic } from './ledger.ts';

const plate = 'plate:brushed';
const otherPlate = 'plate:hammered';
const film = 'film:refractor';

describe('cosmetic token ledger', () => {
 it('starts empty and credits each completion identity only once', async () => {
  const { db } = await memoryDb();
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: [], equipped: {} });
  await db.run(completionReward('classic:first', 'first'));
  await db.run(completionReward('classic:first', 'later'));
  await db.run(completionReward('draft:first', 'next'));
  expect((await readShop(db)).balance).toBe(2);
  expect(await db.all('SELECT * FROM shop_completions ORDER BY key')).toEqual([
   { key: 'classic:first', completed_at: 'first', credit: 1 },
   { key: 'draft:first', completed_at: 'next', credit: 1 }
  ]);
 });

 it('refuses purchases without credit, unknown items, and unowned equipment', async () => {
  const { db } = await memoryDb();
  await expect(unlockCosmetic(db, plate)).rejects.toThrow('Not enough tokens');
  await expect(unlockCosmetic(db, 'missing')).rejects.toThrow('Unknown cosmetic');
  await expect(equipCosmetic(db, { tier: 'foil' }, plate)).rejects.toThrow('Unlock this finish');
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: [], equipped: {} });
 });

 it('unlocks and applies a finish together, or neither when the balance refuses it', async () => {
  const { db } = await memoryDb();
  await expect(unlockAndEquip(db, { tier: 'foil' }, plate)).rejects.toThrow('Not enough tokens');
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: [], equipped: {} });
  await db.run(completionReward('classic:first', 'first'));
  await unlockAndEquip(db, { tier: 'foil' }, plate);
  await unlockAndEquip(db, { tier: 'foil' }, plate);
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: [plate], equipped: { foil: { itemId: plate, colorway: null } } });
  // An owned plate applies to the other foil tier without spending again.
  await unlockAndEquip(db, { tier: 'emboss' }, plate);
  expect(await readShop(db)).toMatchObject({ balance: 0, equipped: { foil: { itemId: plate }, emboss: { itemId: plate } } });
 });

 it('serializes competing purchases against the actual balance', async () => {
  const { db } = await memoryDb();
  await db.run(completionReward('classic:first', 'first'));
  const attempts = await Promise.allSettled([unlockCosmetic(db, plate), unlockCosmetic(db, otherPlate)]);
  expect(attempts.filter(attempt => attempt.status === 'fulfilled')).toHaveLength(1);
  expect(attempts.filter(attempt => attempt.status === 'rejected')).toHaveLength(1);
  const snapshot = await readShop(db);
  expect(snapshot.balance).toBe(0);
  expect(snapshot.owned).toHaveLength(1);
 });

 it('makes simultaneous and repeated purchases of the same unlock free after the first', async () => {
  const { db } = await memoryDb();
  await db.run(completionReward('classic:first', 'first'));
  await Promise.all([unlockCosmetic(db, plate), unlockCosmetic(db, plate)]);
  await unlockCosmetic(db, plate);
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: [plate], equipped: {} });
 });

 it('equips one purchased plate independently on Silver and Gold and resets only the chosen tier', async () => {
  const { db } = await memoryDb();
  await db.run([...completionReward('classic:first', 'first'), ...completionReward('draft:second', 'second')]);
  await unlockCosmetic(db, plate);
  await unlockCosmetic(db, otherPlate);
  await equipCosmetic(db, { tier: 'foil' }, plate);
  await equipCosmetic(db, { tier: 'emboss' }, plate);
  await equipCosmetic(db, { tier: 'emboss' }, otherPlate);
  expect((await readShop(db)).equipped).toEqual({ foil: { itemId: plate, colorway: null }, emboss: { itemId: otherPlate, colorway: null } });
  await equipCosmetic(db, { tier: 'foil' }, null);
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: [plate, otherPlate], equipped: { emboss: { itemId: otherPlate, colorway: null } } });
 });

 it('sells colorways as their own unlocks and rejects incompatible tiers or custom palettes', async () => {
  const { db } = await memoryDb();
  await db.run([...completionReward('draft:first', 'first'), ...completionReward('classic:second', 'second')]);
  await unlockCosmetic(db, film);
  await expect(equipCosmetic(db, { tier: 'gem' }, film, 'ice')).rejects.toThrow('Unlock this colorway');
  await unlockAndEquip(db, { tier: 'gem' }, film, 'ice');
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: ['colorway:ice', film], equipped: { gem: { itemId: film, colorway: 'ice' } } });
  await expect(unlockAndEquip(db, { tier: 'gem' }, film, 'aurora')).rejects.toThrow('Not enough tokens');
  expect((await readShop(db)).equipped.gem).toEqual({ itemId: film, colorway: 'ice' });
  await expect(equipCosmetic(db, { tier: 'foil' }, film)).rejects.toThrow('not compatible');
  await expect(equipCosmetic(db, { tier: 'gem' }, plate)).rejects.toThrow('not compatible');
  await expect(equipCosmetic(db, { tier: 'foil' }, plate, 'ice')).rejects.toThrow('only available for Gem');
  await expect(equipCosmetic(db, { tier: 'gem' }, film, 'custom')).rejects.toThrow('Unknown holo colorway');
  await expect(equipCosmetic(db, { tier: 'gem' }, film, 'missing')).rejects.toThrow('Unknown holo colorway');
  await expect(equipCosmetic(db, { tier: 'base' as CustomTier }, null)).rejects.toThrow('Base cards');
  await expect(equipCosmetic(db, { tier: 'gem' }, null, 'ice')).rejects.toThrow('card factory');
  await equipCosmetic(db, { tier: 'gem' }, film);
  expect((await readShop(db)).equipped.gem).toEqual({ itemId: film, colorway: null });
  await equipCosmetic(db, { tier: 'gem' }, null);
  expect((await readShop(db)).equipped).toEqual({});
 });

 it('lets the card factory recolor one era’s own holo and return it to the deck choice', async () => {
  const { db } = await memoryDb();
  await db.run(completionReward('classic:first', 'first'));
  await unlockAndEquip(db, { tier: 'gem', era: '1980s' }, null, 'synthwave');
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: ['colorway:synthwave'], eras: { gem: { '1980s': { itemId: null, colorway: 'synthwave' } } } });
  // An owned colorway applies to other eras without spending again.
  await equipCosmetic(db, { tier: 'gem', era: '1990s' }, null, 'synthwave');
  await expect(equipCosmetic(db, { tier: 'gem', era: '2000s' }, film)).rejects.toThrow('Unlock this finish');
  await expect(equipCosmetic(db, { tier: 'gem', era: '1890s' as never }, null, 'synthwave')).rejects.toThrow('Unknown card era');
  await resetEra(db, 'gem', '1980s');
  expect((await readShop(db)).eras).toEqual({ gem: { '1990s': { itemId: null, colorway: 'synthwave' } } });
 });

 it('draws one era’s cards from owned finishes, refusing an unowned pick, and a plain choice clears the draw', async () => {
  const { db } = await memoryDb();
  await db.run([...completionReward('classic:a', 'a'), ...completionReward('classic:b', 'b')]);
  await unlockCosmetic(db, plate);
  await unlockCosmetic(db, otherPlate);
  await equipRandom(db, { tier: 'foil', era: '2000s' }, 'all');
  expect((await readShop(db)).eras.foil?.['2000s']).toEqual({ itemId: null, colorway: null, pool: 'all' });
  await equipRandom(db, { tier: 'foil', era: '2000s' }, [otherPlate, plate]);
  expect((await readShop(db)).eras.foil?.['2000s']).toEqual({ itemId: null, colorway: null, pool: [plate, otherPlate] });
  await expect(equipRandom(db, { tier: 'foil', era: '2000s' }, [plate, 'plate:sunburst'])).rejects.toThrow('Unlock every finish');
  await expect(equipRandom(db, { tier: 'gem', era: '2000s' }, [plate])).rejects.toThrow('Pick at least one finish');
  await equipCosmetic(db, { tier: 'foil', era: '2000s' }, plate);
  expect((await readShop(db)).eras.foil?.['2000s']).toEqual({ itemId: plate, colorway: null });
 });

 it('rolls back an entire overspending transaction and keeps receipts when a later statement fails', async () => {
  const { db } = await memoryDb();
  await db.run(completionReward('classic:first', 'first'));
  await expect(db.run([
   { sql: 'INSERT INTO shop_owned (item_id) VALUES (?)', bind: [plate] },
   { sql: 'INSERT INTO shop_owned (item_id) VALUES (?)', bind: [otherPlate] }
  ])).rejects.toThrow('Not enough tokens');
  expect(await readShop(db)).toMatchObject({ balance: 1, owned: [], equipped: {} });
  await expect(db.run([...completionReward('draft:rolled-back', 'next'), { sql: 'INSERT INTO missing_table VALUES (1)' }])).rejects.toThrow();
  expect((await readShop(db)).balance).toBe(1);
  expect(await db.all("SELECT * FROM shop_completions WHERE key = 'draft:rolled-back'")).toEqual([]);
 });

 it('enforces integer credits and ownership in SQLite itself', async () => {
  const { db } = await memoryDb();
  for (const credit of [-1, 0.5, 2]) {
   await expect(db.run([{ sql: 'INSERT INTO shop_completions VALUES (?, ?, ?)', bind: [`invalid:${credit}`, 'stamp', credit] }])).rejects.toThrow();
  }
  await expect(db.run([{ sql: "INSERT INTO shop_equipped VALUES ('foil', ?, NULL)", bind: [plate] }])).rejects.toThrow('Unlock this finish');
  await db.run(completionReward('classic:first', 'first'));
  await unlockCosmetic(db, plate);
  await equipCosmetic(db, { tier: 'foil' }, plate);
  await expect(db.run([{ sql: 'UPDATE shop_equipped SET item_id = ?', bind: [otherPlate] }])).rejects.toThrow('Unlock this finish');
 });

 it('surfaces database failures instead of reporting a successful purchase or equipment change', async () => {
  await expect(readShop(brokenDb)).rejects.toThrow('blocked');
  await expect(unlockCosmetic(brokenDb, plate)).rejects.toThrow('blocked');
  await expect(equipCosmetic(brokenDb, { tier: 'foil' }, plate)).rejects.toThrow('blocked');
 });

 it('buys a share style at its price and applies it, or neither when the balance falls short', async () => {
  const { db } = await memoryDb();
  for (let index = 0; index < 14; index++) await db.run(completionReward(`classic:${index}`, String(index)));
  const style = { theme: 'theme:ATL', nameplate: 'chrome' as const, era: null, tier: null, brag: null };
  // 10 + 5 = 15 tokens; 14 refuses the whole style.
  await expect(setShareStyle(db, style)).rejects.toThrow('Not enough tokens');
  expect(await readShop(db)).toMatchObject({ balance: 14, owned: [], shareStyle: { theme: null, nameplate: null } });
  await db.run(completionReward('classic:last', 'last'));
  await setShareStyle(db, style);
  expect(await readShop(db)).toMatchObject({ balance: 0, shareStyle: style });
  // A higher metal costs every rung up to it; owned pieces come off for free.
  await expect(setShareStyle(db, { ...style, nameplate: 'holo' })).rejects.toThrow('Not enough tokens');
  for (let index = 0; index < 25; index++) await db.run(completionReward(`classic:up${index}`, `up${index}`));
  await setShareStyle(db, { ...style, nameplate: 'holo' });
  expect(await readShop(db)).toMatchObject({ balance: 0, shareStyle: { theme: 'theme:ATL', nameplate: 'holo' } });
  await setShareStyle(db, { theme: null, nameplate: null, era: null, tier: null, brag: null });
  expect(await readShop(db)).toMatchObject({ balance: 0, shareStyle: { theme: null, nameplate: null } });
  await expect(setShareStyle(db, { ...style, theme: 'plate:brushed' })).rejects.toThrow('Unknown team theme');
  // An earned honour prints for free; anything else is refused.
  await setShareStyle(db, { ...style, brag: 'ball-knower:2026-11:3' });
  expect(await readShop(db)).toMatchObject({ balance: 0, shareStyle: { brag: 'ball-knower:2026-11:3' } });
  await expect(setShareStyle(db, { ...style, brag: 'ball-knower:2026-13:1' })).rejects.toThrow('Unknown honour');
 });

 it('climbs the era ladder: a tier buys every rung below it, and a look needs a tier', async () => {
  const { db } = await memoryDb();
  for (let index = 0; index < 64; index++) await db.run(completionReward(`classic:${index}`, String(index)));
  const gold = { theme: null, nameplate: null, era: 'share-era:1970s', tier: 'share-tier:emboss', brag: null };
  // 15 for the look + 10 Silver + 40 Gold = 65; 64 refuses all of it.
  await expect(setShareStyle(db, gold)).rejects.toThrow('Not enough tokens');
  expect(await readShop(db)).toMatchObject({ balance: 64, owned: [] });
  await db.run(completionReward('classic:last', 'last'));
  await setShareStyle(db, gold);
  expect(await readShop(db)).toMatchObject({ balance: 0, owned: ['share-era:1970s', 'share-tier:base', 'share-tier:emboss', 'share-tier:foil'], shareStyle: gold });
  // Stepping down to an owned rung is free; Gem still costs its 80.
  await setShareStyle(db, { ...gold, tier: 'share-tier:foil' });
  await expect(setShareStyle(db, { ...gold, tier: 'share-tier:gem' })).rejects.toThrow('Not enough tokens');
  await expect(setShareStyle(db, { ...gold, tier: null })).rejects.toThrow('needs a tier');
  // A finish alone frames the standard image.
  await setShareStyle(db, { ...gold, era: null });
  expect((await readShop(db)).shareStyle).toEqual({ ...gold, era: null });
  // The table refuses a rung whose ladder is not owned, even when the row is written directly.
  await db.run([{ sql: "INSERT INTO shop_owned (item_id, cost) VALUES ('share-era:1950s', 0)", bind: [] }]);
  await expect(db.run([{ sql: "UPDATE share_style SET era = 'share-era:1950s', tier = 'share-tier:gem' WHERE id = 1", bind: [] }])).rejects.toThrow();
 });

 it('unlocks a colorway atomically when equipping a random pool', async () => {
  const { db } = await memoryDb();
  for (let i = 0; i < 4; i++) await db.run(completionReward(`classic:pool-${i}`, `t${i}`));
  await unlockCosmetic(db, film);
  await equipRandom(db, { tier: 'gem', era: '1980s' }, 'all', 'aurora', true);
  const shop = await readShop(db);
  expect(shop.owned).toContain('colorway:aurora');
  expect(shop.eras.gem?.['1980s']).toEqual({ itemId: null, colorway: 'aurora', pool: 'all' });
 });
});
