import { expect, openStory, test } from './workshop-test';

test('a phone preview spends only the story wallet and Reset restores the finish', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await openStory(page, 'modes-shop--finishes');
	const main = page.getByRole('main');
	const choose = async () => {
		await main.getByRole('button', { name: 'Holo patterns' }).click();
		await main.getByRole('button', { name: 'Refractor, 1 token', exact: true }).click();
	};
	await choose();
	const sheet = page.getByRole('dialog', { name: 'Refractor' });
	const unlock = sheet.getByRole('button', { name: 'Unlock Refractor, 1 token' });
	await unlock.click();
	await expect(sheet.getByRole('link', { name: 'Card factory' })).toHaveAttribute('target', '_blank');
	await sheet.getByRole('button', { name: 'Close finish' }).click();
	await page.getByRole('button', { name: 'Reset story' }).click();
	await choose();
	await expect(unlock).toBeEnabled();
});

test('empty and unavailable wallets offer different actions and recovery enables previews for purchase', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await openStory(page, 'modes-shop--no-tokens');
	const earn = page.getByRole('link', { name: 'Play to earn' });
	await expect(earn).toBeInViewport();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	await page.setViewportSize({ width: 1440, height: 900 });
	await openStory(page, 'modes-shop--wallet-unavailable');
	await expect(earn).toHaveCount(0);
	const unlock = page.getByRole('button', { name: /^Unlock / });
	await expect(unlock).toBeDisabled();
	await page.getByRole('button', { name: 'Retry storage' }).click();
	await expect(unlock).toBeEnabled();
	await page.getByRole('button', { name: 'Share images' }).click();
	await page.getByRole('button', { name: /^Chrome/ }).click();
	await page.getByRole('button', { name: /^Unlock and apply/ }).click();
	await expect(page.getByRole('button', { name: 'Applied' })).toBeDisabled();
	await page.getByRole('button', { name: 'Reset story' }).click();
	await expect(page.getByRole('button', { name: 'Retry storage' })).toBeVisible();
});

test('the factory changes the whole rack by tier and withholds it without a wallet', async ({ page }) => {
	await openStory(page, 'modes-card-factory--rack');
	const rack = page.getByRole('list', { name: /cards by era$/ });
	await expect(rack.getByRole('link')).toHaveCount(8);
	await page.getByRole('button', { name: 'Silver foil' }).click();
	await expect(rack.locator('.card[data-finish="foil"]')).toHaveCount(8);
	await expect(rack.getByRole('link', { name: /^1980s,/ })).toHaveAttribute('href', /\/factory\?era=1980s$/);
	await openStory(page, 'modes-card-factory--wallet-unavailable');
	await expect(page.getByRole('main').getByRole('status')).toContainText('could not be loaded');
	await expect(rack).toHaveCount(0);
});
