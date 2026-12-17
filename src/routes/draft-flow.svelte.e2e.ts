import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { addPack, availableCandidates, commitPick, createDraft, legalSlots, rollDraft, selectHomeStadium } from '../lib/game/draft.ts';
import { HITTER_SLOTS, SLOTS, isJackpot, type Draft, type HitterSlot, type Manifest, type Profile, type Slot } from '../lib/game/types.ts';
import type { HostRegions } from '../lib/app/regions.svelte.ts';
import { deviceDraft, cardScenario, currentManifest, expectAbsentFromPool, expectPool, openSavedDraft, revealCandidate, rollProfiles, STORAGE_KEY, type CardScenario } from './draft-test-fixtures.ts';

test.setTimeout(180000);

type RetentionScenario = {
	draft: Draft;
	primary: Profile;
	legalAlternative: Profile;
	illegalAlternative: Profile;
	slot: Slot;
};

type BlockedScenario = {
	draft: Draft;
	profile: Profile;
};

function savedDraft(page: Page): Promise<Draft> {
	return deviceDraft<Draft>(page);
}

function persistedState(draft: Draft) {
	return { actions: draft.actions, currentRoll: draft.currentRoll, picks: draft.picks };
}

async function expectNoPersistenceChange(page: Page, before: Draft): Promise<void> {
	expect(persistedState(await savedDraft(page))).toEqual(persistedState(before));
}

async function findPitcherScenario(request: APIRequestContext, manifest: Manifest): Promise<CardScenario> {
	const chunks = new Map<string, Profile[]>();
	// Relievers qualify for four relief slots, so a one-slot pitcher appears only once most of the staff is drafted.
	for (let seed = 1; seed <= 100; seed++) {
		let draft = selectHomeStadium(createDraft(manifest, seed), manifest, manifest.stadiums[0].ref.id);
		while (draft.picks.length < SLOTS.length) {
			draft = rollDraft(draft, manifest);
			const roll = draft.currentRoll;
			if (!roll) break;
			const profiles = await rollProfiles(request, manifest, roll, chunks);
			const available = availableCandidates(draft, manifest);
			for (const candidate of available) {
				const slots = legalSlots(draft, candidate, manifest);
				const [slot] = slots;
				if (candidate.eligibleSlots.some(position => HITTER_SLOTS.includes(position as HitterSlot)) || slots.length !== 1 || !slot) continue;
				const profile = profiles.find(item => item.seasonId === candidate.seasonId);
				if (profile) return { draft, candidate, profile, profiles, slot };
			}
			draft = commitPick(draft, manifest, available[0].seasonId, legalSlots(draft, available[0], manifest)[0]);
		}
	}
	throw new Error('Current data did not produce a one-slot pitcher scenario in 100 deterministic drafts');
}

async function retentionScenario(request: APIRequestContext, manifest: Manifest): Promise<RetentionScenario> {
	const chunks = new Map<string, Profile[]>();
	const bySeason = new Map(manifest.candidates.map(candidate => [candidate.seasonId, candidate]));

	for (let seed = 1; seed <= 500; seed++) {
		const draft = rollDraft(selectHomeStadium(createDraft(manifest, seed), manifest, manifest.stadiums[0].ref.id), manifest);
		const roll = draft.currentRoll;
		if (!roll || isJackpot(roll)) continue;
		const profiles = await rollProfiles(request, manifest, roll, chunks);

		for (const primaryCandidate of availableCandidates(draft, manifest)) {
			const primary = profiles.find(profile => profile.seasonId === primaryCandidate.seasonId);
			if (!primary) continue;
			const seasons = profiles.filter(profile => profile.playerId === primary.playerId);
			for (const slot of legalSlots(draft, primaryCandidate, manifest)) {
				const legalAlternative = seasons.find(profile => {
					const candidate = bySeason.get(profile.seasonId);
					return profile.seasonId !== primary.seasonId && candidate &&
						candidate.franchiseId === roll.franchiseId && candidate.decade === roll.decade &&
						legalSlots(draft, candidate, manifest).includes(slot);
				});
				const illegalAlternative = seasons.find(profile => {
					const candidate = bySeason.get(profile.seasonId);
					return profile.seasonId !== primary.seasonId && candidate &&
						candidate.franchiseId === roll.franchiseId && candidate.decade === roll.decade &&
						!legalSlots(draft, candidate, manifest).includes(slot);
				});
				if (legalAlternative && illegalAlternative) return { draft, primary, legalAlternative, illegalAlternative, slot };
			}
		}
	}

	throw new Error('Current data did not produce a multi-season legal/illegal destination-retention scenario in 500 deterministic rolls');
}

