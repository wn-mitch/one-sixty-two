<script lang="ts">
	import { loadEngine, simulateSeason } from '#lib/engine/browser.ts';
	import { refreshShop } from '#lib/cosmetics/store.svelte.ts';
	import { loadDraftProfiles, loadManifest, loadSimulation } from '#lib/game/data.ts';
	import { availableCandidates, commitPick, createDraft, legalSlots, rollDraft, selectHomeStadium } from '#lib/game/draft.ts';
	import { saveSeason } from '#lib/game/library.ts';
	import { newSeed } from '#lib/game/random.ts';
	import { prepareSeasonInput } from '#lib/game/season-input.ts';
	import { HITTER_SLOTS, type Slot } from '#lib/game/types.ts';
	import { loadRankings } from '#lib/rankings/client.ts';
	import { deviceDb } from '#lib/storage/db.ts';

	/** Development only: fills this device with finished seasons and tokens so the Shop, My teams and share images can be tried without playing. */
	let seasons = $state(3);
	let tokens = $state(300);
	let busy = $state(false);
	let log = $state<string[]>([]);

	async function seed(): Promise<void> {
		busy = true;
		log = [];
		try {
			const manifest = await loadManifest();
			const [rankings, simulation] = await Promise.all([loadRankings(manifest.dataVersion), loadSimulation(manifest), loadEngine()]);
			const { db } = await deviceDb();
			const hitters = HITTER_SLOTS as readonly Slot[];
			for (let index = 0; index < seasons; index++) {
				const seed = newSeed();
				let draft = selectHomeStadium(createDraft(manifest, seed), manifest, manifest.stadiums[seed % manifest.stadiums.length].ref.id);
				// Each roll takes its best card by WAR/162 in the role of the slot it can fill.
				while (draft.picks.length < 16) {
					draft = rollDraft(draft, manifest);
					let best: { seasonId: string; slot: Slot; war: number } | null = null;
					for (const candidate of availableCandidates(draft, manifest)) {
						const ranking = rankings.seasons[candidate.seasonId];
						for (const slot of legalSlots(draft, candidate, manifest)) {
							const war = (hitters.includes(slot) ? ranking?.battingWAR162 : ranking?.pitchingWAR162) ?? -99;
							if (!best || war > best.war) best = { seasonId: candidate.seasonId, slot, war };
						}
					}
					if (!best) throw new Error('A roll had no legal pick.');
					draft = commitPick(draft, manifest, best.seasonId, best.slot);
				}
				const profiles = await loadDraftProfiles(manifest, draft);
				const result = simulateSeason(prepareSeasonInput(draft, profiles, simulation));
				const notice = await saveSeason(db, draft, result, profiles, manifest);
				if (notice) throw new Error(notice);
				log = [...log, `Season ${index + 1}: ${result.wins}–${result.losses} (seed ${seed})`];
			}
			if (tokens > 0) {
				const stamp = new Date().toISOString();
				await db.run(Array.from({ length: tokens }, (_, index) => ({ sql: 'INSERT INTO shop_completions (key, completed_at, credit) VALUES (?, ?, 1)', bind: [`dev-seed:${stamp}:${index}`, stamp] })));
				log = [...log, `Added ${tokens} tokens.`];
			}
			await refreshShop();
		} catch (caught) {
			log = [...log, `Failed: ${caught instanceof Error ? caught.message : String(caught)}`];
		} finally { busy = false; }
	}
</script>

<svelte:head><title>Seed test data | 162-0</title><meta name="robots" content="noindex" /></svelte:head>

<main class="seed">
	<h1>Seed test data</h1>
	<p>Development only. Drafts and plays real seasons on this device, saves them to My teams, and adds tokens.</p>
	<label>Seasons <input type="number" min="0" max="20" bind:value={seasons} disabled={busy} /></label>
	<label>Tokens <input type="number" min="0" max="2000" bind:value={tokens} disabled={busy} /></label>
	<button class="primary" type="button" disabled={busy} onclick={seed}>{busy ? 'Seeding…' : 'Seed this device'}</button>
	<ul role="status">{#each log as line}<li>{line}</li>{/each}</ul>
	{#if log.length && !busy}<p><a href="/seasons">My teams</a> · <a href="/shop">Shop</a></p>{/if}
</main>

<style>
	.seed { display: grid; gap: var(--space-3); justify-items: start; max-width: 32rem; padding-block: var(--space-6); }
	label { display: flex; align-items: center; gap: var(--space-3); }
	input { width: 6rem; }
	ul { margin: 0; padding-left: 1.2rem; }
</style>
