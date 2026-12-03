<script lang="ts">
	import { onMount } from 'svelte';
	import ScreenLoading from '#lib/components/ScreenLoading.svelte';
	import FinishShop from '#lib/components/FinishShop.svelte';
	import ShareStyleShop from '#lib/components/ShareStyleShop.svelte';
	import TokenAmount from '#lib/components/TokenAmount.svelte';
	import SupportOffers from '#lib/components/SupportOffers.svelte';
	import { supportAvailable } from '#lib/cosmetics/support.ts';
	import type { CardViewModel } from '#lib/cards/view-model.ts';
	import { loadManifest } from '#lib/game/data.ts';
	import { dailyDate } from '#lib/game/daily.ts';
	import { loadMonthly, monthOf, type MonthlyHonour } from '#lib/game/monthly.ts';
	import { deviceToken } from '#lib/game/standings.ts';
	import type { Manifest } from '#lib/game/types.ts';
	import { loadMedia } from '#lib/media/client.ts';
	import type { MediaManifest } from '#lib/media/types.ts';
	import { loadRankings } from '#lib/rankings/client.ts';
	import type { WarRankings } from '#lib/rankings/types.ts';
	import { appSettings } from '#lib/game/settings.svelte.ts';
	import { deviceDb } from '#lib/storage/db.ts';
	import { COSMETICS, finishName, type CustomTier } from '#lib/cosmetics/catalogue.ts';
	import { readShop, unlockCosmetic } from '#lib/cosmetics/ledger.ts';
	import { refreshShop, shopState } from '#lib/cosmetics/store.svelte.ts';
	import { previewCards, previewShareModel } from '#lib/cosmetics/previews.ts';
	import type { ShareRenderModel } from '#lib/share/types.ts';
	import { toasts } from '#lib/toast.svelte.ts';

	let tier = $state<CustomTier>('foil');
	let data = $state.raw<{ manifest: Manifest; rankings: WarRankings; media: MediaManifest | null } | null>(null);
	let cards = $state.raw<CardViewModel[]>([]);
	let shareModel = $state.raw<Omit<ShareRenderModel, 'style'> | null>(null);
	let loading = $state(true);
	let initialLoading = $state(true);
	let busy = $state(false);
	let error = $state('');
	let mediaNotice = $state('');
	let revision = $state(0);
	let live = true;
	let support = $state(false);
	let honours = $state.raw<MonthlyHonour[] | null>(null);

	async function load(): Promise<void> {
		loading = true;
		initialLoading = true;
		error = '';
		try {
			const shopReady = refreshShop();
			const manifest = await loadManifest();
			const [rankings, media] = await Promise.all([
				loadRankings(manifest.dataVersion),
				loadMedia().catch(() => null),
				shopReady
			]);
			if (!live) return;
			mediaNotice = media ? '' : 'Player photos couldn’t load right now. You can still preview finishes, or reload to try again.';
			data = { manifest, rankings, media };
			// The share preview is a nicety: without it the category still sells and applies styles.
			void previewShareModel(manifest, rankings, media).then(value => { if (live) shareModel = value; }).catch(() => {});
		} catch (caught) {
			if (!live) return;
			error = caught instanceof Error ? caught.message : 'Preview cards could not be loaded.';
			loading = false;
			initialLoading = false;
		}
	}

	$effect(() => {
		const current = data;
		const selectedTier = tier;
		void revision;
		if (!current) return;
		let cancelled = false;
		loading = true;
		error = '';
		previewCards(selectedTier, current.manifest, current.rankings, current.media, current.media ? 'ready' : 'unavailable')
			.then(value => { if (!cancelled) cards = value; })
			.catch(caught => { if (!cancelled) error = caught instanceof Error ? caught.message : 'The preview could not be loaded.'; })
			.finally(() => {
				if (cancelled) return;
				loading = false;
				initialLoading = false;
			});
		return () => { cancelled = true; };
	});


	async function unlock(id: string): Promise<void> {
		if (busy) return;
		busy = true;
		try {
			const { db } = await deviceDb();
			await unlockCosmetic(db, id);
			shopState.snapshot = await readShop(db);
			const item = COSMETICS.find(entry => entry.id === id);
			toasts.show(`${item ? finishName(item) : 'Finish'} unlocked for Card factory.`, { id: 'shop' });
		} catch (caught) {
			toasts.show(caught instanceof Error ? caught.message : 'The finish was not saved. Please retry.', { id: 'shop', tone: 'error' });
		} finally { busy = false; }
	}
	const balance = $derived(shopState.snapshot?.balance ?? null);
	const retry = () => { if (data) revision++; else void load(); };

	onMount(() => {
		support = supportAvailable();
		void load();
		// Honours come from the monthly board; offline, the share images keep the saved one.
		void deviceDb().then(({ db }) => deviceToken(db)).then(token => loadMonthly(monthOf(dailyDate()), location.origin, token))
			.then(view => { if (live) honours = view.honours; }, () => { if (live) honours = []; });
		return () => { live = false; };
	});