async function blockedScenario(request: APIRequestContext, manifest: Manifest): Promise<BlockedScenario> {
	const profilesByChunk = new Map<string, Profile[]>();
	const bySeason = new Map(manifest.candidates.map(candidate => [candidate.seasonId, candidate]));
	for (let seed = 1; seed <= 20; seed++) {
		let draft = selectHomeStadium(createDraft(manifest, seed), manifest, manifest.stadiums[0].ref.id);
		for (let pick = 0; pick < SLOTS.length - 1; pick++) {
			draft = rollDraft(draft, manifest);
			const available = availableCandidates(draft, manifest);
			const availableIds = new Set(available.map(candidate => candidate.seasonId));
			const usedPlayers = new Set(draft.picks.map(item => bySeason.get(item.seasonId)!.playerId));
			const profiles = await rollProfiles(request, manifest, draft.currentRoll!, profilesByChunk);
			const byPlayer = new Map<string, Profile[]>();
			for (const profile of profiles) {
				if (!bySeason.has(profile.seasonId) || usedPlayers.has(profile.playerId)) continue;
				const entries = byPlayer.get(profile.playerId) ?? [];
				entries.push(profile);
				byPlayer.set(profile.playerId, entries);
			}
			const blocked = [...byPlayer.values()].find(entries => entries.every(profile => !availableIds.has(profile.seasonId)));
			if (blocked) return { draft, profile: blocked[0] };
			const candidate = available[0];
			draft = commitPick(draft, manifest, candidate.seasonId, legalSlots(draft, candidate, manifest)[0]);
		}
	}
	throw new Error('Current data did not produce a fully blocked unused candidate group');
}

async function searchFor(page: Page, profile: Profile) {
	const group = await revealCandidate(page, profile.playerId);
	await expect(group).toBeVisible();
	return group;
}

async function selectNarrowCandidate(page: Page, profile: Profile): Promise<void> {
	const group = await searchFor(page, profile);
	await group.locator('button.art-trigger').click();
	const sheet = page.locator('dialog.draft-sheet[open]');
	await expect(sheet).toBeVisible();
	const selector = sheet.getByRole('combobox', { name: /^Exact season for / });
	await selector.selectOption(profile.seasonId);
	await expect(sheet.locator('.pick-confirmation')).toHaveAttribute('data-selected-season', profile.seasonId);
}

async function selectWideCandidate(page: Page, profile: Profile): Promise<void> {
	const group = await searchFor(page, profile);
	await group.getByRole('combobox', { name: `Exact season for ${profile.displayName}`, exact: true }).selectOption(profile.seasonId);
	const card = group.locator(`.player-card[data-season-id="${profile.seasonId}"]`);
	await expect(card).toBeVisible();
	await card.locator('button.select-front').click();
}

async function placeAt(page: Page, slot: Slot, root: Locator = page.locator('body')): Promise<void> {
	const target = root.locator(`[data-slot="${slot}"]`);
	await expect(target).toBeEnabled();
	await target.click();
}

