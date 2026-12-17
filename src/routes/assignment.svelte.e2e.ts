import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
	availableCandidates,
	commitPick,
	createDraft,
	legalReassignments,
	legalSlots,
	reassignPick,
	rollContains,
	rollDraft,
	selectHomeStadium,
	type LegalReassignment
} from '../lib/game/draft.ts';
import { CURRENT_REPLAY_SCHEMA_VERSION, HITTER_SLOTS, SLOTS, type Candidate, type Draft, type HitterSlot, type Manifest, type Profile } from '../lib/game/types.ts';
import { currentManifest, openSavedDraft, deviceDraft, expectPool, revealCandidate, rollProfiles } from './draft-test-fixtures.ts';

const FIXTURE_SEED = 1;

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
test.setTimeout(180000);


interface AssignmentScenario {
	draft: Draft;
	target: Candidate;
	targetSlot: HitterSlot;
	occupantSeasonId: string;
	move: LegalReassignment;
	swap: { seasonId: string; origin: HitterSlot; destination: HitterSlot; swapWith: string };
}


function displayedCandidates(draft: Draft, manifest: Manifest): Candidate[] {
	if (!draft.currentRoll) return [];
	const bySeason = new Map(manifest.candidates.map(candidate => [candidate.seasonId, candidate]));
	const usedPlayerIds = new Set(draft.picks
		.map(pick => bySeason.get(pick.seasonId)?.playerId)
		.filter((playerId): playerId is string => !!playerId));
	const usedFranchises = new Set(draft.picks.map(pick => pick.franchiseId));
	return manifest.candidates.filter(candidate =>
		rollContains(draft.currentRoll!, candidate) &&
		!usedPlayerIds.has(candidate.playerId) &&
		!usedFranchises.has(candidate.franchiseId)
	);
}

function pendingAssignmentScenario(manifest: Manifest): AssignmentScenario {
	let draft = selectHomeStadium(createDraft(manifest, FIXTURE_SEED), manifest, manifest.stadiums[0].ref.id);
	while (draft.picks.length < SLOTS.length - 1) {
		draft = rollDraft(draft, manifest);
		for (const target of displayedCandidates(draft, manifest)) {
			if (legalSlots(draft, target, manifest).length > 0) continue;
			for (const eligible of target.eligibleSlots) {
				if (!HITTER_SLOTS.includes(eligible as HitterSlot)) continue;
				const targetSlot = eligible as HitterSlot;
				const occupant = draft.picks.find(pick => pick.slot === targetSlot);
				if (!occupant) continue;
				for (const move of legalReassignments(draft, manifest, occupant.seasonId)) {
					if (move.swapWith !== null) continue;
					const moved = reassignPick(draft, manifest, occupant.seasonId, move.slot);
					if (!legalSlots(moved, target, manifest).includes(targetSlot)) continue;
					for (const pick of moved.picks) {
						if (pick.seasonId === occupant.seasonId) continue;
						const swap = legalReassignments(moved, manifest, pick.seasonId).find(option => option.swapWith !== null);
						if (!swap?.swapWith) continue;
						if (swap.swapWith === occupant.seasonId) continue;
						const swapped = reassignPick(moved, manifest, pick.seasonId, swap.slot);
						if (!legalSlots(swapped, target, manifest).includes(targetSlot)) continue;
						return {
							draft,
							target,
							targetSlot: targetSlot as HitterSlot,
							occupantSeasonId: occupant.seasonId,
							move,
							swap: { seasonId: pick.seasonId, origin: pick.slot as HitterSlot, destination: swap.slot, swapWith: swap.swapWith }
						};
					}
				}
			}
		}
		const candidate = availableCandidates(draft, manifest)[0];
		if (!candidate) throw new Error('Deterministic fixture roll has no candidate');
		const slots = legalSlots(draft, candidate, manifest);
		const slot = slots.find(value => value !== 'DH') ?? slots[0];
		if (!slot) throw new Error('Deterministic fixture candidate has no legal slot');
		draft = commitPick(draft, manifest, candidate.seasonId, slot);
	}
	throw new Error(`Seed ${FIXTURE_SEED} no longer produces the assignment fixture`);
}

async function targetProfile(request: APIRequestContext, manifest: Manifest, scenario: AssignmentScenario): Promise<Profile> {
	const profiles = await rollProfiles(request, manifest, scenario.draft.currentRoll!);
	const profile = profiles.find(candidate => candidate.seasonId === scenario.target.seasonId);
	if (!profile) throw new Error('Assignment fixture profile is absent from its current-roll chunk');
	return profile;
}

