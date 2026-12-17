<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fetchJson, loadManifest } from '#lib/game/data.ts';
	import type { Attribution } from '#lib/game/types.ts';
	import MediaCredits from '#lib/components/MediaCredits.svelte';
	import ReadingPage from '#lib/components/ReadingPage.svelte';

	let attribution = $state<Attribution | null>(null);
	let archiveUrl = $state('');
	let loading = $state(true);
	let error = $state('');
	let request = 0;

	async function loadAttribution(): Promise<void> {
		const current = ++request;
		loading = true;
		error = '';
		try {
			const manifest = await loadManifest();
			const loaded = await fetchJson<Attribution>(manifest.attributionUrl);
			if (current !== request) return;
			attribution = loaded;
			archiveUrl = manifest.archiveUrl;
		} catch {
			if (current !== request) return;
			error = 'The source notice and data download couldn’t load.';
		} finally {
			if (current === request) {
				// The notice expands above both fragments. Keep the target pinned only if the reader hasn't moved.
				const target = document.querySelector<HTMLElement>(':is(#image-credits, #name-filter):target');
				const pinned = target && Math.abs(target.getBoundingClientRect().top) < 1;
				loading = false;
				if (pinned) {
					await tick();
					target.scrollIntoView();
				}
			}
		}
	}

	onMount(() => {
		void loadAttribution();
		return () => { request++; };
	});
</script>

<svelte:head>
	<title>Data and image credits | 162-0</title>
	<meta name="description" content="Data source, licence and image provenance for 162-0." />
</svelte:head>

<ReadingPage title="Data and image credits" wide>
	{#snippet intro()}
		<p>Download the stats or look up a photo or logo.</p>
		<nav aria-label="Credit sections">
			<a href="#attribution">Game data</a>
			<a href="#name-filter">Board name filter</a>
			<a href="#image-credits">Image credits</a>
		</nav>
	{/snippet}

	<section id="attribution">
		<div>
			<h2>Game data</h2>
			<p>The download includes the source revision, credits and changes. The transformed data uses Creative Commons Attribution-ShareAlike 3.0.</p>

			<div class="attribution-panel" aria-busy={loading}>
				{#if loading}
					<div class="source-skeleton" aria-hidden="true"><span class="sk-line"></span><span class="sk-line" style:--sk-width="82%"></span><span class="sk-line" style:--sk-width="57%"></span></div>
					<p class="muted" role="status">Loading source notice…</p>
				{:else if error}
					<p class="error" role="alert">{error}</p>
					<button class="secondary" type="button" onclick={loadAttribution}>Retry source notice</button>
				{:else if attribution}
					<dl>
						<div><dt>Dataset</dt><dd>{attribution.title}</dd></div>
						<div><dt>Credit</dt><dd>{attribution.credit}</dd></div>
						<div><dt>Licence</dt><dd><a href={attribution.licenseUrl} rel="license">{attribution.license}</a></dd></div>
						<div><dt>Source revision</dt><dd><code>{attribution.sourceCommit}</code></dd></div>
						<div><dt>Changes</dt><dd>{attribution.changes}</dd></div>
					</dl>
					<div class="data-actions">
						<a class="button primary button-link" href={archiveUrl} download>Download transformed data</a>
						<a class="button secondary button-link" href={attribution.sourceUrl}>Open source dataset</a>
					</div>
					<details class="full-notice">
						<summary>Read the full source notice</summary>
						<pre>{attribution.fullNotice}</pre>
					</details>
				{/if}
			</div>
			<noscript>Enable JavaScript to load the source notice and data download.</noscript>
		</div>
	</section>

	<section id="name-filter">
		<div>
			<h2>Board name filter</h2>
			<p>We added terms to the English <a href="https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words">List of Dirty, Naughty, Obscene, and Otherwise Bad Words</a> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="license">Creative Commons Attribution 4.0</a>).</p>
		</div>
	</section>

	<section id="image-credits">
		<h2>Image credits and licences</h2>
		<MediaCredits />
	</section>
</ReadingPage>

<style>
	.attribution-panel { min-height: 10rem; margin-top: var(--space-4); }
	#image-credits h2 { margin-bottom: var(--space-3); }
	.source-skeleton { padding: var(--space-2) 0; line-height: 1.4; }
	.attribution-panel dl { display: grid; margin: var(--space-5) 0; }
	.attribution-panel dl div { display: grid; grid-template-columns: 8rem minmax(0, 1fr); gap: var(--space-4); padding: var(--space-3) 0; border-bottom: 1px solid var(--border); }
	dt { color: var(--muted); font-size: var(--text-xs); font-weight: 750; letter-spacing: .04em; text-transform: uppercase; }
	dd { min-width: 0; margin: 0; line-height: 1.5; overflow-wrap: anywhere; }
	code { font-size: .78rem; }
	.data-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin: var(--space-5) 0; }
	.button-link { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0 var(--space-4); text-decoration: none; }
	details { margin-top: var(--space-4); border-top: 1px solid var(--border); }
	summary { font-weight: 750; }
	.full-notice pre { max-height: 26rem; margin: var(--space-4) 0 0; padding: var(--space-4); overflow: auto; border-radius: var(--radius); background: var(--background); color: var(--muted); font: .72rem/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; }
	@media (max-width: 38rem) {
		.attribution-panel dl div { grid-template-columns: 1fr; gap: var(--space-1); }
		.data-actions { display: grid; }
	}
</style>
