import { expect, test, type Page } from '@playwright/test';
import { deviceDraft, finishRoster, openPack, pickFirstSeason, selectStadium, settlePool } from './draft-test-fixtures.ts';

// Mirrors `GUIDE_STORAGE_KEY`; the guide module needs the Svelte compiler, which Playwright does not run.
const GUIDE_STORAGE_KEY = '162-zero:guide:v2';
const callout = (page: Page) => page.getByRole('complementary', { name: 'First-season tip' });

async function gotIt(page: Page, step: string) {
	await expect(callout(page)).toHaveAttribute('data-guide-step', step);
	await callout(page).getByRole('button', { name: 'Got it', exact: true }).click();
}

test('the first tip leaves the stadium controls and first park usable on a small phone', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/classic?new=1');
	const tip = callout(page);
	await expect(tip).toHaveAttribute('data-guide-step', 'stadium');
	await expect(tip).toHaveCSS('animation-name', 'none');
	const deck = page.getByRole('region', { name: 'Choose your home stadium' });
	const search = deck.getByRole('searchbox');
	const random = deck.getByRole('button', { name: 'Pick a random park' });
	const submit = deck.getByRole('button', { name: 'Draft at this stadium' });
	for (const control of [search, random, submit, deck.locator('.choice .photo').first()]) {
		await expect(control).toBeInViewport();
		await expect.poll(() => control.evaluate(node => {
			const box = node.getBoundingClientRect();
			const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
			return top?.closest('.choice, button, input') === node.closest('.choice, button, input');
		})).toBe(true);
	}
	await search.focus();
	await page.keyboard.press('Tab');
	await expect(deck.getByRole('button', { name: 'Stadium', exact: true })).toBeFocused();
	await deck.getByRole('button', { name: 'Team', exact: true }).press('Space');
	await expect(tip).toBeVisible();
	await deck.locator('.choice .photo').first().click();
	await expect(tip).toHaveCount(0);
	await expect(submit).toBeEnabled();
	await submit.click();
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'pack');
	await page.setViewportSize({ width: 1024, height: 480 });
	const pack = page.getByRole('button', { name: 'Open next pack' });
	await expect(pack).toBeFocused();
	await expect.poll(() => pack.evaluate(node => {
		const box = node.getBoundingClientRect();
		const tip = document.querySelector('[data-guide-step="pack"]')!;
		const rect = tip.getBoundingClientRect();
		return getComputedStyle(tip).visibility === 'hidden' || rect.bottom <= box.top || rect.top >= box.bottom;
	})).toBe(true);
	await openPack(page);
	await settlePool(page);
	const saved = await deviceDraft(page);
	await page.goto('/');
	await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
	await settlePool(page);
	expect((await deviceDraft(page)).currentRoll).toEqual(saved.currentRoll);
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'card');
});

