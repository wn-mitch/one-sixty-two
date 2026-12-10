import { expect, test, type Locator, type Page } from '@playwright/test';
import { createDraft, legalSlots, rollContains, rollDraft, selectHomeStadium } from '../lib/game/draft.ts';
import { isJackpot, type Draft, type Manifest, type Profile, type Slot } from '../lib/game/types.ts';
import { selectLogo, selectPhoto } from '../lib/media/client.ts';
import { isHitter, mixGroups, rankGroups, type CandidateEntry, type RankingSort } from '../lib/components/candidate-ranking.ts';
import type { WarRankings } from '../lib/rankings/types.ts';
import {
	deviceDraft,
	rollProfiles,
	cardScenario,
	currentManifest,
	currentMedia,
	currentRankings,
	openSavedDraft,
	revealCandidate,
	type CardScenario
} from './draft-test-fixtures.ts';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
test.setTimeout(180000);

function groupsFor(
	draft: Draft,
	manifest: Manifest,
	profiles: Profile[],
	sort: RankingSort,
	rankings: WarRankings | null
) {
	const roll = draft.currentRoll!;
	const candidates = new Set(manifest.candidates
		.filter(candidate => rollContains(roll, candidate))
		.map(candidate => candidate.seasonId));
	const entries: CandidateEntry[] = profiles
		.filter(profile => candidates.has(profile.seasonId))
		.map(profile => ({ profile, slots: profile.eligibleSlots }));
	const bySeason = new Map(manifest.candidates.map(candidate => [candidate.seasonId, candidate]));
	const groups = rankGroups(entries, sort, rankings).filter(group => group.entries.some(entry => legalSlots(draft, bySeason.get(entry.profile.seasonId)!, manifest).length));
	return mixGroups(groups, sort, rankings, group => group.entries[0]).slice(0, 20).map(group => group.playerId);
}

async function visibleGroupIds(page: Page): Promise<string[]> {
	return page.locator('[data-candidate-group]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-candidate-group')!));
}

function draftSheet(page: Page): Locator {
	return page.locator('dialog.draft-sheet[open]');
}

async function selectNarrowCard(page: Page, scenario: CardScenario) {
	const group = await revealCandidate(page, scenario.candidate.playerId);
	await expect(group).toBeVisible();
	await group.getByRole('button', { name: /^Select / }).click();
	const sheet = draftSheet(page);
	await expect(sheet).toBeVisible();
	const selector = sheet.getByRole('combobox', { name: `Exact season for ${scenario.profile.displayName}`, exact: true });
	await selector.selectOption(scenario.candidate.seasonId);
	const card = group.locator(`.player-card[data-season-id="${scenario.candidate.seasonId}"]`);
	await expect(card).toBeVisible();
	const era = await card.locator('[data-card][data-face="front"]').first().getAttribute('data-card');
	expect(era).toMatch(/^(1950s|1960s|1970s|1980s|1990s|2000s|2010s|2020s)$/);
	return { card, selector, sheet, era: era! };
}

async function selectWideCard(page: Page, scenario: CardScenario) {
	const group = await revealCandidate(page, scenario.candidate.playerId);
	const selector = group.getByRole('combobox', { name: `Exact season for ${scenario.profile.displayName}`, exact: true });
	await expect(selector).toBeVisible();
	await selector.selectOption(scenario.candidate.seasonId);
	const card = group.locator(`.player-card[data-season-id="${scenario.candidate.seasonId}"]`);
	await expect(card).toBeVisible();
	const era = await card.locator('[data-card][data-face="front"]').first().getAttribute('data-card');
	expect(era).toMatch(/^(1950s|1960s|1970s|1980s|1990s|2000s|2010s|2020s)$/);
	return { card, era: era! };
}

async function openNarrowBack(sheet: Locator, era: string): Promise<void> {
	await sheet.getByRole('tab', { name: 'Card back', exact: true }).click();
	const back = sheet.locator('.card-review .back [data-card][data-face="back"]').first();
	await expect(back).toBeVisible();
	await expect(back).toHaveAttribute('data-card', era);
	await expect(sheet.locator('.inspection-back')).toHaveCount(0);
}

