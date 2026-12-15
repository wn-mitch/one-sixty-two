import { expect, test, type Locator, type Page } from '@playwright/test';
import { dailyDate, dailyLabel, dailyStadium } from '../lib/game/daily.ts';
import { availableCandidates, commitPick, createDailyDraft, legalSlots, rollDraft } from '../lib/game/draft.ts';
import { encodeReplay, storeReplay } from '../lib/game/share.ts';
import { SLOTS, type Draft, type Manifest } from '../lib/game/types.ts';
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

test('a first visit leads with drafting a team; the daily skips the stadium choice, keeps its own slot and resumes at /daily', async ({ page, request }) => {
 const manifest = await currentManifest(request);
 const date = dailyDate();
 await page.goto('/');
 const panel = page.getByRole('region', { name: `Daily ${dailyLabel(date)}` });
 await expect(panel).toContainText(dailyStadium(date, manifest).name);
 const playNow = page.getByRole('button', { name: 'Play now: draft your team', exact: true });
 await expect(playNow).toHaveClass(/primary/);
 await expect(panel.getByRole('button', { name: 'Play today’s daily', exact: true })).toHaveClass(/secondary/);
 // The newcomer's call to action sits above the daily panel.
 const [playTop, panelTop] = await Promise.all([playNow.boundingBox(), panel.boundingBox()]);
 expect(playTop!.y).toBeLessThan(panelTop!.y);
 await expectAboveFold(page, [panel.getByRole('button', { name: 'Play today’s daily', exact: true }), playNow]);
 await panel.getByRole('button', { name: 'Play today’s daily', exact: true }).click();
 // First daily on a device with no saved nickname asks for a leaderboard nickname before starting.
 const nicknamePrompt = page.getByRole('dialog', { name: 'Pick a leaderboard nickname' });
 await expect(nicknamePrompt).toBeVisible();
 await nicknamePrompt.getByLabel('Leaderboard nickname').fill('Ab');
 await nicknamePrompt.getByRole('button', { name: 'Save & play daily', exact: true }).click();
 await expect(nicknamePrompt.getByRole('alert')).toContainText('3 to 20 characters');
 await nicknamePrompt.getByLabel('Leaderboard nickname').fill('Leadoff Kid');
 await nicknamePrompt.getByRole('button', { name: 'Save & play daily', exact: true }).click();
 await expect(nicknamePrompt).toBeHidden();
 await expect(page).toHaveURL(/\/daily$/);
 await expect(page.getByRole('button', { name: 'Roll next franchise', exact: true })).toBeFocused();
 expect(await deviceRows(page, 'SELECT board_name FROM device_profile')).toEqual([{ board_name: 'Leadoff Kid' }]);
 await openPack(page);

 const [run] = await deviceRows(page, 'SELECT json, season_key FROM daily_runs WHERE date = ?', [date]);
 expect(JSON.parse(run.json as string)).toMatchObject({ daily: date, homeStadium: dailyStadium(date, manifest).ref });
 expect(await deviceRows(page, 'SELECT json FROM draft')).toEqual([]);

 await page.goBack();
 await expect(page).toHaveURL(/\/$/);
 await expect(panel.getByRole('button', { name: 'Resume today’s daily', exact: true })).toBeVisible();
 await page.reload();
 await expect(panel.getByRole('button', { name: 'Resume today’s daily', exact: true })).toBeVisible();
 // A Classic team started beside the daily does not ask to replace it.
 await page.getByRole('button', { name: 'Play now: draft your team', exact: true }).click();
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
 const entry = page.getByRole('region', { name: 'Today’s daily board' });
 await expect(entry.locator('.stub-top .rank-line')).toContainText(/^(~?#\d+|Top \d+%)/, { timeout: 15_000 });
 expect(await deviceRows(page, 'SELECT submission FROM daily_runs WHERE date = ?', [date])).toEqual([{ submission: 'accepted' }]);
 expect(await deviceRows(page, 'SELECT length(token) AS length FROM device_identity')).toEqual([{ length: 22 }]);

 // A refused name leaves the run Anonymous and lets the player try another.
 await entry.getByLabel(/Board name/).fill('Official Staff');
 await entry.getByRole('button', { name: 'Add name', exact: true }).click();
 await expect(entry.getByRole('alert')).toContainText('That name was not accepted: It matches a filtered word or the game’s or studio’s name.');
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
 await expect(page.getByRole('button', { name: 'Play now: draft your team', exact: true })).toHaveClass(/primary/);
 await expectAboveFold(page, [page.getByRole('button', { name: 'Play now: draft your team', exact: true }), panel.getByRole('button', { name: 'See results', exact: true })]);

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
  await page.waitForLoadState('networkidle');
  expect(await owned()).toEqual(nothing);
 }

 await page.goto('/');
 await expect(page.getByRole('region', { name: `Daily ${dailyLabel(date)}` }).getByRole('button', { name: 'Play today’s daily', exact: true })).toBeVisible();
 await page.goto('/seasons');
 await expect(page.getByRole('region', { name: /^Daily runs/ })).toHaveCount(0);
 expect(await owned()).toEqual(nothing);
});

test('the event daily surfaces its theme, joins the event board, and links back to /daily?kind=event', async ({ page, request }) => {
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
 await page.goto(`/daily/${date}?kind=event`);
 await expect(page.getByRole('heading', { name: 'Event leaderboard' })).toBeVisible();
 await page.locator('.mobile-dock').getByRole('link', { name: 'Back to results' }).click();
 await expect(page).toHaveURL(/\/daily\?kind=event$/);
 await expect(page.locator('#results-heading')).toBeVisible({ timeout: 60_000 });
});