test('a first draft walks through one callout at a time and carries one bonus extra pack', async ({ page, request }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	await page.getByRole('button', { name: 'Start draft', exact: true }).click();
	await expect(callout(page)).toHaveCount(1);
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'stadium');
	await selectStadium(page);
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'pack');
	await openPack(page);
	await settlePool(page);
	expect((await deviceDraft(page)).bonusPack).toBe(true);
	await gotIt(page, 'card');
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'slots');
	// The text lets taps through to the card beneath; an open sheet hides the callout.
	await page.locator('.candidate-card').first().getByRole('button', { name: /^Select / }).first().click();
	await expect(page.locator('dialog.draft-sheet[open]')).toBeVisible();
	await expect(callout(page)).toBeHidden();
	await page.locator('dialog.draft-sheet[open]').getByRole('button', { name: 'Cancel', exact: true }).click();
	await pickFirstSeason(page, request);
	await openPack(page);
	// Tapping the thing a callout points at counts as seen.
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'field');
	await page.getByRole('button', { name: /^Open your field/ }).click();
	await page.keyboard.press('Escape');
	await expect(page.locator('dialog.draft-sheet[open]')).toHaveCount(0);
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'extra');
	await expect(callout(page)).toContainText('free bonus pack');
	await expect(page.getByRole('button', { name: /^Extra pack: 3 of 3 left/ })).toBeVisible();
	await gotIt(page, 'extra');
	await expect(callout(page)).toContainText('Extra packs can\'t be bought');
	await expect(callout(page).getByRole('link', { name: /Buy me a pack/ })).toHaveAttribute('href', /ko-fi\.com/);
	await callout(page).getByRole('button', { name: 'Skip guidance', exact: true }).click();
	await expect(callout(page)).toHaveCount(0);
	expect(JSON.parse(await page.evaluate(key => localStorage.getItem(key) ?? 'null', GUIDE_STORAGE_KEY))).toMatchObject({ skipped: true, bonusPack: true });

	// The bonus belongs to the first draft only.
	await page.goto('/classic?new=1');
	await selectStadium(page);
	await openPack(page);
	await settlePool(page);
	expect((await deviceDraft(page)).bonusPack).toBeUndefined();
	await expect(callout(page)).toHaveCount(0);
});

test('a guided draft ends with roster and first-results callouts', async ({ page, request }) => {
	test.setTimeout(240_000);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(([key]) => localStorage.setItem(key, JSON.stringify({ skipped: false, done: ['stadium', 'pack', 'card', 'slots', 'field', 'extra', 'free'], bonusPack: true })), [GUIDE_STORAGE_KEY]);
	await finishRoster(page, request);
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'roster');
	await page.locator('.lineup .simulate button.primary').click();
	await expect(page.locator('.scoreboard .record-block')).toBeVisible({ timeout: 120_000 });
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'results');
	await expect(callout(page)).toContainText('162-0 is a perfect season');
});

test('phone and wide draft menus separate the walkthrough from the in-place baseball guide', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto('/');
	await expect(page.getByRole('link', { name: /^Shop, / })).toBeVisible();
	await page.getByRole('button', { name: 'Menu', exact: true }).click();
	const more = page.getByRole('navigation', { name: 'More' });
	const help = more.getByRole('button', { name: 'Help & info' });
	await expect(more.getByRole('link', { name: 'Collection' })).toBeInViewport();
	await help.click();
	await expect(more.getByRole('button', { name: 'Back', exact: true })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(help).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(more.getByRole('button', { name: 'Baseball guide' })).toBeInViewport();
	await more.getByRole('link', { name: 'How to play' }).click();
	await expect(page).toHaveURL(/\/how-to-play$/);
	await page.getByRole('link', { name: 'Go to Play' }).click();
	await page.getByRole('button', { name: 'Start draft' }).click();
	await selectStadium(page);
	for (const [width, name] of [[320, 'Draft options'], [1280, 'Menu']] as const) {
		await page.setViewportSize({ width, height: 720 });
		const board = page.getByRole('main');
		const trigger = board.getByRole('button', { name, exact: true });
		await trigger.click();
		const menu = width === 320 ? board.locator('.draft-menu-panel') : board.getByRole('navigation', { name: 'More' });
		if (width !== 320) await menu.getByRole('button', { name: 'Help & info' }).click();
		await expect(menu.getByRole('link', { name: 'How to play' })).toHaveAttribute('href', '/how-to-play');
		await menu.getByRole('button', { name: 'Baseball guide' }).click();
		await expect(page.getByRole('dialog', { name: 'Baseball guide' })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
		await expect(page).toHaveURL(/\/classic$/);
	}
});

test('a failed source notice keeps image credits available and retry restores the archive', async ({ page }) => {
	await page.route('**/data/*/attribution.json', route => route.fulfill({ status: 503 }), { times: 1 });
	await page.goto('/credits');
	const main = page.getByRole('main');
	await expect(main.getByRole('alert')).toContainText('source notice');
	await expect(main.getByRole('link', { name: 'Download transformed data' })).toHaveCount(0);
	await expect(main.getByRole('link', { name: 'Download full image credits' })).toBeVisible();
	await main.getByRole('button', { name: 'Retry source notice' }).click();
	const archive = main.getByRole('link', { name: 'Download transformed data' });
	await expect(archive).toHaveAttribute('href', /transformed-data[.]tar[.]gz$/);
	await expect(main.getByRole('alert')).toHaveCount(0);
	await expect(main.getByRole('link', { name: 'Open source dataset' })).toHaveAttribute('href', /^https:/);
});

test('direct links to simulation and image credits land on the section after data loads', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto('/about#simulation');
	const main = page.getByRole('main');
	await expect(main.getByRole('heading', { name: 'How games are played' })).toBeInViewport();

	const notice = Promise.withResolvers<void>();
	await page.route('**/data/current.json', async route => {
		await notice.promise;
		await route.continue();
	});
	await page.goto('/credits#image-credits', { waitUntil: 'domcontentloaded' });
	const images = main.getByRole('heading', { name: 'Image credits and licences' });
	try {
		await expect(images).toBeInViewport({ ratio: 1 });
	} finally {
		notice.resolve();
	}
	await expect(main.getByRole('link', { name: 'Download transformed data' })).toHaveAttribute('download');
	await expect(main.getByRole('link', { name: 'Download full image credits' })).toHaveAttribute('download');
	await expect(images).toBeInViewport({ ratio: 1 });
	await expect(main.getByRole('heading', { level: 1 })).toHaveCount(1);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

	await main.getByRole('link', { name: 'Game data', exact: true }).click();
	await main.getByText('Read the full source notice').click();
	await expect(main.locator('pre')).toBeInViewport();
	await expect(main.locator('pre')).not.toBeEmpty();
});

