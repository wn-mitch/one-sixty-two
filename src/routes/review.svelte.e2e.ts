import { expect, test } from '@playwright/test';
import { finishRoster, runDeviceSql } from './draft-test-fixtures.ts';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
test.setTimeout(180_000);

test('the iOS app asks for a rating after the third season until the player says they reviewed it', async ({ page, request }) => {
	// The iOS web view marks the document before any page script runs.
	await page.addInitScript(() => {
		const mark = () => { if (document.documentElement) { document.documentElement.dataset.host = 'ios-app'; observer.disconnect(); } };
		const observer = new MutationObserver(mark);
		observer.observe(document, { childList: true });
		mark();
	});
	await finishRoster(page, request);
	// Two earlier seasons, so this one is the third.
	await runDeviceSql(page, ['one', 'two'].map(key => ({ sql: 'INSERT INTO shop_completions (key, completed_at, credit) VALUES (?, ?, 1)', bind: [`classic:${key}`, '2026-12-01T12:00:00Z'] })));
	await page.getByRole('button', { name: 'Simulate 162 games', exact: true }).click();
	const prompt = page.getByRole('dialog', { name: 'Enjoying 162-0?' });
	await expect(prompt).toBeVisible({ timeout: 120_000 });
	await expect(prompt.getByRole('link', { name: 'Rate 162-0' })).toHaveAttribute('href', /apps\.apple\.com\/app\/id6823739596\?action=write-review/);
	await prompt.getByRole('button', { name: 'I already reviewed it' }).click();
	await expect(prompt).toHaveCount(0);
	const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('162-zero:review:v2')!) as Record<string, string>);
	expect(Object.keys(saved).sort()).toEqual(['reviewed', 'seasons']);
});