test.describe('draft interaction boundaries', () => {
	test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });

	test('keeps desktop select, flip, preview, outside-flip dismissal, and cancellation local until explicit confirmation', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await cardScenario(request, manifest, () => true);
		await openSavedDraft(page, scenario.draft);
		const before = await savedDraft(page);

		await selectWideCandidate(page, scenario.profile);
		await placeAt(page, scenario.slot, page.locator('.field-panel'));
		const confirmation = page.locator('.field-panel .pick-confirmation');
		await expect(confirmation).toHaveAttribute('data-selected-season', scenario.profile.seasonId);
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expectNoPersistenceChange(page, before);

		await page.getByRole('button', { name: 'Menu', exact: true }).click();
		const settingsTrigger = page.getByRole('button', { name: 'Settings', exact: true });
		await expect(settingsTrigger).toHaveCount(1);
		await settingsTrigger.click();
		const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
		await expect(settings).toBeVisible();
		await settings.getByRole('button', { name: 'Close settings', exact: true }).click();
		await expect(settings).not.toBeVisible();
		await expect(confirmation).toHaveAttribute('data-selected-season', scenario.profile.seasonId);
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expectNoPersistenceChange(page, before);

		const group = page.locator(`[data-candidate-group="${scenario.profile.playerId}"]`);
		await group.getByRole('button', { name: 'Turn over', exact: true }).click();
		await expect(group.locator('.cardbox')).toHaveAttribute('data-face', 'back');
		await page.locator('.sort-label').first().click();
		await expect(group.locator('.cardbox')).toHaveAttribute('data-face', 'front');
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expectNoPersistenceChange(page, before);

		await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect(confirmation).toHaveCount(0);
		await expectNoPersistenceChange(page, before);

		await selectWideCandidate(page, scenario.profile);
		await placeAt(page, scenario.slot, page.locator('.field-panel'));
		await page.locator('.field-panel').getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.slot}$`) }).click();
		const committed = await savedDraft(page);
		expect(committed.picks).toHaveLength(before.picks.length + 1);
		expect(committed.actions).toHaveLength((before.actions?.length ?? 0) + 1);
		expect(committed.actions?.at(-1)).toEqual({ type: 'pick', seasonId: scenario.profile.seasonId, slot: scenario.slot });
		await expect(page.getByRole('button', { name: 'Open next pack', exact: true })).toBeVisible();
	});

	test('keeps open-slot text inside its slot when the reader enlarges the browser font size', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await cardScenario(request, manifest, () => true);
		await openSavedDraft(page, scenario.draft);
		await page.addStyleTag({ content: 'html { font-size: 200%; }' });
		await selectWideCandidate(page, scenario.profile);
		const panel = page.locator('.field-panel');
		await expect(panel.locator('.highlighted .slot-placeholder small').first()).toBeVisible();
		const spills = await panel.locator('.slot-placeholder').evaluateAll(slots => slots.flatMap(slot => {
			const box = slot.getBoundingClientRect();
			return [...slot.children].filter(text => {
				const inner = text.getBoundingClientRect();
				return inner.left < box.left - .5 || inner.right > box.right + .5 || inner.bottom > box.bottom + .5;
			}).map(text => text.textContent);
		}));
		expect(spills).toEqual([]);
	});

	test('hides fully blocked desktop groups until the Blocked players setting and drops filled-position filters', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await blockedScenario(request, manifest);
		await openSavedDraft(page, scenario.draft);
		await expectAbsentFromPool(page, scenario.profile.playerId);
		await page.getByRole('button', { name: 'Menu', exact: true }).click();
		await page.getByRole('button', { name: 'Settings', exact: true }).click();
		const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
		await settings.getByRole('switch', { name: 'Blocked players', exact: true }).click();
		await settings.getByRole('button', { name: 'Close settings', exact: true }).click();
		const group = await revealCandidate(page, scenario.profile.playerId);
		await expect(group).toBeVisible();

		// Every slot this blocked player qualifies for is filled, so none of them is offered as a filter.
		for (const slot of scenario.profile.eligibleSlots) await expect(page.locator('.filters').getByRole('button', { name: slot, exact: true })).toHaveCount(0);
		await group.getByRole('combobox', { name: `Exact season for ${scenario.profile.displayName}`, exact: true }).selectOption(scenario.profile.seasonId);
		await group.locator('button.select-front').click();
		await expect(page.locator('.field-panel .pick-confirmation')).toHaveAttribute('data-selected-season', scenario.profile.seasonId);
		await expect(page.locator('.field-panel').getByRole('button', { name: /^Draft \S+$/ })).toBeDisabled();
	});


	test('keeps a remembered legal alternate and the selected blocked season visible on desktop', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await retentionScenario(request, manifest);
		await openSavedDraft(page, scenario.draft);
		const before = await savedDraft(page);

		await selectWideCandidate(page, scenario.primary);
		await placeAt(page, scenario.slot, page.locator('.field-panel'));
		const group = page.locator(`[data-candidate-group="${scenario.primary.playerId}"]`);
		const selector = group.getByRole('combobox', { name: `Exact season for ${scenario.primary.displayName}`, exact: true });
		await selector.selectOption(scenario.legalAlternative.seasonId);
		const confirmation = page.locator('.field-panel .pick-confirmation');
		await expect(confirmation).toHaveAttribute('data-selected-season', scenario.legalAlternative.seasonId);
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expectNoPersistenceChange(page, before);

		await selector.selectOption(scenario.illegalAlternative.seasonId);
		await expect(confirmation).toHaveAttribute('data-selected-season', scenario.illegalAlternative.seasonId);
		await expect(confirmation).toHaveAttribute('data-pending-slot', '');
		await expect(group.locator(`.player-card[data-season-id="${scenario.illegalAlternative.seasonId}"]`)).toBeVisible();
		await expectNoPersistenceChange(page, before);
	});
	test('uses desktop placement controls for a preview and still requires explicit confirmation', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await cardScenario(request, manifest, () => true);
		await openSavedDraft(page, scenario.draft);
		const before = await savedDraft(page);

		await selectWideCandidate(page, scenario.profile);
		const group = page.locator(`[data-candidate-group="${scenario.profile.playerId}"]`);
		const placement = group.getByRole('button', {
			name: `Preview ${scenario.profile.year} ${scenario.profile.displayName} at ${scenario.slot}`,
			exact: true
		});
		await expect(placement).toBeVisible();
		await placement.press('Enter');
		const confirmation = page.locator('.field-panel .pick-confirmation');
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expect(confirmation.getByRole('button', { name: /^Draft .+ at / })).toHaveAccessibleDescription(new RegExp(`\\b${scenario.profile.year}\\b`));
		const menu = page.getByRole('button', { name: 'Menu', exact: true });
		await menu.click();
		await page.getByRole('button', { name: 'New draft', exact: true }).click();
		await page.getByRole('button', { name: 'Keep draft', exact: true }).click();
		await expect(menu).toBeFocused();
		await expect(confirmation).toHaveAttribute('data-selected-season', scenario.profile.seasonId);
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expectNoPersistenceChange(page, before);

		await confirmation.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.slot}$`) }).press('Enter');
		await expect.poll(async () => (await savedDraft(page)).picks.length).toBe(before.picks.length + 1);
	});
});