test('newcomer helpers: How to play, random park, Baseball guide, and Replay tips work', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto('/');
	await expect(page.getByRole('link', { name: /^Shop, / })).toBeVisible();
	await page.getByRole('button', { name: 'Menu', exact: true }).click();
	await page.getByRole('button', { name: 'Help & info' }).click();
	await page.getByRole('button', { name: 'Baseball guide', exact: true }).click();
	await page.getByRole('dialog', { name: 'Baseball guide' }).getByRole('link', { name: 'How to play' }).first().click();
	await expect(page.getByRole('heading', { name: 'New to baseball? Quick guide' })).toBeVisible();
	await expect(page.locator('#baseball-basics').getByText('Lower is better').first()).toBeVisible();

	await page.goto('/classic?new=1');
	await expect(page.getByRole('button', { name: 'Draft at this stadium', exact: true })).toBeDisabled();
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'stadium');
	await page.getByRole('button', { name: 'Pick a random park', exact: true }).click();
	await expect(callout(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Draft at this stadium', exact: true })).toBeEnabled();
	await page.getByRole('button', { name: 'Draft at this stadium', exact: true }).click();

	await page.getByRole('button', { name: 'Baseball guide', exact: true }).click();
	const guideDialog = page.getByRole('dialog', { name: 'Baseball guide' });
	await expect(guideDialog).toBeVisible();
	await expect(callout(page)).toBeHidden();
	await expect(guideDialog.getByText('DH Designated hitter')).toBeVisible();
	await expect(guideDialog.getByRole('listitem').filter({ has: page.getByText('ERA', { exact: true }) }).getByText('Lower is better')).toBeVisible();
	await guideDialog.getByRole('button', { name: 'Back to game', exact: true }).click();
	await expect(guideDialog).toBeHidden();

	await callout(page).getByRole('button', { name: 'Skip guidance', exact: true }).click();
	await expect(callout(page)).toHaveCount(0);
	await page.getByRole('button', { name: 'Menu', exact: true }).click();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	await page.getByRole('button', { name: 'Replay tips', exact: true }).click();
	await expect(callout(page)).toHaveAttribute('data-guide-step', 'pack');
});
