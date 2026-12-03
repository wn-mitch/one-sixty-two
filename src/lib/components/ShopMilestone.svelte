<script lang="ts">
	import { SHARE_STYLE_COSTS, SHARE_TIER_COSTS } from '../cosmetics/catalogue.ts';
	import { shopState } from '../cosmetics/store.svelte.ts';
	import TokenAmount from './TokenAmount.svelte';

	/**
	 * The first time the wallet holds 10 tokens, and again at 50, Home points the player at what the Shop
	 * customizes. Each milestone shows once per device. Automated browsers never get it uninvited, so it
	 * cannot cover a test's page.
	 */
	const MILESTONES = [10, 50] as const;
	const SEEN_KEY = '162-zero:shop-milestone';
	let dialog = $state<HTMLDialogElement>();
	let shop = $state<HTMLAnchorElement>();
	let reached = $state<number | null>(null);
	const titleId = $props.id();

	function seen(): number | null {
		try { return Number(localStorage.getItem(SEEN_KEY) ?? 0); } catch { return null; }
	}

	$effect(() => {
		const balance = shopState.snapshot?.balance;
		// Another open dialog, such as What's new, goes first; the milestone waits for the next visit Home.
		if (balance === undefined || !dialog || dialog.open || navigator.webdriver || document.querySelector('dialog[open]')) return;
		const last = seen();
		const milestone = MILESTONES.findLast(value => balance >= value);
		if (last === null || milestone === undefined || milestone <= last) return;
		try { localStorage.setItem(SEEN_KEY, String(milestone)); } catch { return; }
		reached = milestone;
		dialog.showModal();
		shop?.focus();
	});
</script>

<dialog bind:this={dialog} class="milestone" aria-labelledby={titleId} onclick={event => { if (event.target === dialog) dialog?.close(); }}>
	<div class="panel">
		<header>
			<p class="kicker">Shop</p>
			<h2 id={titleId}>{reached === 50 ? 'You’ve saved up 50 tokens' : 'You’ve earned 10 tokens'}</h2>
		</header>
		<p class="wallet" aria-hidden="true"><TokenAmount amount={shopState.snapshot?.balance ?? reached ?? 0} /></p>
		{#if reached === 50}
			<p>That’s enough to restyle a lot of your game: an era look for your share images ({SHARE_STYLE_COSTS.era}), a Silver finish ({SHARE_TIER_COSTS.foil}), and card plates, films and colorways at 1 token each.</p>
		{:else}
			<p>Spend them in the Shop to make the game yours: card plates, films and colorways for 1 token each, or a team theme for your share images for {SHARE_STYLE_COSTS.theme}.</p>
		{/if}
		<p class="fine">Everything in the Shop changes how your cards and shares look, never how your team plays.</p>
		<div class="actions">
			<button type="button" class="secondary" onclick={() => dialog?.close()}>Not now</button>
			<a bind:this={shop} class="button primary" href="/shop" onclick={() => dialog?.close()}>Open the Shop</a>
		</div>
	</div>
</dialog>

<style>
	.milestone { width: min(28rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); margin: auto; padding: 0; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); color: var(--text); box-shadow: 0 1.5rem 4rem color-mix(in oklch, var(--background) 72%, transparent); }
	.milestone[open] { animation: rise 220ms var(--ease-out) both; }
	.milestone::backdrop { background: color-mix(in oklch, var(--background) 60%, transparent); }
	.panel { display: grid; gap: var(--space-4); padding: var(--space-6); }
	.kicker { margin: 0 0 var(--space-1); color: var(--accent); font: italic 800 var(--text-sm) / 1 'Barlow Condensed', sans-serif; letter-spacing: .06em; text-transform: uppercase; }
	h2 { margin: 0; font-size: var(--text-xl); }
	p { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	.wallet { color: var(--text); font-size: var(--text-2xl); font-weight: 800; }
	.fine { font-size: var(--text-xs); }
	.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); margin-top: var(--space-2); }
	@keyframes rise { from { opacity: 0; transform: translateY(.5rem) scale(.98); } to { opacity: 1; transform: none; } }
	@media (prefers-reduced-motion: reduce) { .milestone[open] { animation: none; } }
</style>
