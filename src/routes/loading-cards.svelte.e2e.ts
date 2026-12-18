import { expect, test, type Page } from '@playwright/test';
import type { LibraryEntry } from '../lib/game/library.ts';
import { LEGACY_KEYS } from '../lib/storage/legacy.ts';
import { currentManifest } from './draft-test-fixtures.ts';

async function holdCollectionData(page: Page) {
	let release!: () => void;
	const released = new Promise<void>(resolve => { release = resolve; });
	await page.route('**/data/current.json', async route => {
		await released;
		await route.continue();
	});
	return release;
}

async function expectLoadingCards(page: Page) {
	const loader = page.locator('[data-card-loader]');
	await expect(loader).toBeVisible();
	await expect(loader).toHaveAttribute('role', 'status');
	const images = loader.locator('img');
	await expect(images).toHaveCount(8);
	const sources = await images.evaluateAll(nodes => nodes.map(node => node.getAttribute('src')!));
	expect(sources.every(source => /^\/loading-cards\/\d{2}\.webp$/.test(source))).toBe(true);
	expect(new Set(sources).size).toBe(8);
	await expect.poll(() => images.evaluateAll(nodes => nodes.every(node => (node as HTMLImageElement).naturalWidth > 0))).toBe(true);
	await expect(loader.locator('canvas')).toHaveCount(0);
	return loader;
}

test('slow screen navigation deals eight cards, swaps them each turn, and clears when ready', async ({ page }) => {
	await page.goto('/about');
	const release = await holdCollectionData(page);
	await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Collection' }).click();
	const loader = await expectLoadingCards(page);
	const images = loader.locator('img');
	const sources = () => images.evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).src));
	for (let turn = 0; turn < 2; turn++) {
		const previous = await sources();
		await expect.poll(async () => (await sources()).filter(source => !previous.includes(source))).toHaveLength(8);
		await expectLoadingCards(page);
	}
	release();
	await expect(page.getByRole('heading', { name: 'No cards yet' })).toBeVisible();
	await expect(loader).toHaveCount(0, { timeout: 2000 });
	const header = page.getByRole('main').locator('header').first();
	await expect(header).not.toContainText(/\d+ cards?/);
	await header.getByRole('link', { name: 'Card factory' }).click();
	await expect(page).toHaveURL(/\/factory$/);
});

for (const [path, empty] of [['/collection', 'No cards yet'], ['/seasons', 'No teams yet']] as const) {
	test(`${path} keeps a failed save read distinct from first use until storage recovers`, async ({ page }) => {
		await page.route('**/sqlite3-*.wasm', route => route.abort());
		await page.goto(path);
		const main = page.getByRole('main');
		await expect(main.getByRole('alert')).toContainText('storage');
		await expect(main.getByRole('heading', { name: empty })).toHaveCount(0);
		await expect(main.getByRole('link', { name: 'Start draft' })).toHaveCount(0);
		if (path === '/seasons') {
			await main.getByRole('button', { name: 'Use two replay links' }).click();
			await expect(page.getByRole('heading', { name: 'Head-to-head', exact: true })).toBeFocused();
			await main.getByRole('button', { name: 'Back to My teams' }).click();
			await expect(main.getByRole('alert')).toBeVisible();
		}
		await page.unroute('**/sqlite3-*.wasm');
		await main.getByRole('button', { name: 'Reload page' }).click();
		await expect(main.getByRole('heading', { name: empty })).toBeVisible();
		await expect(main.getByRole('link', { name: 'Start draft' })).toHaveAttribute('href', '/?build=1');
	});
}

test('failed destination data removes the loader and exposes the error', async ({ page }) => {
	let reject!: () => void;
	const rejected = new Promise<void>(resolve => { reject = resolve; });
	await page.route('**/data/current.json', async route => { await rejected; await route.abort('failed'); });
	await page.goto('/collection', { waitUntil: 'domcontentloaded' });
	const loader = await expectLoadingCards(page);
	reject();
	await expect(page.getByRole('alert')).toBeVisible();
	await expect(page.getByRole('main').locator('header').first()).not.toContainText(/\d+ cards?/);
	await expect(loader).toHaveCount(0, { timeout: 2000 });
});

for (const preference of ['system', 'setting'] as const) {
	test(`${preference} motion preference holds all loading cards still`, async ({ page }) => {
		if (preference === 'system') await page.emulateMedia({ reducedMotion: 'reduce' });
		else await page.addInitScript(() => localStorage.setItem('162-zero:settings:v1', JSON.stringify({
			motionEnabled: false, cardAnimation: true, cardSpeed: 1, rosterFirstClick: 'move'
		})));
		const release = await holdCollectionData(page);
		await page.goto('/collection', { waitUntil: 'domcontentloaded' });
		const loader = await expectLoadingCards(page);
		const animated = await loader.evaluate(node => node.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length);
		expect(animated).toBe(0);
		release();
		await expect(loader).toHaveCount(0);
	});
}

test('leaving a pending screen removes its loading signal', async ({ page }) => {
	const release = await holdCollectionData(page);
	await page.goto('/collection', { waitUntil: 'domcontentloaded' });
	const loader = await expectLoadingCards(page);
	await page.getByRole('button', { name: 'Menu', exact: true }).click();
	await page.getByRole('button', { name: 'Help & info' }).click();
	await page.getByRole('link', { name: 'Rules & model' }).click();
	await expect(page).toHaveURL(/\/about(?:#simulation)?$/);
	await expect(loader).toHaveCount(0);
	release();
});

for (const outcome of ['loaded', 'failed'] as const) {
	test(`populated Collection keeps the loader until card profiles have ${outcome}`, async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const candidate = manifest.candidates.find(item => item.eligibleSlots.includes('LF'))!;
		const entry: LibraryEntry = {
			key: 'loading-example', savedAt: new Date(0).toISOString(), token: 'not-a-replay',
			schemaVersion: 5, modelVersion: 'contact-v1', dataVersion: manifest.dataVersion,
			record: { wins: 120, losses: 42 }, runs: { scored: 900, allowed: 500 },
			batting: [], pitching: [], stadium: null,
			roster: [{ seasonId: candidate.seasonId, label: 'Example player', slot: 'LF' }]
		};
		await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
			key: LEGACY_KEYS.library, value: JSON.stringify([entry])
		});
		let release!: () => void;
		const released = new Promise<void>(resolve => { release = resolve; });
		const chunk = manifest.chunks[`${candidate.franchiseId}-${candidate.decade}`];
		await page.route(`**${chunk}`, async route => {
			await released;
			if (outcome === 'failed') await route.abort('failed');
			else await route.continue();
		});
		await page.goto('/collection', { waitUntil: 'domcontentloaded' });
		const loader = await expectLoadingCards(page);
		// Saved records are available, but the real card front still needs its profile.
		const header = page.getByRole('main').locator('header').first();
		await expect(header).not.toContainText(/\d+ cards?/);
		await expect(page.getByRole('list', { name: 'Collected players' })).toHaveCount(0);
		release();
		const players = page.getByRole('list', { name: 'Collected players' });
		await expect(players.getByRole('button')).toHaveCount(1);
		await expect(header.getByText('1 card', { exact: true })).toBeVisible();
		await expect(loader).toHaveCount(0);
		if (outcome === 'loaded') await expect(players.locator('[data-card]').first()).toBeVisible();
		else await expect(players).toContainText('Example player');
	});
}
