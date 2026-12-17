<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, intro, wide = false, children }: {
		title: string;
		intro: Snippet;
		wide?: boolean;
		children: Snippet;
	} = $props();
</script>

<main class:wide>
	<header>
		<h1>{title}</h1>
		{@render intro()}
	</header>
	{@render children()}
</main>

<style>
	main {
		width: min(100%, 68ch);
		margin-inline: auto;
		padding-block: var(--space-8) var(--space-16);
		overflow-wrap: anywhere;
	}
	main.wide { width: min(100%, 54rem); }
	header { display: grid; gap: var(--space-3); padding-bottom: var(--space-6); }
	header :global(p:first-of-type) { color: var(--muted); }
	h1 { font-size: var(--text-2xl); }
	main > :global(section) { padding-block: var(--space-6); border-top: 1px solid var(--border); }
	main :global(h2) { font-size: var(--text-xl); }
	main :global(:where(h3)) { font-size: var(--text-lg); }
	main > :global(section > details) { margin-top: var(--space-2); }
	main > :global(section > details > summary) { color: var(--accent); font-weight: 650; }
	main > :global(section :where(p + p, h2 + p, h3 + p, ul + p)) { margin-top: var(--space-3); }
	main :global(:where(p + h3)) { margin-top: var(--space-6); }
	main :global(:is(p, dd) a) { text-decoration: underline; }
	header :global(nav) {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-5);
	}
	header :global(nav a) {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--accent);
		font-size: var(--text-sm);
		font-weight: 650;
	}
	@media (min-width: 48rem) {
		h1 { font-size: var(--text-3xl); }
		main :global(h2) { font-size: var(--text-2xl); }
	}
</style>
