<script lang="ts">
	import { onMount } from 'svelte';
	import { loadMedia } from '#lib/media/client.ts';
	import type { MediaManifest } from '#lib/media/types.ts';
	import ShareArtwork from '#lib/share/ShareArtwork.svelte';
	import { createShareRenderModel } from '#lib/share/model.ts';
	import { NAMEPLATE_FINISHES, resolveShareStyle, SHARE_PLATE_PREFIX, SHARE_PLATES, THEME_FRANCHISES, THEME_PREFIX, type NameplateFinish } from '#lib/share/style.ts';
	import type { ShareFormat } from '#lib/share/types.ts';
	import { SHARE_ERAS, type ShareEra, type ShareTier } from '#lib/share/era.ts';
	import { getExampleSeason, type ExampleSeason } from './season-fixtures.ts';

	/** Every share plate in one team theme and nameplate finish, at the published layout's proportions. */
	let { format = 'fan', theme = 'ATL', finish = 'gold', era }: { format?: ShareFormat; theme?: string; finish?: NameplateFinish; era?: ShareEra } = $props();
	let season = $state.raw<ExampleSeason | null>(null);
	let media = $state.raw<MediaManifest | null>(null);
	let error = $state('');
	let selectedTheme = $state('');
	let selectedFinish = $state<NameplateFinish | ''>('');
	let selectedFormat = $state<ShareFormat>('fan');
	let selectedBrags = $state(2);
	let selectedEra = $state<ShareEra>('1970s');
	const BRAGS = [{ label: '#1 Ball Knower', detail: 'Nov 2026' }, { label: '162-0 Club' }];
	$effect.pre(() => { selectedTheme = theme; selectedFinish = finish; selectedFormat = format; if (era) selectedEra = era; });

	onMount(() => {
		void Promise.all([getExampleSeason(), loadMedia()]).then(([value, loaded]) => {
			season = value;
			// Fixture clubs are synthetic; every theme club borrows the fixture's one illustrative mark.
			const mark = Object.values(loaded.teams).find(team => team.logo)?.logo ?? null;
			media = { ...loaded, teams: { ...loaded.teams, ...Object.fromEntries(THEME_FRANCHISES.map(([id, name, color]) => [id, { name, color, logo: mark, historical: [] }])) } };
		})
			.catch(reason => { error = reason instanceof Error ? reason.message : 'The example season could not be prepared.'; });
	});

	const TIERS = $derived([{ id: 'foil', name: `${selectedEra} · Silver foil` }, { id: 'emboss', name: `${selectedEra} · Gold emboss` }, { id: 'gem', name: `${selectedEra} · Gem holo` }]);
	const variants = $derived<{ id: string | null; name: string }[]>(era ? [...TIERS] : [{ id: null, name: 'Theme only' }, ...SHARE_PLATES.map(plate => ({ id: `${SHARE_PLATE_PREFIX}${plate.id}`, name: plate.name }))]);
	function model(variant: string | null) {
		const choice = { theme: selectedTheme ? `${THEME_PREFIX}${selectedTheme}` : null, plate: era ? null : variant, nameplate: selectedFinish || null };
		const resolved = resolveShareStyle(choice, 'thealpacalypse', media) ?? { theme: null, plate: null, nameplate: null };
		const style = era ? { ...resolved, era: selectedEra, tier: variant as ShareTier, brags: BRAGS.slice(0, selectedBrags) } : resolved;
		return createShareRenderModel({ ...season!, media, style });
	}
</script>

<div class="workshop">
	<div class="controls">
		<label>Theme <select bind:value={selectedTheme}><option value="">Stock</option>{#each THEME_FRANCHISES as [id, name]}<option value={id}>{name}</option>{/each}</select></label>
		<label>Nameplate <select bind:value={selectedFinish}><option value="">None</option>{#each NAMEPLATE_FINISHES as entry}<option value={entry.id}>{entry.name}</option>{/each}</select></label>
		{#if era}<label>Era <select bind:value={selectedEra}>{#each SHARE_ERAS as id}<option value={id}>{id}</option>{/each}</select></label>{/if}
		{#if era}<label>Brags <select bind:value={selectedBrags}><option value={0}>None</option><option value={1}>One</option><option value={2}>Two</option></select></label>{/if}
		{#if !era}<label>Layout <select bind:value={selectedFormat}><option value="fan">Cards</option><option value="field">Field</option></select></label>{/if}
	</div>
	{#if error}<p role="alert">{error}</p>
	{:else if season}
		<div class="grid">
			{#each variants as variant (variant.id)}
				<figure data-share-variant={variant.id ?? 'theme'}><div class="clip"><div class="frame"><ShareArtwork model={model(variant.id)} format={era ? 'fan' : selectedFormat} /></div></div><figcaption>{variant.name}</figcaption></figure>
			{/each}
		</div>
	{:else}<p>Preparing the example season…</p>{/if}
</div>

<style>
	.workshop { display:grid; gap:1rem; padding:1rem; }
	.controls { display:flex; flex-wrap:wrap; gap:1rem; }
	.grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(340px, 1fr)); gap:1.5rem; }
	figure { margin:0; }
	.clip { width:340px; height:calc(1920px * 340 / 1080); overflow:hidden; }
	.frame { width:1080px; transform:scale(calc(340 / 1080)); transform-origin:0 0; }
	figcaption { margin-top:.5rem; font-weight:700; }
</style>
