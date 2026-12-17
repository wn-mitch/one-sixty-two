<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import FactoryPage from '#lib/components/factory/FactoryPage.svelte';
	import FactoryEditor from '#lib/components/factory/FactoryEditor.svelte';
	import { CARD_ERAS, type CardEra } from '#lib/cards/era.ts';
	import type { CardViewModel } from '#lib/cards/view-model.ts';
	import type { CustomTier } from '#lib/cosmetics/catalogue.ts';
	import type { ShopSnapshot } from '#lib/cosmetics/ledger.ts';
	import { previewCards, previewEraSpread } from '#lib/cosmetics/previews.ts';
	import { refreshShop, shopState } from '#lib/cosmetics/store.svelte.ts';
	import { loadManifest } from '#lib/game/data.ts';
	import type { Manifest } from '#lib/game/types.ts';
	import { loadMedia } from '#lib/media/client.ts';
	import type { MediaManifest } from '#lib/media/types.ts';
	import { loadRankings } from '#lib/rankings/client.ts';
	import type { WarRankings } from '#lib/rankings/types.ts';

	// The rack shows every era's cards for one tier; `?era=` opens that era's editor, so Back returns to the rack.
	let tier = $state<CustomTier>('gem');
	let busy = $state(false);
	let data = $state.raw<{ manifest: Manifest; rankings: WarRankings; media: MediaManifest | null } | null>(null);
	let cards = $state.raw<ReadonlyMap<CardEra, CardViewModel>>(new Map());
	let cardNotice = $state('');
	let spread = $state.raw<CardViewModel[]>([]);
	const requested = $derived(page.url.searchParams.get('era'));
	const era = $derived(CARD_ERAS.find(option => option === requested) ?? null);

	// All eras returns through history when the rack opened this editor; a direct link loads the rack.
	let fromRack = false;
	// The page header returns to whichever page opened the factory: Shop, Collection or the menu's page.
	const destinations: Record<string, string> = { '/shop': 'Shop', '/collection': 'Collection', '/seasons': 'My teams', '/': 'Play' };
	let origin = $state({ href: '/shop', label: 'Shop' });
	afterNavigate(navigation => {
		// The header link can be followed before the previous page hydrates.
		const previous = navigation.from?.url ?? (document.referrer ? new URL(document.referrer) : null);
		if (previous?.origin === location.origin && previous.pathname !== '/factory') {
			origin = { href: previous.href, label: destinations[previous.pathname] ?? 'Back' };
		}
		// Switching eras replaces the editor URL but leaves the rack underneath it.
		if (!era) fromRack = false;
		else if (previous?.origin === location.origin && previous.pathname === '/factory' && !previous.searchParams.has('era')) {
			fromRack = navigation.type !== 'popstate' || navigation.delta > 0;
		}
	});
	function back(event: MouseEvent): void {
		if (!fromRack || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		history.back();
	}

	$effect(() => {
		const current = data;
		const selected = tier;
		if (!current) return;
		let cancelled = false;
		previewCards(selected, current.manifest, current.rankings, current.media, current.media ? 'ready' : 'unavailable')
			.then(value => { if (!cancelled) { cards = new Map(value.map(card => [card.era, card])); cardNotice = ''; } })
			.catch(() => { if (!cancelled) { cards = new Map(); cardNotice = 'Sample cards could not be loaded, so finishes show on blank stock.'; } });
		return () => { cancelled = true; };
	});

	// The open era's other cards, for showing how a random finish spreads across them.
	$effect(() => {
		const current = data;
		const selected = tier;
		const open = era;
		spread = [];
		if (!current || !open) return;
		let cancelled = false;
		previewEraSpread(selected, Number(open.slice(0, 4)), 6, current.manifest, current.rankings, current.media, current.media ? 'ready' : 'unavailable')
			.then(value => { if (!cancelled) spread = value; })
			.catch(() => { if (!cancelled) spread = []; });
		return () => { cancelled = true; };
	});

	onMount(() => {
		let live = true;
		void refreshShop();
		void (async () => {
			try {
				const manifest = await loadManifest();
				const [rankings, media] = await Promise.all([loadRankings(manifest.dataVersion), loadMedia().catch(() => null)]);
				if (live) data = { manifest, rankings, media };
			} catch {
				if (live) cardNotice = 'Sample cards could not be loaded, so finishes show on blank stock.';
			}
		})();
		return () => { live = false; };
	});
</script>

<svelte:head>
	<title>Card factory | 162-0</title>
	<meta name="description" content="Give each card era its own foil finish, holo pattern and colorway, unlocked with tokens earned by completing seasons." />
</svelte:head>

{#snippet editor(snapshot: ShopSnapshot)}
	{#if era}
		<FactoryEditor {tier} {era} {snapshot} card={cards.get(era)} {spread} bind:busy onBack={back} />
	{/if}
{/snippet}
<FactoryPage bind:tier {origin} {busy} {cards} {cardNotice} notice={shopState.notice}
	snapshot={shopState.snapshot} editor={era ? editor : undefined} />