async function selectExactTarget(page: Page, profile: Profile, seasonId: string) {
	const group = await revealCandidate(page, profile.playerId);
	const select = group.getByRole('button', { name: /^Select / }).first();
	await select.click();
	const sheet = page.locator('dialog.draft-sheet[open]');
	await expect(sheet).toBeVisible();
	await sheet.getByRole('combobox', { name: `Exact season for ${profile.displayName}`, exact: true }).selectOption(seasonId);
	return { group, select, sheet };
}

function fieldSlot(page: Page, slot: string) {
	return page.locator(`dialog.draft-sheet[open] [data-slot="${slot}"]`);
}

async function savedDraft(page: Page): Promise<Draft> {
	return deviceDraft<Draft>(page);
}

test('keeps a blocked season selected through moves and swaps, then restores the pending roll', async ({ page, request }) => {
	const manifest = await currentManifest(request);
	const scenario = pendingAssignmentScenario(manifest);
	const profile = await targetProfile(request, manifest, scenario);
	const pendingRoll = scenario.draft.currentRoll;
	const pickCount = scenario.draft.picks.length;
	const origin = scenario.draft.picks.find(pick => pick.seasonId === scenario.occupantSeasonId)?.slot;
	if (!origin || !HITTER_SLOTS.includes(origin as HitterSlot)) throw new Error('Assignment fixture occupant is not a hitter');
	const pitcherSlot = scenario.draft.picks.find(pick => !HITTER_SLOTS.includes(pick.slot as HitterSlot))?.slot;
	if (!pitcherSlot) throw new Error('Assignment fixture does not include a pitcher');
	await openSavedDraft(page, scenario.draft);
	// Phones leave players with no open position out of the pool until the Blocked players setting is on.
	await page.getByRole('button', { name: 'Menu', exact: true }).click();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
	await settings.getByRole('switch', { name: 'Blocked players', exact: true }).click();
	await settings.getByRole('button', { name: 'Close settings', exact: true }).click();

	let selected = await selectExactTarget(page, profile, scenario.target.seasonId);
	const confirmation = selected.sheet.locator('.pick-confirmation');
	await expect(confirmation).toHaveAttribute('data-selected-season', scenario.target.seasonId);
	await expect(confirmation).toHaveAttribute('data-pending-slot', '');
	await expect(confirmation).toContainText('No open spot fits');
	await expect(confirmation).toContainText(String(profile.year));
	await expect(confirmation.getByRole('button', { name: /^Draft \S+$/ })).toBeDisabled();

	await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(page.locator('dialog.draft-sheet[open]')).toHaveCount(0);
	await expect(selected.select).toBeFocused();
	selected = await selectExactTarget(page, profile, scenario.target.seasonId);
	await page.keyboard.press('Escape');
	await expect(page.locator('dialog.draft-sheet[open]')).toHaveCount(0);
	await expect(selected.select).toBeFocused();
	selected = await selectExactTarget(page, profile, scenario.target.seasonId);
	await selected.sheet.getByRole('tab', { name: 'Card back', exact: true }).click();
	const disclosures = selected.sheet.locator('[role="tabpanel"]:not([hidden]) .card-review');
	await disclosures.getByRole('button', { name: /^Show text version for / }).click();
	await selected.sheet.getByRole('button', { name: 'Show front', exact: true }).click();
	await selected.sheet.getByRole('tab', { name: 'Field', exact: true }).click();

	const pitcher = fieldSlot(page, pitcherSlot);
	await pitcher.click();
	let rosterReview = selected.sheet.locator('.card-review.raised-only');
	await expect(rosterReview.locator('[data-card-reader]')).toBeVisible();
	await expect(rosterReview.locator('[data-cardbox]')).toHaveAttribute('data-face', 'front');
	await expect(rosterReview.getByRole('button', { name: 'Turn over', exact: true })).toBeFocused();
	await expect(pitcher).toHaveAttribute('aria-expanded', 'true');
	await page.keyboard.press('Escape');
	await expect(rosterReview).toHaveCount(0);
	await expect(confirmation).toHaveAttribute('data-selected-season', scenario.target.seasonId);

	const source = fieldSlot(page, origin);
	await source.click();
	await expect(selected.sheet.getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();
	const sourceBox = await source.boundingBox();
	const scrollTop = await selected.sheet.locator('.sheet-content').evaluate(element => element.scrollTop);
	const footerBox = await selected.sheet.locator('.sheet-footer').boundingBox();
	await source.click();
	rosterReview = selected.sheet.locator('.card-review.raised-only');
	await expect(rosterReview.locator('[data-card-reader]')).toBeVisible();
	await expect(rosterReview.locator('[data-cardbox]')).toHaveAttribute('data-face', 'front');
	await expect(rosterReview.getByRole('button', { name: 'Turn over', exact: true })).toBeFocused();
	await expect(source).toHaveAttribute('aria-expanded', 'true');
	expect(await source.boundingBox()).toEqual(sourceBox);
	expect(await selected.sheet.locator('.sheet-content').evaluate(element => element.scrollTop)).toBe(scrollTop);
	expect(await selected.sheet.locator('.sheet-footer').boundingBox()).toEqual(footerBox);
	await rosterReview.getByRole('button', { name: 'Turn over', exact: true }).click();
	await rosterReview.getByRole('button', { name: /^Show text version for / }).click();
	await expect(rosterReview.getByRole('region', { name: 'Historical season text version', exact: true })).toBeVisible();
	await page.setViewportSize({ width: 1440, height: 1000 });
	await expect(selected.sheet).not.toBeVisible();
	rosterReview = page.locator('.field-panel .card-review.raised-only');
	await expect(rosterReview.getByRole('region', { name: 'Historical season text version', exact: true })).toBeVisible();
	// The move is still in progress, so the footer shows it; the selection behind it returns after Cancel move.
	await expect(page.locator('.field-panel').getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();
	await expect(page.locator(`.field-panel [data-slot="${origin}"]`)).toHaveAttribute('aria-expanded', 'true');
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(selected.sheet).toBeVisible();
	rosterReview = selected.sheet.locator('.card-review.raised-only');
	await expect(rosterReview.getByRole('region', { name: 'Historical season text version', exact: true })).toBeVisible();
	await expect(selected.sheet.getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();
	await expect(source).toHaveAttribute('aria-expanded', 'true');
	await selected.sheet.locator('.sheet-content').click({ position: { x: 1, y: 1 } });
	await expect(rosterReview).toHaveCount(0);
	await expect(selected.sheet.getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();
	await selected.sheet.getByRole('tab', { name: 'Card back', exact: true }).click();
	await expect(selected.sheet.locator('[role="tabpanel"]:not([hidden]) .inspection-back')).toBeVisible();
	await selected.sheet.getByRole('button', { name: 'Show front', exact: true }).click();
	await selected.sheet.getByRole('tab', { name: 'Field', exact: true }).click();
	await selected.sheet.getByRole('button', { name: 'Cancel move', exact: true }).click();
	await expect(selected.sheet.getByRole('heading', { name: /^Your field/ })).toBeFocused();
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-selected-season', scenario.target.seasonId);
	await fieldSlot(page, origin).click();
	await fieldSlot(page, scenario.move.slot).click();
	await expect.poll(async () => (await savedDraft(page)).picks.find(pick => pick.seasonId === scenario.occupantSeasonId)?.slot).toBe(scenario.move.slot);
	let saved = await savedDraft(page);
	expect(saved.currentRoll).toEqual(pendingRoll);
	expect(saved.picks).toHaveLength(pickCount);
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-selected-season', scenario.target.seasonId);
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-pending-slot', '');

	await fieldSlot(page, scenario.targetSlot).click();
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-pending-slot', scenario.targetSlot);
	await fieldSlot(page, scenario.move.slot).click();
	await expect(selected.sheet.getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();
	await fieldSlot(page, scenario.targetSlot).click();
	await expect.poll(async () => (await savedDraft(page)).picks.find(pick => pick.seasonId === scenario.occupantSeasonId)?.slot).toBe(scenario.targetSlot);
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-pending-slot', '');

	await fieldSlot(page, scenario.targetSlot).click();
	await fieldSlot(page, scenario.move.slot).click();
	await expect.poll(async () => (await savedDraft(page)).picks.find(pick => pick.seasonId === scenario.occupantSeasonId)?.slot).toBe(scenario.move.slot);
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-selected-season', scenario.target.seasonId);
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-pending-slot', '');

	await fieldSlot(page, scenario.targetSlot).click();
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-pending-slot', scenario.targetSlot);
	await fieldSlot(page, scenario.swap.origin).click();
	await expect(selected.sheet.getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();
	await fieldSlot(page, scenario.swap.destination).click();
	await expect.poll(async () => (await savedDraft(page)).picks.find(pick => pick.seasonId === scenario.swap.seasonId)?.slot).toBe(scenario.swap.destination);
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-selected-season', scenario.target.seasonId);
	await expect(selected.sheet.locator('.pick-confirmation')).toHaveAttribute('data-pending-slot', scenario.targetSlot);

	saved = await savedDraft(page);
	expect(saved.currentRoll).toEqual(pendingRoll);
	expect(saved.picks).toHaveLength(pickCount);
	expect(saved.picks.find(pick => pick.seasonId === scenario.swap.swapWith)?.slot).toBe(scenario.swap.origin);

	await page.reload();
	await expectPool(page);
	const restored = await savedDraft(page);
	expect(restored.currentRoll).toEqual(pendingRoll);
	expect(restored.picks).toEqual(saved.picks);
	await page.getByRole('button', { name: /^Open your field/ }).click();
	const restoredSheet = page.locator('dialog.draft-sheet[open]');
	await expect(restoredSheet).toBeVisible();
	await expect(fieldSlot(page, scenario.move.slot)).toBeVisible();
	await expect(fieldSlot(page, scenario.targetSlot)).toHaveAttribute('aria-label', expect.stringContaining('open'));
	await restoredSheet.getByRole('button', { name: 'Close field', exact: true }).click();
	selected = await selectExactTarget(page, profile, scenario.target.seasonId);
	await fieldSlot(page, scenario.targetSlot).click();
	await expect(selected.sheet.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.targetSlot}$`) })).toBeEnabled();
	await selected.sheet.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.targetSlot}$`) }).click();
	await expect.poll(async () => (await savedDraft(page)).actions?.at(-1)).toEqual({ type: 'pick', seasonId: scenario.target.seasonId, slot: scenario.targetSlot });
	const completed = await savedDraft(page);
	expect(completed.picks.at(-1)?.seasonId).toBe(scenario.target.seasonId);
	expect(completed.schemaVersion).toBe(CURRENT_REPLAY_SCHEMA_VERSION);
	expect(completed.actions?.at(-1)).toEqual({ type: 'pick', seasonId: scenario.target.seasonId, slot: scenario.targetSlot });
});

test('reviews a hitter before moving when Review first is selected', async ({ page, request }) => {
	const manifest = await currentManifest(request);
	const scenario = pendingAssignmentScenario(manifest);
	const origin = scenario.draft.picks.find(pick => pick.seasonId === scenario.occupantSeasonId)?.slot;
	if (!origin || !HITTER_SLOTS.includes(origin as HitterSlot)) throw new Error('Assignment fixture occupant is not a hitter');
	await openSavedDraft(page, scenario.draft);
	await page.getByRole('button', { name: 'Menu', exact: true }).click();
	await page.getByRole('button', { name: 'Settings', exact: true }).click();
	const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
	await settings.getByRole('button', { name: 'Review first', exact: true }).click();
	await settings.getByRole('button', { name: 'Close settings', exact: true }).click();
	await page.getByRole('button', { name: /^Open your field/ }).click();

	const sheet = page.locator('dialog.draft-sheet[open]');
	const source = fieldSlot(page, origin);
	await source.scrollIntoViewIfNeeded();
	const sourceBox = await source.boundingBox();
	const headerBox = await sheet.locator('.sheet-header').boundingBox();
	const scrollTop = await sheet.locator('.sheet-content').evaluate(element => element.scrollTop);
	await source.click();

	let review = sheet.locator('.card-review.raised-only');
	await expect(review.locator('[data-card-reader]')).toBeVisible();
	await expect(review.locator('[data-cardbox]')).toHaveAttribute('data-face', 'front');
	await expect(sheet.locator('.roster')).toBeVisible();
	await expect(sheet.locator('.move-controls')).toHaveCount(0);
	await expect(source).toHaveAttribute('aria-expanded', 'true');
	expect(await source.boundingBox()).toEqual(sourceBox);
	expect(await sheet.locator('.sheet-header').boundingBox()).toEqual(headerBox);
	expect(await sheet.locator('.sheet-content').evaluate(element => element.scrollTop)).toBe(scrollTop);
	await expect(review.getByRole('button', { name: 'Turn over', exact: true })).toBeFocused();
	await expect(review.getByRole('button', { name: 'Move card', exact: true })).toHaveCount(0);

	await page.keyboard.press('Escape');
	await expect(review).toHaveCount(0);
	await expect(source).toBeFocused();
	await expect(source).toHaveAttribute('aria-expanded', 'false');
	await expect(sheet.locator('.move-controls')).toHaveCount(0);

	await source.click();
	review = sheet.locator('.card-review.raised-only');
	await expect(review.locator('[data-cardbox]')).toHaveAttribute('data-face', 'front');
	await review.getByRole('button', { name: 'Turn over', exact: true }).click();
	await expect(review.getByRole('button', { name: 'Move card', exact: true })).toBeVisible();
	await review.getByRole('button', { name: 'Move card', exact: true }).click();
	await expect(review).toHaveCount(0);
	await expect(source).toBeFocused();
	await expect(sheet.getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();

	await fieldSlot(page, scenario.move.slot).click();
	await expect.poll(async () => (await savedDraft(page)).picks.find(pick => pick.seasonId === scenario.occupantSeasonId)?.slot).toBe(scenario.move.slot);
});
