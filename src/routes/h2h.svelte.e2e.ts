import { expect, test, type Page } from '@playwright/test';
import { availableCandidates, commitPick, createDraft, legalSlots, replayInput, rollDraft, selectHomeStadium } from '../lib/game/draft.ts';
import { libraryKey, type LibraryEntry } from '../lib/game/library.ts';
import { LEGACY_KEYS } from '../lib/storage/legacy.ts';
import { encodeReplay } from '../lib/game/share.ts';
import { seriesHash } from '../lib/game/replay-link.ts';
import { SLOTS, type Draft, type Manifest } from '../lib/game/types.ts';
import { currentManifest, currentMedia, currentRankings, deviceDraftText, STORAGE_KEY } from './draft-test-fixtures.ts';
import { finishFor, finishRoleFor } from '../lib/cards/finish.ts';
import type { Db } from '../lib/storage/sql.ts';
import { selectPhoto } from '../lib/media/client.ts';
import { isHitter } from '../lib/components/candidate-ranking.ts';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
test.setTimeout(300000);

const ACTIVE_SAVE = '{"sentinel":"active run"}';

/** A complete draft from the live manifest, taking the first legal candidate each roll. */
function completeDraft(manifest: Manifest, seed: number, stadium: number): Draft {
 for (let attempt = seed; attempt < seed + 50; attempt++) {
  try {
   let draft = selectHomeStadium(createDraft(manifest, attempt), manifest, manifest.stadiums[stadium].ref.id);
   while (draft.picks.length < SLOTS.length) {
    draft = rollDraft(draft, manifest);
    const candidate = availableCandidates(draft, manifest).find(item => legalSlots(draft, item, manifest).length);
    if (!candidate) throw new Error('dead end');
    draft = commitPick(draft, manifest, candidate.seasonId, legalSlots(draft, candidate, manifest)[0]);
   }
   return draft;
  } catch { /* try the next seed */ }
 }
 throw new Error('No complete draft within 50 seeds');
}

function entry(manifest: Manifest, draft: Draft, key: string, wins: number, nickname?: string): LibraryEntry {
 const stadium = manifest.stadiums.find(item => item.ref.id === draft.homeStadium!.id)!;
 return {
  key, savedAt: new Date(2026, 0, wins).toISOString(), token: encodeReplay(draft),
  schemaVersion: draft.schemaVersion, modelVersion: draft.modelVersion, dataVersion: draft.dataVersion,
  record: { wins, losses: 162 - wins }, runs: { scored: 700 + wins, allowed: 700 }, batting: [], pitching: [], stadium: { id: stadium.ref.id, name: stadium.name },
  roster: draft.picks.map(pick => ({ seasonId: pick.seasonId, slot: pick.slot, label: pick.seasonId })),
  ...(nickname ? { nickname } : {})
 };
}

async function gameSummaries(page: Page): Promise<string[]> {
 await expect(page.getByRole('heading', { level: 1, name: /win 3–[012]$/ })).toBeVisible({ timeout: 240000 });
 return page.locator('.games .game-head').allInnerTexts();
}

test('grade grouping toggles without changing selection and sorts within each grade', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const draft = completeDraft(manifest, 1, 0);
 const library = [
  { ...entry(manifest, draft, 'recent-a', 143, 'Recent A'), savedAt: new Date(4).toISOString() },
  { ...entry(manifest, draft, 'strong-a', 144, 'Strong A'), savedAt: new Date(3).toISOString() },
  { ...entry(manifest, draft, 's-club', 151, 'S club'), savedAt: new Date(2).toISOString(), dataVersion: '0'.repeat(64) },
  { ...entry(manifest, draft, 'ungraded', 3, 'Partial club'), savedAt: new Date(1).toISOString(), record: { wins: 3, losses: 4 } }
 ];
 await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); },
  { key: LEGACY_KEYS.library, value: JSON.stringify(library) });
 await page.goto('/seasons');
 const grouping = page.getByRole('button', { name: 'Group by grade', exact: true });
 const flat = page.getByRole('list', { name: 'Saved teams', exact: true });
 await expect(grouping).toHaveAttribute('aria-pressed', 'false');
 await expect(flat.locator('.title')).toHaveText(['S club', 'Strong A', 'Recent A', 'Partial club']);
 await flat.getByRole('button').filter({ hasText: 'Recent A' }).click();
 await grouping.click();
 await expect(grouping).toHaveAttribute('aria-pressed', 'true');
 expect(await page.locator('.grade-group').evaluateAll(groups => groups.map(group => group.getAttribute('aria-label')))).toEqual(['S teams', 'A teams', 'Ungraded teams']);
 const gradeA = page.getByRole('list', { name: 'A teams', exact: true });
 await expect(gradeA.locator('.title')).toHaveText(['Strong A', 'Recent A']);
 await expect(gradeA.getByRole('button').filter({ hasText: 'Recent A' })).toHaveAttribute('aria-pressed', 'true');
 await page.getByRole('button', { name: 'Most recent', exact: true }).click();
 await expect(gradeA.locator('.title')).toHaveText(['Recent A', 'Strong A']);
 await expect(page.getByRole('region', { name: 'S teams', exact: true })).toContainText('Retired');
 await expect(page.getByRole('list', { name: 'Ungraded teams', exact: true }).locator('.title')).toHaveText(['Partial club']);
 await grouping.click();
 await expect(flat.locator('.title')).toHaveText(['Recent A', 'Strong A', 'S club', 'Partial club']);
 await expect(flat.getByRole('button').filter({ hasText: 'Recent A' })).toHaveAttribute('aria-pressed', 'true');
});

