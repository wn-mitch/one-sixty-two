<script lang="ts">
	import type { ShareTier } from './era.ts';

	/**
	 * Earned honours as gold-starred plaques, at most two. Eras restyle them through --brag-bg, --brag-fg,
	 * --brag-edge, --brag-radius, --brag-font and --brag-skew; the edge turns gold or holo with the tier.
	 */
	let { brags, tier }: { brags: readonly { label: string; detail?: string }[]; tier: ShareTier } = $props();
</script>

{#if brags.length}
	<div class={['brags', `tier-${tier}`]} aria-label="Honours">
		{#each brags as brag}<span class="brag"><span class="face"><i aria-hidden="true">★</i>{#if brag.detail}<small>{brag.detail}</small>{/if}<b>{brag.label}</b></span></span>{/each}
	</div>
{/if}

<style>
	.brags { flex:none; display:flex; justify-content:center; gap:2.4cqw; min-width:0; max-width:100%; }
	.brag { display:inline-flex; min-width:0; padding:1.2cqw 2.6cqw 1.2cqw 1.8cqw; border-radius:var(--brag-radius, 1.4cqw); background:var(--brag-bg, var(--field)); color:var(--brag-fg, var(--on-field)); box-shadow:0 0 0 .5cqw var(--brag-edge, var(--ink)); white-space:nowrap; transform:skewX(var(--brag-skew, 0deg)); }
	.tier-emboss .brag { box-shadow:0 0 0 .55cqw #c4953a; }
	.tier-gem .brag { box-shadow:0 0 0 .55cqw #8fe6ff; }
	.face { display:inline-flex; align-items:center; gap:1.2cqw; min-width:0; transform:skewX(calc(-1 * var(--brag-skew, 0deg))); }
	i { font-style:normal; font-size:4.2cqw; line-height:1; background:linear-gradient(115deg, #9a6c22, #f7df9a 35%, #c4953a 60%, #fff3c8); -webkit-background-clip:text; background-clip:text; color:transparent; }
	small { font:700 2.9cqw / 1 'Barlow Condensed', sans-serif; letter-spacing:.1em; text-transform:uppercase; opacity:.75; }
	b { font:italic 900 4cqw / 1 var(--brag-font, 'Barlow Condensed'), sans-serif; letter-spacing:.05em; text-transform:uppercase; overflow:hidden; text-overflow:ellipsis; }
</style>
