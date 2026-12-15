<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, meta, actions, children }: {
		title: string;
		meta?: string;
		actions?: Snippet;
		children: Snippet;
	} = $props();
</script>

<main>
	<header>
		<div class="identity">
			<h1>{title}</h1>
			{#if meta}<span class="muted">{meta}</span>{/if}
		</div>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</header>
	{@render children()}
</main>

<style>
	main {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
		width: min(100%, 84rem);
		margin-inline: auto;
		padding-block: var(--space-5) var(--space-8);
	}
	header, .identity, .actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	header { padding-right: var(--clear-top-right, 0px); }
	.identity { align-items: baseline; gap: var(--space-2); font-size: var(--text-sm); }
	.actions { margin-inline-start: auto; }
	h1 { font-size: var(--text-2xl); }
	@media (min-width: 48rem) {
		h1 { font-size: var(--text-3xl); }
	}
</style>