test('retired teams display identifiable cards without restoring replay or head-to-head eligibility', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const draft = completeDraft(manifest, 1, 0);
 const media = await currentMedia(request);
 const portrait = draft.picks.slice(0, -1).flatMap(pick => {
  const candidate = manifest.candidates.find(candidate => candidate.seasonId === pick.seasonId)!;
  const photo = selectPhoto(media, candidate.playerId, Number(pick.seasonId.split(':')[1]), pick.franchiseId);
  return isHitter(pick.slot) && photo ? [{ pick, photo }] : [];
 })[0];
 if (!portrait) throw new Error('The archived-team fixture needs a rostered hitter with an approved photo.');
 const archived: LibraryEntry = {
  ...entry(manifest, draft, 'archived-display', 93, 'Archived club'),
  batting: [{
   seasonId: portrait.pick.seasonId, slot: portrait.pick.slot, label: 'Saved star', war: 5,
   PA: 600, AB: 550, H: 150, doubles: 20, triples: 3, HR: 15, BB: 40, HBP: 5, SF: 5, RBI: 60, SB: 10, grandSlams: 0, walkOffHomeRuns: 0
  }],
  token: 'obsolete-draft-replay',
  dataVersion: '0'.repeat(64),
  roster: draft.picks.map((pick, index) => index === draft.picks.length - 1
   ? { seasonId: 'unavailable-season', slot: pick.slot, label: 'Unavailable historical card' }
   : { seasonId: pick.seasonId, slot: pick.slot, label: `Saved player ${index + 1}` })
 };
 const current = entry(manifest, draft, await libraryKey(draft), 91, 'Current club');
 await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); },
  { key: LEGACY_KEYS.library, value: JSON.stringify([archived, current]) });
 await page.goto('/seasons');
 const tiles = page.getByRole('list', { name: 'Saved teams' });
 const retired = tiles.getByRole('button').filter({ hasText: 'Archived club' });
 await expect(retired).toContainText('Retired');
 const savedRows = () => page.evaluate(async () => {
  // Browser test builds expose the initialized device database.
  const device = window as unknown as { __deviceDb: Db };
  return Promise.all([device.__deviceDb.all('SELECT * FROM seasons ORDER BY key'), device.__deviceDb.all('SELECT * FROM season_cards ORDER BY season_key, position')]);
 });
 const before = await savedRows();
 await retired.click();
 const detail = page.getByRole('region', { name: 'Archived club', exact: true });
 await expect(detail.locator('.roster .card[data-identity]')).toHaveCount(draft.picks.length - 1);
 await expect(detail.locator('.roster .placeholder')).toHaveText(draft.picks[draft.picks.length - 1].slot);
 await expect(retired.locator('.collage img').first()).toHaveAttribute('src', portrait.photo.url);
 await expect(retired.locator('.collage img').first()).toHaveJSProperty('complete', true);
 await expect(detail.getByRole('link', { name: 'Watch season replay' })).toHaveCount(0);
 await expect(detail.getByRole('button', { name: 'Copy replay link' })).toHaveCount(0);
 await page.getByRole('button', { name: 'Head-to-head', exact: true }).click();
 await tiles.getByRole('button').filter({ hasText: 'Current club' }).click();
 await expect(page.getByText('A retired team can’t play head-to-head.', { exact: true })).toBeVisible();
 await expect(page.getByRole('link', { name: 'Play best-of-five' })).toHaveCount(0);
 expect(await savedRows()).toEqual(before);
});

