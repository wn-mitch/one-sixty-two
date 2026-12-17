<script lang="ts">
	import { gameLinks } from '../game-link.ts';

	type Props =
		| { kind: 'teams' | 'cards'; notice: string | null; onReload: () => void; onReplay?: () => void }
		| { kind: 'filtered'; onClear: () => void };
	let props: Props = $props();
	const link = gameLinks();
</script>

<div class="library-state">
	{#if props.kind === 'filtered'}
		<section>
			<div role="status"><h2>No cards match your search or filters</h2></div>
			<button type="button" class="secondary" onclick={props.onClear}>Clear filters</button>
		</section>
	{:else}
		<section>
			{#if props.notice}
				<h2>{props.kind === 'teams' ? 'Saved teams unavailable' : 'Collection unavailable'}</h2>
				<p class="muted" role="alert">{props.notice}</p>
				<div class="recovery">
					<button type="button" class="primary" onclick={props.onReload}>Reload page</button>
					<a class="button secondary" {...link('/')}>Go to Play</a>
				</div>
			{:else}
				<h2>{props.kind === 'teams' ? 'No teams yet' : 'No cards yet'}</h2>
				<p class="muted">{props.kind === 'teams'
					? 'Finish a season to save your team and its record on this device.'
					: 'Finish a season to collect the cards you drafted and the stickers they earned.'}</p>
				<a class="button primary" {...link('/?build=1')}>Start draft</a>
			{/if}
		</section>
		{#if props.onReplay}
			<section>
				<h2>Head-to-head</h2>
				<p class="muted">Play a best-of-five with two replay links. You don’t need a saved team.</p>
				<button type="button" id="open-replay-setup" class="secondary" onclick={props.onReplay}>Use two replay links</button>
			</section>
		{/if}
	{/if}
</div>

<style>
	.library-state { max-width: 56ch; overflow-wrap: anywhere; }
	section { display: grid; justify-items: start; gap: var(--space-3); padding-block: var(--space-5); }
	section + section { border-top: 1px solid var(--border); }
	.recovery { display: flex; flex-wrap: wrap; gap: var(--space-3); }
	h2 { font-size: var(--text-xl); }
	p { margin: 0; }
</style>