async function openWideBack(card: Locator, era: string): Promise<void> {
	await card.getByRole('button', { name: 'Turn over', exact: true }).click();
	await expect(card.locator('[data-cardbox]')).toHaveAttribute('data-face', 'back');
	const back = card.locator('.back [data-card][data-face="back"]').first();
	await expect(back).toBeVisible();
	await expect(back).toHaveAttribute('data-card', era);
	await expect(card.locator('.inspection-back')).toHaveCount(0);
}

async function openTextVersion(root: Locator): Promise<Locator> {
	await root.getByRole('button', { name: /^Show text version for / }).click();
	const text = root.locator('.inspection-back');
	await expect(text).toBeVisible();
	await expect(text).toHaveAccessibleName('Historical season text version');
	return text;
}


async function confirmNarrowPick(page: Page, scenario: CardScenario): Promise<Draft> {
	const sheet = draftSheet(page);
	await sheet.getByRole('tab', { name: 'Field', exact: true }).click();
	await sheet.locator(`[data-slot="${scenario.slot}"]`).click();
	await sheet.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.slot}$`) }).click();
	await expect(sheet).toHaveCount(0);
	return deviceDraft<Draft>(page);
}

test('keeps a changed exact season in the narrow designed-back sheet through ranking arrival, then drafts that season', async ({ page, request }) => {
	const [manifest, media] = await Promise.all([currentManifest(request), currentMedia(request)]);
	const scenario = await cardScenario(request, manifest, (candidate, profile) =>
		!!media.players[candidate.playerId]?.photos.length && profile.playerId === candidate.playerId
	);
	const changedProfile = scenario.profiles.find(profile => profile.playerId === scenario.profile.playerId
		&& profile.seasonId !== scenario.profile.seasonId
		&& manifest.candidates.some(candidate => candidate.seasonId === profile.seasonId && legalSlots(scenario.draft, candidate, manifest).length > 0));
	expect(changedProfile).toBeDefined();
	const changedCandidate = manifest.candidates.find(candidate => candidate.seasonId === changedProfile!.seasonId)!;
	const slot = legalSlots(scenario.draft, changedCandidate, manifest)[0];
	const changedScenario: CardScenario = { ...scenario, candidate: changedCandidate, profile: changedProfile!, slot };
	const photo = selectPhoto(media, changedProfile!.playerId, changedProfile!.year, changedProfile!.franchiseId);
	expect(photo).not.toBeNull();
	const gate = Promise.withResolvers<void>();
	await page.route('**/rankings/*/manifest.json', async route => {
		await gate.promise;
		await route.continue();
	});
	try {
		await openSavedDraft(page, scenario.draft);
		const { card, selector, sheet, era } = await selectNarrowCard(page, changedScenario);
		await sheet.locator(`[data-slot="${slot}"]`).click();
		await openNarrowBack(sheet, era);
		await openTextVersion(sheet);
		gate.resolve();
		await expect(page.getByText('Loading composite WAR/162')).toHaveCount(0);
		await expect(selector).toHaveValue(changedProfile!.seasonId);
		await expect(sheet.locator('.inspection-back')).toBeVisible();
		await expect(card).toHaveAttribute('data-season-id', changedProfile!.seasonId);

		const details = sheet.locator('.inspection-back');
		await expect(details.getByRole('heading', { name: 'Statistics source', exact: true })).toBeVisible();
		await expect(details.getByText('Credit', { exact: true }).first()).toBeVisible();
		await expect(details.getByText('Licence', { exact: true }).first()).toBeVisible();
		const hrefs = await details.getByRole('link').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).href));
		expect(hrefs).toEqual(expect.arrayContaining([photo!.sourceUrl, photo!.licenseUrl, manifest.attribution.sourceUrl]));
		const sourcesReachable = await sheet.locator('.card-review .back').evaluate(content => {
			content.scrollTop = content.scrollHeight;
			const bottom = content.lastElementChild?.getBoundingClientRect().bottom ?? Infinity;
			return bottom <= content.getBoundingClientRect().bottom + 1;
		});
		expect(sourcesReachable).toBe(true);
		await sheet.getByRole('button', { name: 'Show front', exact: true }).click();
		await sheet.getByRole('tab', { name: 'Field', exact: true }).click();
		await expect(sheet.locator('[role="tabpanel"][aria-labelledby$="-tab-field"]')).toBeVisible();
		await expect(sheet.locator('[role="tabpanel"][aria-labelledby$="-tab-back"]')).toBeHidden();
		await sheet.getByRole('tab', { name: 'Card back', exact: true }).click();
		await expect(sheet.locator('.inspection-back')).toBeVisible();
		await expect(details).toBeVisible();
		await expect(sheet.getByRole('button', { name: new RegExp(`^Draft .+ at ${slot}$`) })).toBeVisible();

		const saved = await confirmNarrowPick(page, changedScenario);
		expect(saved.picks.at(-1)?.seasonId).toBe(changedProfile!.seasonId);
		expect(saved.actions?.at(-1)).toEqual({ type: 'pick', seasonId: changedProfile!.seasonId, slot });
	} finally {
		gate.resolve();
	}
});

test('keeps a no-photo card draftable through the wide in-place flip when rankings fail and reduced motion is clean', async ({ page, request }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const [manifest, media] = await Promise.all([currentManifest(request), currentMedia(request)]);
	const scenario = await cardScenario(request, manifest, candidate =>
		!media.players[candidate.playerId]?.photos.length
	);
	await page.route('**/rankings/current.json', route => route.abort());
	await openSavedDraft(page, scenario.draft);
	const { card, era } = await selectWideCard(page, scenario);
	await expect(card.getByText('No verified photo', { exact: true })).toBeVisible();
	await expect(card.getByText('WAR/162 is unavailable.')).toBeAttached();
	await expect(card).toContainText(/WAR\/162.*Unavailable/i);
	await expect(card.getByRole('button', { name: `Select ${scenario.profile.year} ${scenario.profile.displayName}`, exact: true })).toBeVisible();
	await openWideBack(card, era);
	await expect(card.locator('[data-flip]')).toHaveCSS('transform', 'none');
	await expect(card.locator('.back')).toHaveCSS('transform', 'none');
	await openTextVersion(card);
	// Wide screens show both faces side by side, so Escape puts the card down instead of a turn button.
	await page.keyboard.press('Escape');
	await expect(page.locator('[data-card-reader]:popover-open')).toHaveCount(0);
	await card.getByRole('button', { name: `Select ${scenario.profile.year} ${scenario.profile.displayName}`, exact: true }).click();
	const field = page.locator('.field-panel');
	await field.locator(`[data-slot="${scenario.slot}"]`).click();
	await field.getByRole('button', { name: new RegExp(`^Draft .+ at ${scenario.slot}$`) }).click();
	const saved = await deviceDraft<Draft>(page);
	expect(saved.picks.at(-1)?.seasonId).toBe(scenario.candidate.seasonId);
});

test('keeps an inspectable card draftable when the optional media index fails', async ({ page, request }) => {
	const manifest = await currentManifest(request);
	const scenario = await cardScenario(request, manifest, () => true);
	await page.route('**/media/current.json', route => route.abort());
	await openSavedDraft(page, scenario.draft);
	const { card, sheet, era } = await selectNarrowCard(page, scenario);
	await expect(card.getByRole('img', { name: 'Photo source unavailable', exact: true })).toBeVisible();
	await openNarrowBack(sheet, era);
	const details = await openTextVersion(sheet);
	await expect(details).toContainText(/photo source unavailable/i);
	const saved = await confirmNarrowPick(page, scenario);
	expect(saved.picks.at(-1)?.seasonId).toBe(scenario.candidate.seasonId);
});

test('an image load failure preserves the chosen exact season and draft action', async ({ page, request }) => {
	const [manifest, media] = await Promise.all([currentManifest(request), currentMedia(request)]);
	const scenario = await cardScenario(request, manifest, candidate =>
		!!media.players[candidate.playerId]?.photos.length
	);
	const photo = selectPhoto(media, scenario.candidate.playerId, scenario.profile.year, scenario.profile.franchiseId);
	expect(photo).not.toBeNull();
	const logo = selectLogo(media, scenario.profile.franchiseId, scenario.profile.year);
	expect(logo).not.toBeNull();
	await page.route(`**${logo!.asset.url}`, route => route.abort());
	await page.route(`**${photo!.url}`, route => route.abort());
	await openSavedDraft(page, scenario.draft);
	const { card } = await selectNarrowCard(page, scenario);
	await expect(card.getByText('Photo unavailable', { exact: true })).toBeVisible();
	await expect(card.getByRole('img', { name: /^Team mark image unavailable:/ })).toBeVisible();
	const saved = await confirmNarrowPick(page, scenario);
	expect(saved.picks.at(-1)?.seasonId).toBe(scenario.candidate.seasonId);
	expect(saved.actions?.at(-1)).toEqual({ type: 'pick', seasonId: scenario.candidate.seasonId, slot: scenario.slot });
});

test('keeps the two-way finish and both readable stat families through ordinary roster inspection and sheet transfer', async ({ page, request }) => {
	const [manifest, rankings] = await Promise.all([currentManifest(request), currentRankings(request)]);
	const scenario = await cardScenario(request, manifest, (candidate, profile) => {
		const ranking = rankings.seasons[candidate.seasonId];
		if (typeof ranking?.battingWAR162 !== 'number' || typeof ranking.pitchingWAR162 !== 'number') return false;
		const battingTier = ranking.battingWAR162 >= 6 ? 'gem' : ranking.battingWAR162 >= 4 ? 'emboss' : ranking.battingWAR162 >= 2 ? 'foil' : 'base';
		const pitchingTier = ranking.pitchingWAR162 >= 6 ? 'gem' : ranking.pitchingWAR162 >= 4 ? 'emboss' : ranking.pitchingWAR162 >= 2 ? 'foil' : 'base';
		return !!profile.batting && !!profile.pitching
			&& candidate.eligibleSlots.some(isHitter) && pitchingTier !== battingTier;
	});
	const hitterSlot = legalSlots(scenario.draft, scenario.candidate, manifest)
		.find(isHitter);
	expect(hitterSlot).toBeDefined();
	const hitterScenario: CardScenario = { ...scenario, slot: hitterSlot! };
	const ranking = rankings.seasons[scenario.candidate.seasonId];
	await openSavedDraft(page, scenario.draft);
	const { card } = await selectNarrowCard(page, hitterScenario);
	await expect(page.getByText('Loading composite WAR/162')).toHaveCount(0);
	await expect(card.locator('[data-layer="stat.primary.label"]')).toContainText('BAT WAR/162');
	await expect(card.locator('[data-layer="stat.primary.value"]')).toHaveText(ranking.battingWAR162!.toFixed(2));
	// A two-way card takes the finish of its stronger role, whichever slot it fills.
	const top = Math.max(ranking.battingWAR162!, ranking.pitchingWAR162!);
	const expectedFinish = top >= 6 ? 'gem' : top >= 4 ? 'emboss' : top >= 2 ? 'foil' : 'base';
	await expect(card.locator('[data-card][data-face="front"]').first()).toHaveAttribute('data-finish', expectedFinish);
	const saved = await confirmNarrowPick(page, hitterScenario);
	expect(saved.picks.at(-1)?.seasonId).toBe(scenario.candidate.seasonId);

	await page.setViewportSize({ width: 1280, height: 900 });
	const field = page.locator('.field-panel');
	const roster = field.locator(`.roster-item[data-season-id="${scenario.candidate.seasonId}"]`);
	await expect(roster).toHaveAttribute('data-card-finish', expectedFinish);
	const era = await roster.getAttribute('data-card-era');
	expect(era).not.toBeNull();
	await field.locator(`[data-slot="${hitterSlot}"]`).click();
	await roster.click();
	const review = field.locator('.card-review.raised-only');
	await expect(review.locator('[data-cardbox]')).toHaveAttribute('data-face', 'front');
	await expect(review.getByRole('button', { name: 'Turn over', exact: true })).toBeFocused();
	await review.getByRole('button', { name: 'Turn over', exact: true }).click();
	await expect(review.locator('[data-cardbox]')).toHaveAttribute('data-face', 'back');
	const designedBack = review.locator('.back [data-card][data-face="back"]').first();
	await expect(designedBack).toBeVisible();
	await expect(designedBack).toHaveAttribute('data-card', era!);
	await expect(review.locator('.inspection-back')).toHaveCount(0);
	let text = await openTextVersion(review);
	await expect(text.getByRole('heading', { name: 'Batting', exact: true })).toBeVisible();
	await expect(text.getByRole('heading', { name: 'Pitching', exact: true })).toBeVisible();

	await page.setViewportSize({ width: 390, height: 844 });
	await expect(field).toHaveCount(0);
	const sheet = draftSheet(page);
	await expect(sheet).toBeVisible();
	text = sheet.locator('.card-review .back .inspection-back');
	await expect(text).toBeVisible();
	await expect(sheet.getByRole('button', { name: 'Text version', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await expect(text.locator('[data-layer="name.full"]')).toContainText(scenario.profile.displayName);
	await expect(text.locator('[data-layer="season.line"]')).toContainText(String(scenario.profile.year));
	await expect(text.getByRole('heading', { name: 'Batting', exact: true })).toBeVisible();
	await expect(text.getByRole('heading', { name: 'Pitching', exact: true })).toBeVisible();
	await sheet.getByRole('button', { name: 'Show front', exact: true }).click();
	await expect(sheet.locator('.card-review.raised-only')).toHaveCount(0);
	await expect(sheet.getByRole('button', { name: 'Cancel move', exact: true })).toBeVisible();
	await sheet.getByRole('button', { name: 'Cancel move', exact: true }).click();
});

test('keeps default-season ranking when a lower-ranked exact season is chosen', async ({ page, request }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const [manifest, rankings] = await Promise.all([currentManifest(request), currentRankings(request)]);
	// A franchise roll, so players can have several exact seasons; a jackpot deals one per player.
	const rolled = (seed: number) => rollDraft(selectHomeStadium(createDraft(manifest, seed), manifest, manifest.stadiums[0].ref.id), manifest);
	let seed = 13;
	while (isJackpot(rolled(seed).currentRoll!)) seed++;
	const draft = rolled(seed);
	// Only seasons the roll deals appear as exact-season choices; a jackpot's chunks hold others too.
	const dealt = new Set(manifest.candidates.filter(candidate => rollContains(draft.currentRoll!, candidate)).map(candidate => candidate.seasonId));
	const profiles = (await rollProfiles(request, manifest, draft.currentRoll!)).filter(profile => dealt.has(profile.seasonId));
	const bySeason = new Map(profiles.map(profile => [profile.seasonId, profile]));
	await openSavedDraft(page, draft);
	await expect(page.locator('.ranking-loading')).toHaveCount(0);
	// Hitters and pitchers share one ranked list; a season with batting WAR/162 ranks as a hitter.
	const playerCards = page.getByRole('region', { name: 'Players', exact: true }).locator('.player-card');
	const ranked = async () => (await playerCards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-season-id')!)))
		.map(id => ({ id, pitcher: typeof rankings.seasons[id]?.battingWAR162 !== 'number' }));
	const initial = await ranked();
	const defaultWars = initial.map(card => rankings.seasons[card.id][card.pitcher ? 'pitchingWAR162' : 'battingWAR162']!);
	expect(defaultWars).toEqual([...defaultWars].sort((a, b) => b - a));
	const playerOrder = initial.map(card => bySeason.get(card.id)!.playerId);
	const shown = (await ranked()).filter(card => !card.pitcher).map(card => card.id);
	const current = shown.map(id => bySeason.get(id)!).find(profile => profiles.some(other =>
		other.playerId === profile.playerId && other.seasonId !== profile.seasonId &&
		typeof rankings.seasons[other.seasonId]?.battingWAR162 === 'number' &&
		rankings.seasons[other.seasonId].battingWAR162! < rankings.seasons[profile.seasonId].battingWAR162!));
	expect(current).toBeDefined();
	const alternate = profiles.find(profile => profile.playerId === current!.playerId &&
		typeof rankings.seasons[profile.seasonId]?.battingWAR162 === 'number' &&
		rankings.seasons[profile.seasonId].battingWAR162! < rankings.seasons[current!.seasonId].battingWAR162!)!;
	await page.getByRole('combobox', { name: `Exact season for ${current!.displayName}`, exact: true }).selectOption(alternate.seasonId);
	await expect.poll(async () => (await ranked()).slice(0, playerOrder.length).map(card => bySeason.get(card.id)!.playerId)).toEqual(playerOrder);
	await expect((await revealCandidate(page, current!.playerId)).locator('.player-card')).toHaveAttribute('data-season-id', alternate.seasonId);
	const saved = await deviceDraft<Draft>(page);
	expect(saved.picks).toEqual(draft.picks);
	expect(saved.actions).toEqual(draft.actions);
});

test('fits complete candidate names after phone and desktop resizing with reduced motion', async ({ page, request }) => {
	const manifest = await currentManifest(request);
	await openSavedDraft(page, rollDraft(selectHomeStadium(createDraft(manifest, 13), manifest, manifest.stadiums[0].ref.id), manifest));
	await page.locator('.candidate-card').first().scrollIntoViewIfNeeded();
	await expect(page.locator('.candidates [data-surface="name"][data-fit]').first()).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	for (const width of [374, 320, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		await expect.poll(() => page.locator('.candidates [data-surface="name"][data-fit]').evaluateAll(nodes =>
			nodes.filter(node => !node.closest('[inert]')).map(node => {
				const element = node as HTMLElement;
				const range = document.createRange();
				range.selectNodeContents(element);
				const text = range.getBoundingClientRect();
				const box = element.getBoundingClientRect();
				const card = element.closest('[data-card]') as HTMLElement;
				const maxHeight = Number(element.dataset.maxH) * card.clientWidth / 100;
				return {
					overflow: element.dataset.overflow,
					fitsWidth: text.width <= box.width + 1,
					fitsHeight: element.scrollHeight <= maxHeight + .5
				};
			}).filter(result => result.overflow || !result.fitsWidth || !result.fitsHeight)
		)).toEqual([]);
	}
});

test.describe('normal card motion', () => {
	test.use({ reducedMotion: 'no-preference' });

	test('drifts at rest, ignores touch steering, and returns the reordered grid to clean styles', async ({ page, request }) => {
		const [manifest, rankings] = await Promise.all([currentManifest(request), currentRankings(request)]);
		const scenario = await cardScenario(request, manifest, () => true);
		await openSavedDraft(page, scenario.draft);
		await expect(page.getByText('Loading composite WAR/162')).toHaveCount(0);
		expect(groupsFor(scenario.draft, manifest, scenario.profiles, 'war', rankings)).not.toEqual(groupsFor(scenario.draft, manifest, scenario.profiles, 'metrics', rankings));
		const art = page.locator('.art-trigger').first();
		await art.scrollIntoViewIfNeeded();
		const surface = art.locator('[data-card][data-face="front"]');
		// The card turns once about its center; the transform carries that single angle.
		const tiltAngle = () => surface.evaluate(node => Number((node as HTMLElement).style.transform.match(/rotate3d\([^)]*,\s*(-?[\d.]+)deg\)/)?.[1] ?? 0));
		// Park the real cursor off the cards so only the dispatched events below steer the tilt.
		await page.mouse.move(1, 1);
		const resting = await surface.evaluate(node => (node as HTMLElement).style.transform);
		await expect.poll(() => surface.evaluate(node => (node as HTMLElement).style.transform)).not.toBe(resting);
		// Focus fades the drift out over about a second, and the drifting card passes level on the way, so a
		// single low reading is not rest; require the largest angle across a dozen frames to stay low.
		const steadyTilt = () => surface.evaluate(async node => {
			let largest = 0;
			for (let frame = 0; frame < 12; frame++) {
				await new Promise(requestAnimationFrame);
				largest = Math.max(largest, Math.abs(Number((node as HTMLElement).style.transform.match(/rotate3d\([^)]*,\s*(-?[\d.]+)deg\)/)?.[1] ?? 0)));
			}
			return largest;
		});
		await art.focus();
		await expect.poll(steadyTilt).toBeLessThan(.5);
		await art.dispatchEvent('pointermove', { pointerType: 'touch', clientX: 1, clientY: 1 });
		expect(await tiltAngle()).toBeLessThan(.5);
		const bounds = await art.boundingBox();
		expect(bounds).not.toBeNull();
		await art.dispatchEvent('pointermove', { pointerType: 'mouse', clientX: bounds!.x + bounds!.width, clientY: bounds!.y });
		await expect.poll(tiltAngle).toBeGreaterThan(6);
		// A corner combines both axes, so it reaches the edge maximum times √2.
		expect(await tiltAngle()).toBeLessThanOrEqual(7.5 * Math.SQRT2 + .01);
		await art.dispatchEvent('pointerleave', { pointerType: 'mouse' });
		await expect.poll(tiltAngle).toBeLessThan(.5);

		await page.evaluate(() => {
			const root = document.querySelector('.candidates')!;
			(window as Window & { cardGridMoved?: boolean }).cardGridMoved = false;
			const observer = new MutationObserver(records => {
				if (records.some(record => record.target instanceof HTMLElement && record.target.matches('[data-candidate-group]') && record.target.style.transform)) {
					observer.disconnect();
					(window as Window & { cardGridMoved?: boolean }).cardGridMoved = true;
				}
			});
			observer.observe(root, { subtree: true, attributes: true, attributeFilter: ['style'] });
		});
		await page.getByRole('group', { name: 'Sort by' }).getByRole('button', { name: 'OPS / ERA' }).click();
		await expect.poll(() => page.evaluate(() => (window as Window & { cardGridMoved?: boolean }).cardGridMoved)).toBe(true);
		await expect.poll(() => page.locator('[data-candidate-group]').evaluateAll(nodes => nodes.every(node => {
			const style = (node as HTMLElement).style;
			return !style.transform && !style.opacity;
		}))).toBe(true);
		expect(await page.locator('body > [aria-hidden="true"][inert], [data-motion-layer] > *').count()).toBe(0);
		expect(await visibleGroupIds(page)).toEqual(groupsFor(scenario.draft, manifest, scenario.profiles, 'metrics', rankings));
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expect.poll(() => surface.evaluate(node => (node as HTMLElement).style.transform)).toBe('');
	});
	test.describe('on a phone', () => {
		test.use({ hasTouch: true, isMobile: true });

		test('leans cards with the motion sensor and settles them when the phone returns to neutral', async ({ page, request }) => {
			const manifest = await currentManifest(request);
			const scenario = await cardScenario(request, manifest, () => true);
			// With sensor permission Chromium grants motion access without a prompt, and the override feeds real orientation events.
			const sensor = await page.context().newCDPSession(page);
			// A phone reports continuously; the override fires only when the reading changes by its 0.1° resolution, so stream alternating readings.
			const hold = async (beta: number, gamma: number) => {
				for (let index = 0; index < 12; index += 1) {
					await sensor.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta, gamma: gamma + (index % 2) * 0.1 });
					await page.waitForTimeout(30);
				}
			};
			await page.context().grantPermissions(['accelerometer', 'gyroscope', 'magnetometer']);
			await hold(40, 0);
			await openSavedDraft(page, scenario.draft);
			const art = page.locator('.art-trigger').first();
			await art.scrollIntoViewIfNeeded();
			const surface = art.locator('[data-card][data-face="front"]');
			const tiltAngle = () => surface.evaluate(node => Number((node as HTMLElement).style.transform.match(/rotate3d\([^)]*,\s*(-?[\d.]+)deg\)/)?.[1] ?? 0));
			await hold(40, 0);
			await expect.poll(tiltAngle).toBeLessThan(.5);
			// Dipping the right edge a full range away leans the card like a pointer at its right edge.
			await hold(40, 18);
			await expect.poll(tiltAngle).toBeGreaterThan(4);
			// Back at the starting pose the card nearly rests; the neutral has followed the lean a little.
			await hold(40, 0);
			await expect.poll(tiltAngle).toBeLessThan(1.5);
		});
	});
});