test.describe('draft sheet interaction boundaries', () => {
	test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

	test('previews a one-slot pitcher and dismisses with keyboard or backdrop without committing', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await findPitcherScenario(request, manifest);
		await openSavedDraft(page, scenario.draft);
		const before = await savedDraft(page);

		await selectNarrowCandidate(page, scenario.profile);
		const sheet = page.locator('dialog.draft-sheet[open]');
		await expect(sheet.locator('.pick-confirmation')).toHaveAttribute('data-pending-slot', scenario.slot);
		await expect(sheet.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.slot}$`) })).toBeEnabled();
		// A blank composited field can still pass visibility and hit-testing checks.
		const preview = sheet.locator('[data-preview="true"] .card-frame');
		await expect(preview).toBeInViewport();
		const image = await page.screenshot({ clip: (await preview.boundingBox())! });
		const painted = await page.evaluate(async source => {
			const card = new Image();
			card.src = `data:image/png;base64,${source}`;
			await card.decode();
			const ctx = new OffscreenCanvas(16, 16).getContext('2d')!;
			ctx.drawImage(card, 0, 0, 16, 16);
			const { data } = ctx.getImageData(0, 0, 16, 16);
			return data.some((channel, index) => Math.abs(channel - data[index % 4]) > 32);
		}, image.toString('base64'));
		expect(painted, 'The drafted season must be visible before confirmation').toBe(true);
		await expectNoPersistenceChange(page, before);
		await page.keyboard.press('Escape');
		await expect(sheet).toHaveCount(0);
		await expect(page.locator(`[data-candidate-group="${scenario.profile.playerId}"] button.art-trigger`)).toBeFocused();
		await expectNoPersistenceChange(page, before);

		await selectNarrowCandidate(page, scenario.profile);
		await page.mouse.click(195, 8);
		await expect(page.locator('dialog.draft-sheet[open]')).toHaveCount(0);
		await expect(page.locator(`[data-candidate-group="${scenario.profile.playerId}"] button.art-trigger`)).toBeFocused();
		await expectNoPersistenceChange(page, before);
	});

	test('retains a legal exact-season preview through resize and clears an illegal destination without persisting', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await retentionScenario(request, manifest);
		await openSavedDraft(page, scenario.draft);
		const before = await savedDraft(page);

		await selectNarrowCandidate(page, scenario.primary);
		const sheet = page.locator('dialog.draft-sheet[open]');
		await placeAt(page, scenario.slot, sheet);
		const confirmation = sheet.locator('.pick-confirmation');
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);

		await page.setViewportSize({ width: 1440, height: 1000 });
		await expect(page.locator('dialog.draft-sheet[open]')).toHaveCount(0);
		const panelConfirmation = page.locator('.field-panel .pick-confirmation');
		await expect(panelConfirmation).toHaveAttribute('data-selected-season', scenario.primary.seasonId);
		await expect(panelConfirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expect(page.locator('.field-panel').getByRole('heading', { name: /^Your field/ })).toBeFocused();

		await page.setViewportSize({ width: 390, height: 844 });
		await expect(sheet).toBeVisible();
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		expect(await page.evaluate(() => Boolean(document.activeElement?.closest('dialog.draft-sheet[open]')))).toBe(true);

		const selector = sheet.getByRole('combobox', { name: /^Exact season for / });
		await selector.selectOption(scenario.legalAlternative.seasonId);
		await expect(confirmation).toHaveAttribute('data-selected-season', scenario.legalAlternative.seasonId);
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expect(sheet.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.slot}$`) })).toBeEnabled();

		await selector.selectOption(scenario.illegalAlternative.seasonId);
		await expect(confirmation).toHaveAttribute('data-selected-season', scenario.illegalAlternative.seasonId);
		await expect(confirmation).toHaveAttribute('data-pending-slot', '');
		await expect(sheet.getByRole('button', { name: /^Draft \S+$/ })).toBeDisabled();
		await expectNoPersistenceChange(page, before);
	});

	test('shows the designed back and readable season evidence without mutating the saved draft', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await cardScenario(request, manifest, () => true);
		await openSavedDraft(page, scenario.draft);
		const before = await savedDraft(page);

		await selectNarrowCandidate(page, scenario.profile);
		const sheet = page.locator('dialog.draft-sheet[open]');
		const tabs = sheet.getByRole('tablist', { name: 'Selected player view', exact: true });
		await tabs.getByRole('tab', { name: 'Field', exact: true }).focus();
		await page.keyboard.press('ArrowRight');
		await expect(tabs.getByRole('tab', { name: 'Card back', exact: true })).toBeFocused();
		await expect(tabs.getByRole('tab', { name: 'Card back', exact: true })).toHaveAttribute('aria-selected', 'true');
		await expect(sheet.locator('[role="tabpanel"]:not([hidden]) .card-review .back [data-card][data-face="back"]')).toBeVisible();

		await sheet.getByRole('button', { name: /^Show text version for / }).click();
		await expect(sheet.getByRole('region', { name: 'Historical season text version', exact: true })).toBeVisible();
		await expect(sheet.getByRole('heading', { name: 'Statistics source', exact: true })).toBeVisible();
		await expectNoPersistenceChange(page, before);
	});

	test('uses the specified narrow-grid breakpoints without horizontal overflow or undersized primary controls', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await cardScenario(request, manifest, () => true);
		await openSavedDraft(page, scenario.draft);

		for (const [width, height, columns] of [[320, 740, 2], [375, 812, 2], [402, 874, 2], [480, 900, 3], [767, 1000, 3], [820, 1180, 5]] as const) {
			await page.setViewportSize({ width, height });
			await expect(page.locator('.card-grid').first()).toBeVisible();
			expect(await page.locator('.card-grid').first().evaluate(element => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length)).toBe(columns);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
			const sizes = await page.locator('button.art-trigger, .open-field').evaluateAll(buttons => buttons.map(button => {
				const box = button.getBoundingClientRect();
				return { width: box.width, height: box.height };
			}));
			expect(sizes.length).toBeGreaterThan(0);
			for (const size of sizes) {
				expect(size.width).toBeGreaterThanOrEqual(44);
				expect(size.height).toBeGreaterThanOrEqual(44);
			}
		}

		await selectNarrowCandidate(page, scenario.profile);
		const slot = scenario.slot;
		const target = page.locator(`dialog.draft-sheet[open] [data-slot="${slot}"]`);
		const box = await target.boundingBox();
		expect(box).not.toBeNull();
		expect(box!.width).toBeGreaterThanOrEqual(44);
		expect(box!.height).toBeGreaterThanOrEqual(44);
	});
});