</script>

<svelte:head>
	<title>Shop | 162-0</title>
	<meta name="description" content="Unlock cosmetic card finishes with tokens earned by completing seasons. Finishes change how cards look, never their statistics." />
	<link rel="canonical" href="https://162-0.dev/shop" />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://162-0.dev/shop" />
	<meta property="og:title" content="Shop | 162-0" />
	<meta property="og:description" content="Earn a token for each completed season. Choose foil finishes and Gem holo patterns for your cards." />
</svelte:head>
<ScreenLoading active={initialLoading} label="Loading the shop…" />

<main class="shop-page" class:content-ready={!initialLoading} class:motion-enabled={appSettings.effectiveEnabled}>
	<header class="shop-intro">
		<h1>Shop</h1>
		<div class="shop-tools">
			<a class="button secondary factory-link" href="/factory">Card factory</a>
			<div class="wallet">
				<p class="balance" aria-live="polite"><TokenAmount amount={balance} /></p>
				{#if balance === 0}<a class="earn" href="/">Play to earn</a>{/if}
			</div>
		</div>
	</header>
	{#if shopState.notice}<div class="storage-notice"><p class="notice" role="status">{shopState.notice}</p><button type="button" onclick={() => void refreshShop()}>Retry storage</button></div>{/if}
	{#if !initialLoading}
		<FinishShop bind:tier snapshot={shopState.snapshot} {cards} {loading} {error} {busy} onRetry={retry} onUnlock={unlock}>
			{#snippet share()}<ShareStyleShop snapshot={shopState.snapshot} model={shareModel} media={data?.media ?? null} {honours} />{/snippet}
		</FinishShop>
	{/if}
	{#if mediaNotice}<p class="muted" role="status">{mediaNotice}</p>{/if}
	{#if support}<SupportOffers />{/if}
	<details class="earning">
		<summary>How tokens &amp; unlocks work</summary>
		<p>Finish any season to earn 1 token (your first earns 2, and the daily earns 2). Replays and head-to-head series don’t earn tokens.</p>
		<p>Share image styles cost more: a team theme is 10 tokens, the nameplate 5 and an era look 15. Silver (10), Gold (40) and Gem (80) finishes each need the one before, and work on the standard image and every era look you own. They change only the images your own seasons share.</p>
		<p>Each finish or colorway costs 1 token to unlock. Once unlocked, head to <strong>Card factory</strong> to apply it to any decade’s cards. Foil unlocks work on Silver and Gold cards; colorways work on any Gem holo.</p>
		<p>Everything in the Shop is cosmetic only — finishes never affect stats or game results. Unlocks and earned tokens stay on this device{#if support}; purchased tokens sync with the App Store{/if}.</p>
	</details>
</main>

<style>
	.shop-page { display: grid; gap: var(--space-5); width: min(100%, 84rem); min-width: 0; padding-block: var(--space-5) var(--space-8); }
	.shop-page.motion-enabled { opacity: 0; transform: translateY(.5rem); }
	.shop-page.motion-enabled.content-ready { opacity: 1; transform: none; transition: opacity 280ms ease-out, transform 280ms ease-out; }
	.shop-intro { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); padding-right: var(--clear-top-right, 0px); }
	.shop-tools { display: flex; align-items: center; gap: var(--space-6); }
	.factory-link { font-size: var(--text-sm); }
	.wallet { display: grid; justify-items: end; gap: var(--space-1); }
	.earn { font-size: var(--text-xs); }
	h1 { margin: 0; font-size: var(--text-2xl); }
	.balance { margin: 0; color: var(--text); font-size: var(--text-xl); }
	.storage-notice { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3); }
	.storage-notice p { margin: 0; }
	.earning { margin-top: var(--space-4); border-top: 1px solid var(--border); color: var(--muted); }
	.earning summary { color: var(--text); }
	.earning p { font-size: var(--text-sm); }
	@media (max-width: 29rem) { .shop-tools { gap: var(--space-3); } }
	@media (min-width: 48rem) { h1 { font-size: var(--text-3xl); } }
</style>
