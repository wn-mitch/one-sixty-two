import { expect, test, type Locator, type Page } from '@playwright/test';
import { dailyDate, dailyLabel, dailyStadium, eventTheme } from '../lib/game/daily.ts';
import { availableCandidates, commitPick, createDailyDraft, legalSlots, rollDraft } from '../lib/game/draft.ts';
import { encodeReplay, storeReplay } from '../lib/game/share.ts';
import { MONTHLY_BOARD_SIZE, monthOf } from '../lib/game/monthly.ts';
import { SLOTS, type Draft, type Manifest } from '../lib/game/types.ts';
import { theme } from '../lib/game/themes.ts';
import { currentManifest, deviceRows, openPack, runDeviceSql } from './draft-test-fixtures.ts';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
test.setTimeout(180_000);

/**
 * Expects each control wholly on the first screen of an iPhone 14 in Safari, whose toolbars leave 390×664 of
 * the 390×844 display, then restores the test viewport.
 */
async function expectAboveFold(page: Page, controls: Locator[]): Promise<void> {
 const size = page.viewportSize()!;
 await page.setViewportSize({ width: 390, height: 664 });
 await page.evaluate(() => scrollTo(0, 0));
 for (const control of controls) expect(await control.evaluate(node => innerHeight - node.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
 await page.setViewportSize(size);
}

/** Today's daily drafted to a full roster, taking the n-th legal card each pick until a strategy finishes. */
function completeDaily(manifest: Manifest, date: string, kind: 'classic' | 'event' = 'classic'): Draft {
 for (let strategy = 0; strategy < 40; strategy++) {
  try {
   let draft = createDailyDraft(manifest, date, kind);
   while (draft.picks.length < SLOTS.length) {
    draft = rollDraft(draft, manifest);
    const legal = availableCandidates(draft, manifest).filter(item => legalSlots(draft, item, manifest).length);
    if (!legal.length) throw new Error('No legal candidate');
    const candidate = legal[(strategy * 7 + draft.picks.length) % legal.length];
    draft = commitPick(draft, manifest, candidate.seasonId, legalSlots(draft, candidate, manifest)[0]);
   }
   return draft;
  } catch { /* Try the next deterministic strategy. */ }
 }
 throw new Error(`No strategy completed today’s ${kind} daily`);
}

for (const width of [360, 1280]) {
 test(`the ${width}px board distinguishes empty, pending and qualified runs and keeps the current row reachable`, async ({ page }) => {
  await page.setViewportSize({ width, height: 700 });
  const date = dailyDate();
  const month = monthOf(date);
  const board = page.getByRole('navigation', { name: 'Board', exact: true });
  const main = page.getByRole('main');
  await page.route(`**/api/daily/${date}*`, route => {
   const event = new URL(route.request().url()).searchParams.get('kind') === 'event';
   return route.fulfill({ json: { date, total: event ? 1 : 0, distribution: event ? [[95, 1]] : [], final: false, board: [], checkedAt: null } });
  });
  const rows = Array.from({ length: MONTHLY_BOARD_SIZE + 1 }, (_, i) => ({
   entry: `entry-${i}`, place: i + 1, days: 10, name: null, wins: 1100 - i, runsFor: 8000, runsAgainst: 6800
  }));
  const me = rows.at(-1)!;
  const runs = Array.from({ length: 10 }, (_, i) => ({
   date: `${month}-${String(i + 1).padStart(2, '0')}`, wins: 108 - Number(i >= 5), losses: 54 + Number(i >= 5), runDiff: 120, state: 'counted', best: true
  }));
  let monthRequests = 0;
  await page.route(`**/api/monthly/${month}`, route => {
   monthRequests++;
   return route.fulfill({ json: {
    month, final: false, preliminary: false, total: rows.length, board: rows,
    me: { ...me, ranked: true, preliminary: false, runs, ahead: rows.at(-2) }
   } });
  });
  await page.goto(`/daily/${date}`);
  await expect(main.getByRole('status')).toHaveText('No Daily runs yet.');
  await expect(main.getByText(/no .*runs|nobody has/i)).toHaveCount(1);
  await board.getByRole('link', { name: 'Event' }).click();
  await expect(main.getByRole('status')).toContainText('Checking the first run');
  await expect(main.getByRole('link', { name: 'Today’s Event' })).toHaveAttribute('href', '/daily?kind=event&play=1');
  await board.getByRole('link', { name: 'Ball Knower' }).click();
  await expect(main.getByText(`Ranked #${me.place}`)).toBeVisible();
  const cutoff = main.getByRole('separator', { name: /share image cutoff/ });
  await expect(cutoff).toHaveAccessibleName(`Top ${MONTHLY_BOARD_SIZE} share image cutoff`);
  const mine = main.getByRole('listitem').filter({ hasText: 'You' });
  await expect(mine).toContainText('Anonymous');
  await main.getByRole('button', { name: /Jump to me/ }).press('Enter');
  await expect(mine).toBeFocused();
  await expect(mine).toBeInViewport({ ratio: 1 });
  expect(await mine.evaluate(row => {
   const rect = row.getBoundingClientRect();
   return row.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 3));
  })).toBe(true);
  expect(await main.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  expect(monthRequests).toBe(1);
 });
}

test('the Event board shows older scores without linking incompatible replays', async ({ page }, testInfo) => {
 const date = dailyDate();
 const replayId = 'a'.repeat(22);
 await page.route(`**/api/daily/${date}?kind=event`, route => route.fulfill({ json: {
  date, total: 2, distribution: [[130, 1], [120, 1]], final: false, checkedAt: null,
  board: [
   { entry: 'old', name: 'Before Update', team: 'LAD', wins: 130, losses: 32, runsFor: 900, runsAgainst: 600, runDiff: 300, replayId: null, copies: 1 },
   { entry: 'new', name: 'After Update', wins: 120, losses: 42, runDiff: 245, replayId, copies: 1 }
  ]
 } }));
 await page.goto(`/daily/${date}?kind=event`);
 const board = page.getByRole('list', { name: /^Event .* board$/ });
 const older = board.getByRole('listitem').filter({ hasText: 'Before Update' });
 const current = board.getByRole('listitem').filter({ hasText: 'After Update' });
 await older.getByText('Before Update').click();
 await expect(older.getByText('Runs scored')).toBeVisible();
 await expect(older.getByText('900', { exact: true })).toBeVisible();
 await expect(older.getByTitle('Dodgers').locator('img')).toBeVisible();
 await expect(older.getByText('Replay unavailable for this version.')).toBeVisible();
 await expect(older.getByRole('link')).toHaveCount(0);
 await current.getByText('After Update').click();
 await expect(current.getByRole('link', { name: /Replay .* season/ })).toHaveAttribute('href', `/r/${replayId}`);
 await board.screenshot({ path: testInfo.outputPath('event-replay-availability.png') });
});

test('the home gallery shows ready photos without waiting for a stalled portrait', async ({ page }, testInfo) => {
 await page.goto('/');
 const gallery = page.getByRole('region', { name: 'Card designs from different eras' });
 const photo = gallery.locator('[data-layer="photo.image"]').first();
 const url = await photo.getAttribute('src');
 expect(url).toBeTruthy();
 const release = Promise.withResolvers<void>();
 const stalled = Promise.withResolvers<void>();
 await page.route(new URL(url!, page.url()).href, async route => {
  stalled.resolve();
  await release.promise;
  await route.abort();
 });
 try {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await stalled.promise;
  await expect(photo).toBeVisible();
  await expect(page.locator('.wall-grid [data-layer="photo.image"]').first()).toBeAttached();
  await expect(page.locator('.era-strip [data-layer="photo.empty"], .wall-grid [data-layer="photo.empty"]')).toHaveCount(0);
  const photos = await page.locator('.era-strip [data-layer="photo.image"], .wall-grid [data-layer="photo.image"]').evaluateAll(images => images.map(image => image.getAttribute('src')));
  expect(photos).not.toContain(url);
 } finally { release.resolve(); }
 await gallery.screenshot({ path: testInfo.outputPath('home-gallery-photos.png') });
});

test('a first visit leads with drafting a team; the daily skips the stadium choice, keeps its own slot and resumes at /daily', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const date = dailyDate();
 await page.goto('/');
 const panel = page.getByRole('region', { name: `Daily ${dailyLabel(date)}` });
 await expect(panel).toContainText(dailyStadium(date, manifest).name);
 const playNow = page.getByRole('button', { name: 'Start draft', exact: true });
 await expect(playNow).toHaveClass(/primary/);
 await expect(panel.getByRole('button', { name: 'Play daily', exact: true })).toHaveClass(/secondary/);
 // The newcomer's call to action sits above the daily panel.
 const [playTop, panelTop] = await Promise.all([playNow.boundingBox(), panel.boundingBox()]);
 expect(playTop!.y).toBeLessThan(panelTop!.y);
 await expectAboveFold(page, [panel.getByRole('button', { name: 'Play daily', exact: true }), playNow]);
 await panel.getByRole('button', { name: 'Play daily', exact: true }).click();
 // First daily on a device with no saved nickname asks for a leaderboard nickname before starting.
 const nicknamePrompt = page.getByRole('dialog', { name: 'Pick a leaderboard nickname' });
 await expect(nicknamePrompt).toBeVisible();
 await nicknamePrompt.getByLabel('Leaderboard nickname').fill('Ab');
 await nicknamePrompt.getByRole('button', { name: 'Save & play', exact: true }).click();
 await expect(nicknamePrompt.getByRole('alert')).toContainText('3 to 20 characters');
 await nicknamePrompt.getByLabel('Leaderboard nickname').fill('Leadoff Kid');
 await nicknamePrompt.getByRole('button', { name: 'Save & play', exact: true }).click();
 await expect(nicknamePrompt).toBeHidden();
 await expect(page).toHaveURL(/\/daily$/);
 await expect(page.getByRole('button', { name: 'Open next pack', exact: true })).toBeFocused();
 expect(await deviceRows(page, 'SELECT board_name FROM device_profile')).toEqual([{ board_name: 'Leadoff Kid' }]);
 await openPack(page);

 const [run] = await deviceRows(page, 'SELECT json, season_key FROM daily_runs WHERE date = ?', [date]);
 expect(JSON.parse(run.json as string)).toMatchObject({ daily: date, homeStadium: dailyStadium(date, manifest).ref });
 expect(await deviceRows(page, 'SELECT json FROM draft')).toEqual([]);

 await page.goBack();
 await expect(page).toHaveURL(/\/$/);
 await expect(panel.getByRole('button', { name: 'Resume daily', exact: true })).toBeVisible();
 await page.reload();
 await expect(panel.getByRole('button', { name: 'Resume daily', exact: true })).toBeVisible();
 // A Classic team started beside the daily does not ask to replace it.
 await page.getByRole('button', { name: 'Start draft', exact: true }).click();
 await expect(page).toHaveURL(/\/classic$/);
 await expect(page.getByRole('region', { name: 'Choose your home stadium' })).toBeVisible();
 await page.goto('/daily');
 await expect(page.getByRole('button', { name: /^Take / }).or(page.locator('.candidates')).first()).toBeVisible();
 expect(await deviceRows(page, 'SELECT date FROM daily_runs')).toEqual([{ date }]);
});