test('a reload with packs still on the table deals them face up, and the taken one becomes the roll', async ({ page, request }) => {
	const manifest = await currentManifest(request);
	const draft = addPack(rollDraft(selectHomeStadium(createDraft(manifest, 7), manifest, manifest.stadiums[0].ref.id), manifest), manifest);
	await page.addInitScript(({ key, value }) => {
		if (!localStorage.getItem(key)) localStorage.setItem(key, value);
	}, { key: STORAGE_KEY, value: JSON.stringify({ ...draft, phase: 'draft' }) });
	// Dealt cards drift like any card unless the system asks for reduced motion; a drifting card is never stable to click.
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/');
	await page.getByRole('button', { name: 'Resume draft', exact: true }).click();
	const cards = page.locator('.foil-pack .dealt-card');
	await expect(cards).toHaveCount(2);
	const chosen = draft.packs[1];
	if (isJackpot(chosen)) throw new Error('Seed 7 no longer adds a franchise pack');
	const name = manifest.franchises.find(franchise => franchise.id === chosen.franchiseId)!.name;
	await cards.nth(1).click();
	await expectPool(page);
	await expect(page.locator('.reveal h2')).toHaveText(name);
	await expect.poll(async () => (await savedDraft(page)).currentRoll).toEqual(chosen);
	expect((await savedDraft(page)).actions.at(-1)).toEqual({ type: 'choose-pack', pack: 1 });
});

