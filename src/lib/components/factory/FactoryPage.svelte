<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { CardEra } from '../../cards/era.ts';
	import type { CardViewModel } from '../../cards/view-model.ts';
	import type { CustomTier } from '../../cosmetics/catalogue.ts';
	import { TIERS } from '../../cosmetics/factory.ts';
	import type { ShopSnapshot } from '../../cosmetics/ledger.ts';
	import CardBrowser from '../CardBrowser.svelte';
	import Page from '../Page.svelte';
	import FactoryRack from './FactoryRack.svelte';
	import { gameLinks } from '../game-link.ts';

	const link = gameLinks();
	let { tier = $bindable<CustomTier>('gem'), snapshot, cards, notice, cardNotice, origin, busy = false, editor }: {
		tier?: CustomTier;
		snapshot: ShopSnapshot | null;
		cards: ReadonlyMap<CardEra, CardViewModel>;
		notice: string;
		cardNotice?: string;
		origin: { href: string; label: string };
		busy?: boolean;
		editor?: Snippet<[ShopSnapshot]>;
	} = $props();
</script>

<Page title="Card factory">
	{#snippet actions()}
		<a class="back" {...link(origin.href)}>← {origin.label}</a>
	{/snippet}
	{#if notice}<p class="notice" role="status">{notice}</p>{/if}
	{#if !snapshot && !notice}<p class="loading" role="status">Loading finishes…</p>{/if}
	{#if cardNotice}<p class="muted" role="status">{cardNotice}</p>{/if}
	{#if snapshot}
		<CardBrowser label="Card factory" searchable={false} {busy}
			filters={TIERS} filter={tier} filterLegend="Card tier"
			onFilter={value => tier = value as CustomTier}>
			{#if editor}
				{@render editor(snapshot)}
			{:else}
				<FactoryRack {tier} {snapshot} {cards} />
			{/if}
		</CardBrowser>
	{/if}
	<details class="factory-help">
		<summary>How era finishes work</summary>
		<p>Unlock finishes in the Shop, then customize how each decade’s cards look here. Each choice applies to one decade and card tier. <strong>Deck default</strong> uses your overall choice; <strong>Era original</strong> restores that decade’s classic pattern. Everything is cosmetic only and saved on this device.</p>
	</details>
</Page>

<style>
	.back { min-height: 2.75rem; display: inline-flex; align-items: center; color: var(--muted); font-weight: 650; text-decoration: none; }
	/* Reserve the rack while the wallet loads so the help and footer stay below it. */
	.loading { min-height: min(100svh, 60rem); }
	.factory-help { border-top: 1px solid var(--border); color: var(--muted); font-size: var(--text-sm); }
</style>
