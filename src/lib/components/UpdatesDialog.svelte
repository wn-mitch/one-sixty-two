<script lang="ts">
	import { page } from '$app/state';
	import { markUpdatesSeen, seenUpdate, UPDATES } from '#lib/app/updates.ts';
	import { shopState } from '#lib/cosmetics/store.svelte.ts';

	/**
	 * What's new. It opens by itself once per release with notes, for players who have finished a season;
	 * a new device just records the notes as seen, since everything is new to it. Automated browsers never
	 * get it uninvited, so it cannot cover a test's page. The site menu reopens it.
	 */
	let dialog = $state<HTMLDialogElement>();
	let close = $state<HTMLButtonElement>();
	let returnFocus: HTMLElement | null = null;
	let decided = false;
	const titleId = $props.id();
	const latest = UPDATES[0];

	export function open(from?: HTMLElement | null): void {
		returnFocus = from ?? null;
		if (!dialog || dialog.open) return;
		dialog.showModal();
		close?.focus();
	}

	$effect(() => {
		const snapshot = shopState.snapshot;
		if (decided || !snapshot || !dialog) return;
		if (!dialog.parentElement || dialog.parentElement.getClientRects().length === 0) return;
		decided = true;
		if (seenUpdate() === latest.id) return;
		if (snapshot.firstSeasonBonus) markUpdatesSeen();
		else if (!navigator.webdriver && !/^\/(og|og-image|lab|card-audit)(\/|$)/.test(page.url.pathname)) open();
	});
</script>

<dialog
	bind:this={dialog}
	class="updates"
	aria-labelledby={titleId}
	onclose={() => { markUpdatesSeen(); returnFocus?.focus({ preventScroll: true }); }}
	onclick={event => { if (event.target === dialog) dialog?.close(); }}
>
	<div class="panel">
		<header>
			<p class="kicker">What's new · {latest.date}</p>
			<h2 id={titleId}>{latest.title}</h2>
		</header>
		<ul>
			{#each latest.items as item (item.heading)}<li><h3>{item.heading}</h3><p>{item.body}</p></li>{/each}
		</ul>
		{#if UPDATES.length > 1}
			<details>
				<summary>Earlier updates</summary>
				{#each UPDATES.slice(1) as entry (entry.id)}
					<section><h3>{entry.title} <span>{entry.date}</span></h3><ul>{#each entry.items as item (item.heading)}<li><b>{item.heading}.</b> {item.body}</li>{/each}</ul></section>
				{/each}
			</details>
		{/if}
		<div class="actions">
			<a class="button secondary" href="/shop" onclick={() => dialog?.close()}>Open the Shop</a>
			<button bind:this={close} type="button" class="primary" onclick={() => dialog?.close()}>Got it</button>
		</div>
	</div>
</dialog>

<style>
	.updates { width: min(32rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); margin: auto; padding: 0; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); color: var(--text); box-shadow: 0 1.5rem 4rem color-mix(in oklch, var(--background) 72%, transparent); }
	.updates[open] { animation: rise 220ms var(--ease-out) both; }
	.updates::backdrop { background: color-mix(in oklch, var(--background) 60%, transparent); }
	.panel { display: grid; gap: var(--space-4); padding: var(--space-6); }
	.kicker { margin: 0 0 var(--space-1); color: var(--accent); font: italic 800 var(--text-sm) / 1 'Barlow Condensed', sans-serif; letter-spacing: .06em; text-transform: uppercase; }
	h2 { margin: 0; font-size: var(--text-xl); }
	ul { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
	h3 { margin: 0 0 var(--space-1); font-size: var(--text-base); }
	h3 span { color: var(--muted); font-size: var(--text-sm); font-weight: 400; }
	p, details li { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	details { display: grid; gap: var(--space-3); color: var(--muted); font-size: var(--text-sm); }
	summary { cursor: pointer; }
	section { margin-top: var(--space-3); }
	.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); margin-top: var(--space-2); }
	@keyframes rise { from { opacity: 0; transform: translateY(.5rem) scale(.98); } to { opacity: 1; transform: none; } }
</style>