test.describe('iPhone Duo fold split', () => {
	// The open inner display as the iOS host reports it: the fold band, margins included, at x 455.5–495.5.
	const fold = { start: 455.5, end: 495.5 };
	const regions = (active: boolean): HostRegions => ({
		width: 867,
		height: 635,
		regions: [{ kind: 'division', active, x: fold.start, y: 0, width: fold.end - fold.start, height: 669, margins: [0, 20, 0, 20] }]
	});
	test.use({ viewport: { width: 867, height: 635 }, reducedMotion: 'reduce' });

	test('drafts with the cards left of the fold and the field right of it, then returns to the sheet without a fold', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await cardScenario(request, manifest, () => true);
		await page.addInitScript(payload => { window.__hostRegions = payload; }, regions(false));
		await openSavedDraft(page, scenario.draft);
		const before = await savedDraft(page);

		const panel = page.locator('.field-panel');
		await expect(panel).toBeVisible();
		const browser = (await page.locator('.draft-browser').boundingBox())!;
		const field = (await panel.boundingBox())!;
		expect(browser.x + browser.width).toBeLessThanOrEqual(fold.start);
		expect(field.x).toBeGreaterThanOrEqual(fold.end);
		expect(field.x + field.width).toBeLessThanOrEqual(867);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		// Nothing but the board's own header, cards and field: no site header, no sheet.
		await expect(page.locator('.site-header')).toBeHidden();
		// The header spans both panes: Shop and Menu sit over the field, clear of the fold.
		expect((await page.locator('.draft-header a.shop-link').boundingBox())!.x).toBeGreaterThanOrEqual(fold.end);
		// The whole field, bullpen included, fits beside the fold without scrolling the panel.
		const scroll = panel.locator('.field-scroll');
		expect(await scroll.evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
		// Turning the park card over hides the field face outright, not only through its backface.
		await panel.getByRole('button', { name: /Turn over for stadium details/ }).click();
		await expect(panel.locator('.face.front')).toHaveCSS('visibility', 'hidden');
		await expect(panel.locator('.face.back')).toHaveCSS('visibility', 'visible');
		await panel.getByRole('button', { name: 'Show field', exact: true }).click();
		await expect(panel.locator('.face.back')).toHaveCSS('visibility', 'hidden');
		await expect(panel.locator('.face.front')).toHaveCSS('visibility', 'visible');

		const group = await revealCandidate(page, scenario.profile.playerId);
		await group.locator('button.art-trigger').click();
		await expect(page.locator('dialog.draft-sheet[open]')).toHaveCount(0);
		await panel.getByRole('combobox', { name: /^Exact season for / }).selectOption(scenario.profile.seasonId);
		await placeAt(page, scenario.slot, panel);
		const confirmation = panel.locator('.pick-confirmation');
		await expect(confirmation).toHaveAttribute('data-pending-slot', scenario.slot);
		await expectNoPersistenceChange(page, before);
		await confirmation.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.slot}$`) }).click();
		await expect.poll(async () => (await savedDraft(page)).picks.length).toBe(before.picks.length + 1);

		// Partly folding keeps the split; closing onto a display without a fold restores the phone layout.
		await page.evaluate(payload => { window.__hostRegions = payload; dispatchEvent(new Event('162-host-regions')); }, regions(true));
		await expect(panel).toBeVisible();
		await page.evaluate(() => { window.__hostRegions = { width: 867, height: 635, regions: [] }; dispatchEvent(new Event('162-host-regions')); });
		await expect(panel).toHaveCount(0);
		await expect(page.locator('.draft-toolbar .open-field')).toBeVisible();
	});
});

test.describe('iPhone Duo outer display status column', () => {
	// The closed outer display as the iOS host reports it: the web view runs under the right status column, and
	// the time and Wi-Fi block (with the camera inside it) is the only part the page must keep clear.
	const block = { x: 382, y: 0, width: 84, height: 174 };
	const regions: HostRegions = {
		width: 466,
		height: 644,
		regions: [
			{ kind: 'occlusion', active: true, x: 399.67, y: 29.33, width: 37, height: 37, margins: [0, 0, 0, 0] },
			{ kind: 'occlusion', active: true, ...block, margins: [0, 0, 0, 0] }
		]
	};
	test.use({ viewport: { width: 466, height: 644 }, reducedMotion: 'reduce' });

	test('runs the board into the column below the status block and keeps the top bars clear of it', async ({ page, request }) => {
		const manifest = await currentManifest(request);
		const scenario = await cardScenario(request, manifest, () => true);
		await page.addInitScript(payload => { window.__hostRegions = payload; }, regions);
		await openSavedDraft(page, scenario.draft);

		const backdrop = page.locator('.status-backdrop');
		await expect(backdrop).toHaveCount(1);
		expect(await backdrop.boundingBox()).toEqual(block);
		// The site Menu sits left of the block; the cards below it use the full width.
		const menu = (await page.locator('.site-header .menu-trigger').boundingBox())!;
		expect(menu.x + menu.width).toBeLessThanOrEqual(block.x);
		const browser = (await page.locator('.draft-browser').boundingBox())!;
		expect(browser.x + browser.width).toBeGreaterThan(block.x + block.width / 2);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

		// Scrolled, the sticky toolbar's controls stay left of the block.
		await page.evaluate(() => scrollTo(0, 600));
		const toolbar = page.locator('.draft-toolbar');
		await expect.poll(async () => (await toolbar.boundingBox())!.y).toBe(0);
		const last = (await toolbar.locator('.draft-menu').boundingBox())!;
		expect(last.x + last.width).toBeLessThanOrEqual(block.x);

		// Without the block, as on every other device, nothing is drawn and nothing is reserved.
		await page.evaluate(() => { window.__hostRegions = { width: 466, height: 644, regions: [] }; dispatchEvent(new Event('162-host-regions')); });
		await expect(backdrop).toHaveCount(0);
		const unclear = (await toolbar.locator('.draft-menu').boundingBox())!;
		expect(unclear.x + unclear.width).toBeGreaterThan(block.x);
	});
});
