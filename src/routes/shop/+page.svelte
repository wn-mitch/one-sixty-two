<script lang="ts">
	import { onMount } from 'svelte';
	import ScreenLoading from '#lib/components/ScreenLoading.svelte';
	import FinishShop from '#lib/components/FinishShop.svelte';
	import ShareStyleShop from '#lib/components/ShareStyleShop.svelte';
	import SupportOffers from '#lib/components/SupportOffers.svelte';
	import { supportAvailable } from '#lib/cosmetics/support.ts';
	import type { CardViewModel } from '#lib/cards/view-model.ts';
	import { loadManifest } from '#lib/game/data.ts';
	import { dailyDate } from '#lib/game/daily.ts';
	import { loadMonthly, monthOf, type MonthlyHonour } from '#lib/game/monthly.ts';
	import { deviceToken, syncBoardTeam } from '#lib/game/standings.ts';
	import type { Manifest } from '#lib/game/types.ts';
	import { loadMedia } from '#lib/media/client.ts';
	import type { MediaManifest } from '#lib/media/types.ts';
	import { loadRankings } from '#lib/rankings/client.ts';
	import type { WarRankings } from '#lib/rankings/types.ts';
	import ShopPage from '#lib/components/ShopPage.svelte';
	import { appSettings } from '#lib/game/settings.svelte.ts';
	import type { ShareStyleChoice } from '#lib/share/style.ts';
	import { deviceDb } from '#lib/storage/db.ts';
	import { COSMETICS, finishName, type CustomTier } from '#lib/cosmetics/catalogue.ts';
	import { readShop, setShareStyle, unlockCosmetic } from '#lib/cosmetics/ledger.ts';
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

	async function applyStyle(choice: ShareStyleChoice): Promise<void> {
		const { db } = await deviceDb();
		await setShareStyle(db, choice);
		void syncBoardTeam(db, choice.theme, location.origin);
		shopState.snapshot = await readShop(db);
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

<ShopPage {balance} pending={initialLoading && appSettings.effectiveEnabled} notice={shopState.notice} onRefresh={refreshShop} {support}>
	{#if !initialLoading}
		<FinishShop bind:tier snapshot={shopState.snapshot} {cards} {loading} {error} {busy} onRetry={retry} onUnlock={unlock}>
			{#snippet share()}<ShareStyleShop snapshot={shopState.snapshot} model={shareModel} media={data?.media ?? null} {honours} onApply={applyStyle} />{/snippet}
		</FinishShop>
	{/if}
	{#if mediaNotice}<p class="muted" role="status">{mediaNotice}</p>{/if}
	{#if support}<SupportOffers />{/if}
</ShopPage>
