<script module lang="ts">
	export type CosmeticsProps = { screen: 'shop' | 'factory'; wallet: 'funded' | 'empty' | 'unavailable' };
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { CARD_ERAS } from '#lib/cards/era.ts';
	import { createCardViewModel } from '#lib/cards/view-model.ts';
	import FactoryPage from '#lib/components/factory/FactoryPage.svelte';
	import { setGameOrigin } from '#lib/components/game-link.ts';
	import FinishShop from '#lib/components/FinishShop.svelte';
	import ShopPage from '#lib/components/ShopPage.svelte';
	import ShareStyleShop from '#lib/components/ShareStyleShop.svelte';
	import { costOf, type CustomTier } from '#lib/cosmetics/catalogue.ts';
	import { shareStyleUnlocks, type ShopSnapshot } from '#lib/cosmetics/ledger.ts';
	import { createShareRenderModel } from '#lib/share/model.ts';
	import { SITE_ORIGIN } from '#lib/share/site-preview.ts';
	import { NO_SHARE_STYLE, type ShareStyleChoice } from '#lib/share/style.ts';
	import { EXAMPLE_FINISH_CUTS, createExampleFixtures, getExampleFinishRanking } from './fixtures.ts';
	import { createExampleMedia } from './media-fixtures.ts';
	import { getExampleSeason } from './season-fixtures.ts';
	import StoryFrame from './StoryFrame.svelte';

	let { screen, wallet }: CosmeticsProps = $props();
	setGameOrigin(SITE_ORIGIN);
	const { profiles, manifest } = createExampleFixtures();
	const hitter = profiles.find(profile => profile.eligibleSlots.includes('2B'))!;
	const media = createExampleMedia();
	let tier = $state<CustomTier>('foil');
	let snapshot = $state.raw<ShopSnapshot | null>(null);
	let model = $state.raw<ReturnType<typeof createShareRenderModel> | null>(null);
	let error = $state('');
	let instance = $state.raw({});
	const notice = $derived(snapshot ? '' : 'Your finishes could not be loaded. Browser storage may be blocked or full.');
	const cards = $derived(CARD_ERAS.map(era => {
		const year = parseInt(era, 10) + 5;
		const profile = { ...hitter, year, seasonId: `${hitter.playerId}:${year}:AL:T` };
		return createCardViewModel({ profile, manifest, media, mediaStatus: 'ready', slot: '2B', ranking: getExampleFinishRanking('hitter', tier), finishCuts: EXAMPLE_FINISH_CUTS });
	}));

	function loadWallet(state: CosmeticsProps['wallet']) {
		snapshot = state === 'unavailable' ? null : {
			balance: state === 'empty' ? 0 : 10, firstSeasonBonus: state === 'empty', owned: [], equipped: {}, eras: {}, shareStyle: NO_SHARE_STYLE, tagName: null
		};
	}
	function reset() {
		tier = screen === 'shop' ? 'foil' : 'gem';
		loadWallet(wallet);
		instance = {};
	}
	$effect.pre(reset);

	function unlock(ids: string[], shareStyle?: ShareStyleChoice) {
		const current = snapshot;
		if (!current) return;
		const needed = ids.filter(id => !current.owned.includes(id));
		const balance = current.balance - needed.reduce((sum, id) => sum + costOf(id), 0);
		if (balance < 0) return;
		snapshot = { ...current, balance, owned: [...current.owned, ...needed], shareStyle: shareStyle ?? current.shareStyle };
	}

	async function loadPreview() {
		error = '';
		try { model = createShareRenderModel({ ...await getExampleSeason(), media }); }
		catch { error = 'The sample season could not be loaded.'; }
	}
	onMount(() => { if (screen === 'shop') void loadPreview(); });
</script>

<StoryFrame wide onReset={reset} fixtureNotice="Sample cards and wallet. Unlocks and share styles reset with the story. Game links open a new tab.">
	{#key instance}
		{#if screen === 'factory'}
			<FactoryPage bind:tier {snapshot} {notice} cards={new Map(cards.map(card => [card.era, card]))}
				origin={{ href: '/shop', label: 'Shop' }} />
		{:else}
			<ShopPage balance={snapshot?.balance ?? null} {notice} onRefresh={() => loadWallet('funded')}>
				<FinishShop bind:tier {snapshot} {cards} loading={false} busy={false} {error} onRetry={loadPreview} onUnlock={id => unlock([id])}>
					{#snippet share()}
						<ShareStyleShop {snapshot} {model} {media} honours={[]} onApply={choice => unlock(shareStyleUnlocks(choice), choice)} />
					{/snippet}
				</FinishShop>
			</ShopPage>
		{/if}
	{/key}
</StoryFrame>