test('pairs gallery cards, preserves cancelled selections, shares identical games, and leaves the active draft untouched', async ({ page, browser, request, baseURL }) => {
 const manifest = await currentManifest(request);
 const aces = completeDraft(manifest, 1, 0);
 const bombers = completeDraft(manifest, 101, 5);
 const rankings = await currentRankings(request);
 const finishCase = aces.picks.map((pick, index) => {
  const ranking = rankings.seasons[pick.seasonId];
  const eligible = manifest.candidates.find(candidate => candidate.seasonId === pick.seasonId)?.eligibleSlots ?? [];
  return { index, finish: finishFor(finishRoleFor(eligible, pick.slot), ranking?.battingWAR162, ranking?.pitchingWAR162, rankings.finishCuts) };
 }).find(item => item.finish !== 'base');
 if (!finishCase) throw new Error('This browser fixture needs a ranked foil, gold, or Gem card.');
 const library = [
  // Real library keys, so the recorded series finds both clubs.
  entry(manifest, aces, await libraryKey(aces), 91, 'Aces'),
  entry(manifest, bombers, await libraryKey(bombers), 99, 'Bombers'),
  { ...entry(manifest, aces, 'k-old', 120, 'Old timers'), schemaVersion: 4, modelVersion: 'pa-v3' }
 ];
 await page.addInitScript(({ key, active, libraryKey, value }) => {
  if (!localStorage.getItem(libraryKey)) {
   localStorage.setItem(key, active);
   localStorage.setItem(libraryKey, value);
  }
 }, { key: STORAGE_KEY, active: ACTIVE_SAVE, libraryKey: LEGACY_KEYS.library, value: JSON.stringify(library) });

 await page.goto('/seasons');
 const tiles = page.getByRole('list', { name: 'Saved teams' }).locator('button[data-entry]');
 await expect(tiles).toHaveCount(3);
 await expect(tiles.locator('.title')).toHaveText(['Old timers', 'Bombers', 'Aces']);
 await expect(tiles.nth(0)).toContainText('Retired');

 const tile = (name: string) => page.getByRole('list', { name: 'Saved teams' }).getByRole('button').filter({ hasText: name });
 await page.getByRole('button', { name: 'Head-to-head', exact: true }).click();
 await tile('Aces').click();
 await tile('Bombers').click();
 await page.getByRole('link', { name: 'Play best-of-five' }).click();
 await expect(page).toHaveURL(/\/h2h#a=/);
 // Phones fold the main navigation into Menu, which still marks the current destination.
 await page.getByRole('button', { name: 'Menu' }).click();
 await expect(page.getByRole('navigation', { name: 'More' }).getByRole('link', { name: 'My teams' })).toHaveAttribute('aria-current', 'page');
 await page.keyboard.press('Escape');
 await expect(page.getByRole('status').filter({ hasText: /Replaying|Playing|Game/ })).toBeVisible();
 await page.getByRole('button', { name: 'Cancel series' }).click();
 await expect(page).toHaveURL(/\/seasons#a=/);
 await expect(page.getByRole('heading', { name: 'Head-to-head', level: 2 })).toBeVisible();
 const rosterA = page.getByRole('region', { name: 'Aces roster' });
 await expect(rosterA.getByRole('button', { name: /Inspect/ })).toHaveCount(16);
 await expect(rosterA.getByRole('button', { name: /Inspect/ }).nth(finishCase.index).locator('.card')).toHaveAttribute('data-finish', finishCase.finish);
 await rosterA.getByRole('button', { name: /Inspect/ }).first().click();
 await expect(page.locator('[data-card-reader]:popover-open')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByRole('button', { name: 'Play best-of-five' })).toBeEnabled();
 await page.getByRole('button', { name: 'Back to My teams' }).click();
 await expect(page).toHaveURL(/\/seasons$/);
 await expect(tile('Aces')).toHaveAttribute('aria-pressed', 'true');
 await expect(tile('Bombers')).toHaveAttribute('aria-pressed', 'true');
 await expect(page.getByRole('region', { name: /Aces vs Bombers/ })).toBeVisible();
 await page.getByRole('link', { name: 'Play best-of-five' }).click();
 const played = await gameSummaries(page);
 expect(played.length).toBeGreaterThanOrEqual(3);
 expect(played.length).toBeLessThanOrEqual(5);
 await expect(page.getByText('Series MVP')).toBeVisible();
 await expect(rosterA.getByRole('button', { name: /Inspect/ }).nth(finishCase.index).locator('.card')).toHaveAttribute('data-finish', finishCase.finish);
 await page.getByRole('button', { name: /Inspect Series MVP/ }).click();
 await expect(page.locator('[data-card-reader]:popover-open')).toBeVisible();
 await page.keyboard.press('Escape');
 expect(await deviceDraftText(page)).toBe(ACTIVE_SAVE);

 const seriesUrl = page.url();
 expect(seriesUrl).toMatch(/\/h2h#a=.+&an=Aces&b=.+&bn=Bombers$/);
 const fresh = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
 const other = await fresh.newPage();
 // Empty setup URLs return to the gallery; a shared URL still runs without any saved clubs.
 await other.goto('/h2h');
 await expect(other).toHaveURL(/\/seasons$/);
 await expect(other.getByRole('button', { name: 'Use two replay links' })).toBeVisible();
 await other.goto(seriesUrl);
 expect(await gameSummaries(other)).toEqual(played);
 // A new hash on the existing results page starts the same deterministic matchup.
 await other.goto(`${seriesUrl}&replay=again`);
 await expect(other.getByRole('status').filter({ hasText: /Checking|Replaying|Playing|Game/ })).toBeVisible();
 expect(await gameSummaries(other)).toEqual(played);
 await fresh.close();

 // The finished series joins this device's head-to-head history.
 const champion = (await page.getByRole('heading', { level: 1 }).innerText()).startsWith('Aces') ? 'Aces' : 'Bombers';
 await page.getByRole('button', { name: 'Play another series' }).click();
 await expect(page).toHaveURL(/\/seasons$/);
 await expect(tile(champion)).toContainText('H2H 1–0');
 await expect(tile(champion === 'Aces' ? 'Bombers' : 'Aces')).toContainText('H2H 0–1');
 await tile('Aces').click();
 await tile('Bombers').click({ modifiers: ['ControlOrMeta'] });
 const tape = page.getByRole('region', { name: /Aces vs Bombers/ });
 await expect(tape.getByRole('row', { name: /Series won head-to-head/ })).toContainText(champion === 'Aces' ? /1\s*Series won head-to-head\s*0/ : /0\s*Series won head-to-head\s*1/);
 await expect(tape.getByRole('link', { name: 'Play best-of-five' })).toHaveAttribute('href', /^\/h2h#a=.+&an=Aces&b=.+&bn=Bombers$/);
 // A saved club returns to its own full results page without disturbing the active run.
 await page.goto('/seasons');
 await tile('Aces').click();
 const results = page.getByRole('region', { name: 'Aces' }).getByRole('link', { name: 'Watch season replay' });
 await expect(results).toHaveAttribute('href', `/#replay=${library[0].token}`);
 await results.click();
 await expect(page.locator('#results-heading')).toBeVisible({ timeout: 120000 });
 expect(await deviceDraftText(page)).toBe(ACTIVE_SAVE);
});


test('plays two pasted replay links from an empty gallery without collecting either imported roster', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const replayA = encodeReplay(completeDraft(manifest, 201, 2));
 const replayB = encodeReplay(completeDraft(manifest, 301, 8));
 await page.goto('/seasons');
 await page.getByRole('button', { name: 'Use two replay links' }).click();

 await page.getByLabel('Team A replay link').fill(`/#replay=${replayA}`);
 await page.getByLabel('Team name').first().fill('Visitors');
 await page.getByRole('button', { name: 'Use Team A replay' }).click();
 await expect(page.getByRole('heading', { level: 2, name: 'Visitors' })).toBeVisible();
 await expect(page.getByRole('region', { name: 'Visitors roster' }).getByRole('button', { name: /Inspect/ })).toHaveCount(16);

 await page.getByLabel('Team B replay link').fill(`/#replay=${replayB}`);
 await page.getByLabel('Team name').fill('Hosts');
 await page.getByRole('button', { name: 'Use Team B replay' }).click();
 await expect(page.getByRole('heading', { level: 2, name: 'Hosts' })).toBeVisible();
 await expect(page.getByRole('button', { name: 'Play best-of-five' })).toBeEnabled();

 await page.getByRole('button', { name: 'Change team' }).first().click();
 await expect(page.getByLabel('Team A replay link')).toHaveValue(`/#replay=${replayA}`);
 await page.getByRole('button', { name: 'Use Team A replay' }).click();
 await page.getByRole('button', { name: 'Play best-of-five' }).click();
 await expect(page).toHaveURL(/\/h2h#a=.+&an=Visitors&b=.+&bn=Hosts$/);
 await gameSummaries(page);
 await page.getByRole('button', { name: 'Play another series' }).click();
 await expect(page.getByRole('list', { name: 'Saved teams' }).getByRole('button')).toHaveCount(0);
 await page.getByRole('button', { name: 'Menu' }).click();
 await page.getByRole('navigation', { name: 'More' }).getByRole('link', { name: 'Collection' }).click();
 await expect(page.getByRole('heading', { name: 'No cards yet' })).toBeVisible();
});
test('names broken challenge links, focuses the first error, and lets a corrected matchup play', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const replayA = encodeReplay(completeDraft(manifest, 401, 1));
 const replayB = encodeReplay(completeDraft(manifest, 501, 3));
 await page.goto('/seasons');
 await page.getByRole('button', { name: 'Use two replay links' }).click();
 await page.getByLabel('Team A replay link').fill('https://example.com/r/aaaaaaaaaaaaaaaaaaaaaa');
 await page.getByLabel('Team B replay link').fill('/r/aaaaaaaaaaaaaaaaaaaaaa');
 await page.getByRole('button', { name: 'Play best-of-five' }).click();
 await expect(page.getByText('Replay links must come from this site.')).toBeVisible();
 await expect(page.getByText('No replay exists at that link.')).toBeVisible();
 await expect(page.getByLabel('Team A replay link')).toBeFocused();
 await expect(page).toHaveURL(/\/seasons$/);
 await page.getByLabel('Team A replay link').fill(`/#replay=${replayA}`);
 await page.getByRole('button', { name: 'Retry Team A replay' }).click();
 await expect(page.getByLabel('Team B replay link')).toBeFocused();
 await page.getByLabel('Team B replay link').fill(`/#replay=${replayB}`);
 await page.getByRole('button', { name: 'Retry Team B replay' }).click();
 await expect(page.getByText('Replay ready', { exact: true })).toHaveCount(2);
 await page.getByRole('button', { name: 'Play best-of-five' }).click();
 await expect(page).toHaveURL(/\/h2h#a=/);
 await page.getByRole('button', { name: 'Cancel series' }).click();
 await expect(page.getByRole('heading', { name: 'Head-to-head', level: 2 })).toBeVisible();
 await expect(page.getByRole('button', { name: 'Play best-of-five' })).toBeEnabled();
});

test('prefills one saved team, accepts a replay opponent, and restores the gallery selection', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const savedDraft = completeDraft(manifest, 601, 0);
 const opponent = completeDraft(manifest, 701, 4);
 const stored = await request.post('/api/replays', { data: replayInput(opponent) });
 expect(stored.status()).toBe(201);
 const replay = await stored.json() as { id: string; url: string };
 const saved = entry(manifest, savedDraft, await libraryKey(savedDraft), 94, 'Home club');
 await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: LEGACY_KEYS.library, value: JSON.stringify([saved]) });
 await page.goto('/seasons');
 const savedTile = page.getByRole('list', { name: 'Saved teams' }).getByRole('button').filter({ hasText: 'Home club' });
 await savedTile.click();
 await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
 await page.getByRole('button', { name: 'Copy replay link' }).click();
 await expect(page.getByText('Replay link copied.', { exact: true })).toBeVisible();
 const copied = new URL(await page.evaluate(() => navigator.clipboard.readText()));
 expect(copied.pathname).toMatch(/^\/r\/[\w-]+$/);
 await expect(page.getByRole('button', { name: 'Use a replay link' })).toHaveCount(0);
 await page.getByRole('button', { name: 'Head-to-head', exact: true }).click();
 await page.getByRole('button', { name: 'Use a replay link' }).click();
 await expect(page.getByRole('heading', { level: 2, name: 'Home club' })).toBeVisible();
 await expect(page.getByRole('region', { name: 'Home club roster' }).getByRole('button', { name: /Inspect/ })).toHaveCount(16);
 await page.getByRole('button', { name: 'Back to My teams' }).click();
 await expect(savedTile).toHaveAttribute('aria-pressed', 'true');
 await expect(page.getByRole('button', { name: 'Use a replay link' })).toBeFocused();
 await page.keyboard.press('Enter');
 await page.getByLabel('Team B replay link').fill(replay.url);
 await page.getByLabel('Team name').fill('Replay rival');
 await page.getByRole('button', { name: 'Play best-of-five' }).click();
 await expect(page).toHaveURL(/\/h2h#a=.+&an=Home\+club&b=.+&bn=Replay\+rival$/);
 await gameSummaries(page);
 await page.getByRole('button', { name: 'Play another series' }).click();
 await expect(page.getByRole('list', { name: 'Saved teams' }).locator('button[data-entry]')).toHaveCount(1);
 await expect(savedTile).toBeVisible();
});

test('a broken shared matchup offers retry and editing in the gallery, never a standalone chooser', async ({ page }) => {
 const hash = seriesHash({
  'team-a': { link: '/r/aaaaaaaaaaaaaaaaaaaaaa', name: 'Missing club' },
  'team-b': { link: 'https://example.com/r/aaaaaaaaaaaaaaaaaaaaaa', name: 'Foreign club' }
 });
 await page.goto(`/h2h${hash}`);
 await expect(page.getByRole('alert')).toContainText('Team A: No replay exists at that link.');
 await expect(page.getByRole('alert')).toContainText('Team B: Replay links must come from this site.');
 await expect(page.getByRole('textbox')).toHaveCount(0);
 await page.getByRole('button', { name: 'Retry series' }).click();
 await expect(page.getByRole('alert')).toContainText('Team A: No replay exists at that link.');
 await page.getByRole('link', { name: 'Edit matchup' }).click();
 await expect(page).toHaveURL(/\/seasons#a=/);
 await expect(page.getByLabel('Team A replay link')).toHaveValue('/r/aaaaaaaaaaaaaaaaaaaaaa');
 await expect(page.getByLabel('Team B replay link')).toHaveValue('https://example.com/r/aaaaaaaaaaaaaaaaaaaaaa');
 await page.getByRole('button', { name: 'Back to My teams' }).click();
 await expect(page).toHaveURL(/\/seasons$/);
 await expect(page.getByRole('button', { name: 'Use two replay links' })).toBeVisible();
});

test('head-to-head from a shared result carries that team into setup and asks only for the opponent', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const shared = completeDraft(manifest, 801, 3);
 const stored = await request.post('/api/replays', { data: replayInput(shared) });
 expect(stored.status()).toBe(201);
 const replay = await stored.json() as { id: string };
 const savedDraft = completeDraft(manifest, 802, 5);
 const saved = entry(manifest, savedDraft, await libraryKey(savedDraft), 97, 'Home club');
 await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: LEGACY_KEYS.library, value: JSON.stringify([saved]) });
 await page.goto(`/r/${replay.id}`);
 const heading = page.locator('#results-heading');
 await expect(heading).toBeVisible({ timeout: 120_000 });
 const record = (await heading.getAttribute('aria-label'))!.match(/(\d+) wins and (\d+) losses/)!;
 await page.getByRole('link', { name: 'Head-to-head', exact: true }).click();
 await expect(page.getByRole('heading', { name: 'Head-to-head', level: 2 })).toBeVisible();
 await expect(page.getByRole('heading', { level: 2, name: `${record[1]}–${record[2]} team` })).toBeVisible({ timeout: 60_000 });
 await expect(page.getByRole('region', { name: `${record[1]}–${record[2]} team roster` }).getByRole('button', { name: /Inspect/ })).toHaveCount(16);
 await expect(page.getByLabel('Team A replay link')).toHaveCount(0);
 await expect(page.getByLabel('Team B replay link')).toHaveValue('');
 // The opponent can be one of the player's saved teams; nothing needs copying.
 await page.getByRole('region', { name: 'Or pick one of your saved teams' }).getByRole('button', { name: /Home club/ }).click();
 await expect(page.getByRole('heading', { level: 2, name: 'Home club' })).toBeVisible({ timeout: 60_000 });
 await expect(page.getByRole('button', { name: 'Play best-of-five' })).toBeEnabled();
 await page.reload();
 await expect(page.getByRole('heading', { level: 2, name: `${record[1]}–${record[2]} team` })).toBeVisible({ timeout: 60_000 });
});