test('a finished daily pays two tokens, carries its stamp, joins the standings, and leaves the home screen to Classic play', async ({ page, request, baseURL }) => {
 const manifest = await currentManifest(request);
 const date = dailyDate();
 const draft = completeDaily(manifest, date);
 await page.goto('/');
 const now = new Date().toISOString();
 await runDeviceSql(page, [
  // An earlier receipt rules out the first-season bonus.
  { sql: "INSERT INTO shop_completions (key, completed_at, credit) VALUES ('classic:earlier', 'earlier', 0)" },
  { sql: "INSERT INTO daily_runs (date, kind, started_at, updated_at, json) VALUES (?, 'classic', ?, ?, ?)", bind: [date, now, now, JSON.stringify({ ...draft, phase: 'lineup' })] }
 ]);
 await page.goto('/daily');
 await page.getByRole('button', { name: 'Simulate 162 games', exact: true }).click();
 await expect(page.locator('#results-heading')).toBeVisible({ timeout: 60_000 });
 await expect(page.locator('.daily-stamp')).toHaveText(`Daily ${dailyLabel(date)}`);
 await expect(page.locator('.earned-receipt .reward-chip')).toHaveAccessibleName(/2 tokens earned: 1 season token \+ 1 daily bonus\./);
 const record = (await page.locator('#results-heading').getAttribute('aria-label'))!.match(/(\d+) wins and (\d+) losses/)!.slice(1);
 // The season joins the day's standings; other tests' dailies may share the board, so only the shape is fixed.
 const standing = /^((Top \d+%|#[\d,]+) of [\d,]+ daily runs so far|First daily run of the day so far)$/;
 const entry = page.getByRole('region', { name: 'Daily standings' });
 await expect(entry.locator('.stub-top .rank-line')).toContainText(/^(~?#\d+|Top \d+%)/, { timeout: 15_000 });
 expect(await deviceRows(page, 'SELECT submission FROM daily_runs WHERE date = ?', [date])).toEqual([{ submission: 'accepted' }]);
 expect(await deviceRows(page, 'SELECT length(token) AS length FROM device_identity')).toEqual([{ length: 22 }]);

 // A refused name leaves the run Anonymous and lets the player try another.
 await entry.getByLabel(/Board name/).fill('Official Staff');
 await entry.getByRole('button', { name: 'Add name', exact: true }).click();
 await expect(entry.getByRole('alert')).toContainText('You’re still listed as Anonymous.');
 await expect(entry.getByLabel(/Board name/)).toHaveAccessibleDescription(/reserved or filtered/);
 await entry.getByLabel(/Board name/).fill('Glass Arm');
 await entry.getByRole('button', { name: 'Add name', exact: true }).click();
 await expect(entry.getByLabel(/Board name/)).toHaveCount(0);
 await expect(entry.locator('.stub-top .meta')).toContainText('Glass Arm');
 expect(await deviceRows(page, 'SELECT board_name FROM daily_runs WHERE date = ?', [date])).toEqual([{ board_name: 'Glass Arm' }]);
 // The accepted name becomes the device's saved name for its next daily; the refused one never was.
 expect(await deviceRows(page, 'SELECT board_name FROM device_profile')).toEqual([{ board_name: 'Glass Arm' }]);

 // A forged perfect season on the same replay ranks first by its claim, so it is checked first, and never shows.
 const origin = baseURL!;
 const { id } = await storeReplay(draft, origin, (input, init) => fetch(input, { ...init, headers: { ...init?.headers, origin } }));
 const forged = await request.post(`/api/daily/${date}`, {
  headers: { origin, 'cf-connecting-ip': '203.0.113.9' },
  data: { replayId: id, token: 'forger0000000000000000', record: { wins: 162, losses: 0, runsFor: 1200, runsAgainst: 100 }, name: 'Perfect' }
 });
 expect(forged.ok()).toBe(true);
 const forgedEntry = (await forged.json() as { entry: string }).entry;
 // Viewing the standings drives verification: each view recomputes a few runs in the Worker with the wasm engine.
 const board = async () => (await (await request.get(`/api/daily/${date}`)).json() as { board: { entry: string; name: string | null; wins: number }[] }).board;
 await expect.poll(async () => (await board()).map(row => row.name), { timeout: 90_000, intervals: [1_000] }).toContain('Glass Arm');
 expect((await board()).map(row => row.entry)).not.toContain(forgedEntry);
 expect((await board()).find(row => row.name === 'Glass Arm')?.wins).toBe(Number(record[0]));

 await page.goto(`/daily/${date}`);
 const list = page.getByRole('list', { name: `Daily ${dailyLabel(date)} board` });
 const own = list.getByRole('listitem').filter({ hasText: 'Glass Arm' });
 await expect(own).toContainText('You');
 await expect(own).toContainText(`${record[0]}–${record[1]}`);
 await expect(own.getByRole('button', { name: /^Report/ })).toHaveCount(0);
 await expect(list).not.toContainText('Perfect');
 // Today's board leads back to this device's own Results.
 await page.getByRole('link', { name: 'Back to results' }).click();
 await expect(page).toHaveURL(/\/daily$/);
 await expect(page.locator('#results-heading')).toHaveAttribute('aria-label', `Final record: ${record[0]} wins and ${record[1]} losses`, { timeout: 60_000 });

 await page.goto('/');
 const panel = page.getByRole('region', { name: `Daily ${dailyLabel(date)}` });
 await expect(panel).toContainText(`${record[0]}–${record[1]}`);
 // The home screen asks the standings again after its own data loads.
 await expect(panel.getByRole('region', { name: 'Today’s daily standings' }).locator('.summary')).toHaveText(standing, { timeout: 15_000 });
 await expect(panel.getByRole('timer')).toHaveAccessibleName(/^Next daily in /);
 await expect(panel.getByRole('button')).toHaveText(['See results']);
 await expect(page.getByRole('button', { name: 'Start draft', exact: true })).toHaveClass(/primary/);
 await expectAboveFold(page, [page.getByRole('button', { name: 'Start draft', exact: true }), panel.getByRole('button', { name: 'See results', exact: true })]);

 // See results reopens the day's own Results without playing the season back, earning nothing new; Back returns home.
 await panel.getByRole('button', { name: 'See results', exact: true }).click();
 await expect(page).toHaveURL(/\/daily$/);
 await expect(page.locator('#results-heading')).toBeVisible({ timeout: 60_000 });
 await expect(page.locator('#results-heading')).toHaveAttribute('aria-label', `Final record: ${record[0]} wins and ${record[1]} losses`);
 await expect(page.locator('.daily-stamp')).toHaveText(`Daily ${dailyLabel(date)}`);
 await expect(page.locator('.reward-chip, [data-reward-flight], .reward-splash')).toHaveCount(0);
 expect(await deviceRows(page, 'SELECT COUNT(*) AS n FROM seasons')).toEqual([{ n: 1 }]);
 await page.goBack();
 await expect(panel.getByRole('button', { name: 'See results', exact: true })).toBeVisible();
 // Forward lands on the same Results.
 await page.goForward();
 await expect(page.locator('#results-heading')).toBeVisible({ timeout: 60_000 });
 // With the daily done, Results offers the day's event in place of New draft, and starts it.
 const actions = page.locator('.scoreboard');
 await expect(actions.getByRole('button', { name: 'New draft', exact: true })).toHaveCount(0);
 await expect(actions.getByRole('button', { name: 'Play today’s daily', exact: true })).toHaveCount(0);
 const event = theme(eventTheme(date));
 const playEvent = actions.getByRole('button', { name: `Play ${event.name}`, exact: true });
 await expect(playEvent).toHaveAccessibleDescription(event.summary);
 await playEvent.click();
 await expect(page.locator('#results-heading')).toHaveCount(0);
 await expect.poll(() => deviceRows(page, 'SELECT kind FROM daily_runs WHERE date = ? ORDER BY kind', [date])).toEqual([{ kind: 'classic' }, { kind: 'event' }]);

 // A release can make the saved replay incompatible without removing the accepted standing.
 const [{ token: saved }] = await deviceRows(page, 'SELECT token FROM seasons');
 const oldReplay = { ...JSON.parse(Buffer.from(String(saved), 'base64url').toString('utf8')), dataVersion: 'f'.repeat(64) };
 await runDeviceSql(page, [{ sql: 'UPDATE seasons SET token = ?', bind: [Buffer.from(JSON.stringify(oldReplay)).toString('base64url')] }]);
 await page.goto('/');
 await expect(panel.getByRole('region', { name: 'Today’s daily standings' }).locator('.summary')).toHaveText(standing);
});

test('opening someone else’s daily replay leaves this device’s teams, rewards and daily untouched', async ({ page, request, baseURL }) => {
 const origin = baseURL!;
 const manifest = await currentManifest(request);
 const date = dailyDate();
 const theirs = completeDaily(manifest, date);
 // Browsers send Origin on this POST; Node's fetch does not, and the site rejects cross-site posts.
 const { id } = await storeReplay(theirs, origin, (input, init) => fetch(input, { ...init, headers: { ...init?.headers, origin } }));
 const owned = async () => Object.fromEntries(await Promise.all(['seasons', 'season_cards', 'rostered', 'stickers', 'shop_completions', 'daily_runs', 'draft']
  .map(async table => [table, (await deviceRows(page, `SELECT COUNT(*) AS n FROM ${table}`))[0].n])));
 const nothing = { seasons: 0, season_cards: 0, rostered: 0, stickers: 0, shop_completions: 0, daily_runs: 0, draft: 0 };

 for (const link of [`/r/${id}`, `/#replay=${encodeReplay(theirs)}`]) {
  await page.goto(link);
  await expect(page.locator('#results-heading')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.daily-stamp')).toHaveText(`Daily ${dailyLabel(date)}`);
  await expect(page.locator('.reward-chip, [data-reward-flight], .reward-splash')).toHaveCount(0);
  // A daily replay offers today's daily, the kind of run it is, in place of New draft.
  await expect(page.locator('.scoreboard').getByRole('button', { name: 'Play today’s daily', exact: true })).toBeVisible();
  await expect(page.locator('.scoreboard').getByRole('button', { name: 'New draft', exact: true })).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(await owned()).toEqual(nothing);
 }

 await page.goto('/');
 await expect(page.getByRole('region', { name: `Daily ${dailyLabel(date)}` }).getByRole('button', { name: 'Play daily', exact: true })).toBeVisible();
 await page.goto('/seasons');
 await expect(page.getByRole('region', { name: /^Daily runs/ })).toHaveCount(0);
 expect(await owned()).toEqual(nothing);

 // From either link the offer leaves the replay for this device's own daily: the board-name prompt on a first daily, then the opening pack.
 for (const link of [`/r/${id}`, `/#replay=${encodeReplay(theirs)}`]) {
  await page.goto(link);
  await page.locator('.scoreboard').getByRole('button', { name: 'Play today’s daily', exact: true }).click();
  await expect(page.locator('#results-heading')).toHaveCount(0);
  await expect(page.getByRole('dialog').or(page.locator('.foil-pack')).first()).toBeVisible({ timeout: 30_000 });
 }
});

test('an older event replay explains its rules and offers today’s event', async ({ page, request, baseURL }, testInfo) => {
 const manifest = await currentManifest(request);
 const theirs = completeDaily(manifest, '2026-12-22', 'event');
 const origin = baseURL!;
 const { id } = await storeReplay(theirs, origin, (input, init) => fetch(input, { ...init, headers: { ...init?.headers, origin } }));
 await page.clock.setFixedTime(new Date('2026-12-23T16:00:00Z'));
 await page.goto(`/r/${id}`);
 const scoreboard = page.locator('.scoreboard');
 await expect(scoreboard.getByText('Only teams whose city or name starts with A, B, C, D or F.')).toBeVisible({ timeout: 60_000 });
 const play = scoreboard.getByRole('button', { name: 'Play Champagne Showers', exact: true });
 const rules = 'Only seasons from World Series winners.';
 await expect(play).toHaveAccessibleDescription(rules);
 await page.screenshot({ path: testInfo.outputPath('event-results-phone.png') });
 await page.setViewportSize({ width: 1280, height: 800 });
 await expect(play).toBeVisible();
 await page.screenshot({ path: testInfo.outputPath('event-results-desktop.png') });
 await page.setViewportSize({ width: 390, height: 844 });
 await play.click();
 const namePrompt = page.getByRole('dialog');
 await namePrompt.getByRole('button', { name: /anonymous/i }).click();
 const draft = page.getByRole('region', { name: 'Make your next pick' });
 await expect(draft.getByText(rules)).toBeVisible();
 await expect(draft.getByRole('button', { name: 'Open next pack' })).toBeInViewport();
 await page.screenshot({ path: testInfo.outputPath('event-draft-phone.png') });
 await openPack(page);
 const disclosure = page.getByText('Champagne Showers Rules', { exact: true });
 await expect(draft.getByText(rules)).toHaveCount(0);
 await disclosure.click();
 await expect(disclosure.locator('..').getByText(rules)).toBeVisible();
 await page.screenshot({ path: testInfo.outputPath('event-draft-rules-phone.png') });
 await page.setViewportSize({ width: 1280, height: 800 });
 await disclosure.click();
 await expect(disclosure.locator('..').getByText(rules)).toBeVisible();
 await page.screenshot({ path: testInfo.outputPath('event-draft-desktop.png') });
});

test('the event daily shows the verified season’s four WAR leaders and links back to results', async ({ page, request }, testInfo) => {
 const manifest = await currentManifest(request);
 const date = dailyDate();
 const draft = completeDaily(manifest, date, 'event');
 await page.goto('/');
 const now = new Date().toISOString();
 await runDeviceSql(page, [
  { sql: "INSERT INTO daily_runs (date, kind, started_at, updated_at, json) VALUES (?, 'event', ?, ?, ?)", bind: [date, now, now, JSON.stringify({ ...draft, phase: 'lineup' })] }
 ]);
 await page.goto('/daily?kind=event');
 await page.getByRole('button', { name: 'Simulate 162 games', exact: true }).click();
 await expect(page.locator('#results-heading')).toBeVisible({ timeout: 60_000 });
 await expect.poll(async () => deviceRows(page, "SELECT submission FROM daily_runs WHERE date = ? AND kind = 'event'", [date]), { timeout: 15_000 }).toEqual([{ submission: 'accepted' }]);
 const ticket = page.getByRole('region', { name: 'Event standings' });
 await expect(ticket).not.toContainText('Ball Knower');
 const [{ board_entry: entry }] = await deviceRows(page, 'SELECT board_entry FROM daily_runs WHERE kind = ?', ['event']);
 await expect.poll(async () => {
  const response = await request.get(`/api/daily/${date}?kind=event`);
  return (await response.json()).board?.some((row: { entry: string }) => row.entry === entry);
 }).toBe(true);
 await ticket.getByRole('link', { name: /Event leaderboard/ }).click();
 await expect(page).toHaveURL(`/daily/${date}?kind=event`);
 await expect(page.getByRole('heading', { name: 'Event leaderboard' })).toBeVisible();
 const own = page.locator('.row-disclosure').filter({ hasText: 'You' });
 await own.locator('summary').click();
 const leaders = own.getByRole('list', { name: 'Top cards by estimated season WAR' });
 await expect(leaders.getByRole('listitem')).toHaveCount(4);
 const wars = (await leaders.locator('b').allTextContents()).map(Number);
 expect(wars).toEqual([...wars].sort((a, b) => b - a));
 await own.screenshot({ path: testInfo.outputPath('event-war-leaders.png') });
 await page.locator('.mobile-dock').getByRole('link', { name: 'Back to results' }).click();
 await expect(page).toHaveURL(/\/daily\?kind=event$/);
 await expect(page.locator('#results-heading')).toBeVisible({ timeout: 60_000 });
});
