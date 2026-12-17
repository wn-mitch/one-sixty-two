<script lang="ts">
	import type { Snippet } from 'svelte';
	import Page from './Page.svelte';
	import { gameLinks } from './game-link.ts';

	const link = gameLinks();
	let { balance, pending = false, notice, onRefresh, support = false, children }: {
		balance: number | null;
		pending?: boolean;
		notice: string;
		onRefresh: () => void;
		support?: boolean;
		children: Snippet;
	} = $props();
</script>

<Page title="Shop" pending={pending && 'rise'}>
	{#snippet actions()}
		<a class="button secondary" {...link('/factory')}>Card factory</a>
		{#if balance === 0}<a class="earn" {...link('/')}>Play to earn</a>{/if}
	{/snippet}
	{#if notice}
		<div class="storage-notice"><p class="notice" role="status">{notice}</p><button type="button" onclick={onRefresh}>Retry storage</button></div>
	{/if}
	{@render children()}
	<details class="earning">
		<summary>How tokens &amp; unlocks work</summary>
		<p>Finish any season to earn 1 token (your first earns 2, and the daily earns 2). Replays and head-to-head series don’t earn tokens.</p>
		<p>Share image styles cost more: a team theme is 10 tokens and an era look 15. The nameplate starts in Chrome (5), with Gold (10) and Holo (15) upgrades. Silver (10), Gold (40) and Gem (80) finishes each need the one before, and work on the standard image and every era look you own. They change only the images your own seasons share.</p>
		<p>Each finish or colorway costs 1 token to unlock. Once unlocked, head to <strong>Card factory</strong> to apply it to any decade’s cards. Foil unlocks work on Silver and Gold cards; colorways work on any Gem holo.</p>
		<p>Everything in the Shop is cosmetic only — finishes never affect stats or game results. Unlocks and earned tokens stay on this device{#if support}; purchased tokens sync with the App Store{/if}.</p>
	</details>
</Page>

<style>
	.earn { display: inline-flex; align-items: center; min-height: 2.75rem; font-size: var(--text-sm); }
	.storage-notice { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3); }
	.storage-notice p { margin: 0; }
	.earning { margin-top: var(--space-4); border-top: 1px solid var(--border); color: var(--muted); }
	.earning summary { color: var(--text); }
	.earning p { font-size: var(--text-sm); }
</style>
