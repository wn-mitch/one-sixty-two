<script lang="ts">
	import type { Snippet } from 'svelte';
	import { countUp } from './count-up.ts';

	/**
	 * The season's final record with its facts and the actions beside it, as Results opens. The record
	 * snippet follows the score (a `.season-ledger` list of label and value pairs is styled here), and
	 * the actions snippet fills the side column (`.more-actions` holds its secondary pair).
	 */
	let { wins, losses, heading = $bindable(), busy = false, record, actions }: {
		wins: number;
		losses: number;
		heading?: HTMLHeadingElement;
		busy?: boolean;
		record?: Snippet;
		actions: Snippet;
	} = $props();
</script>

<header class="scoreboard">
	<div class="record-block">
		<div class="score-hero">
			<span class="score-mask">
				<h2 id="results-heading" bind:this={heading} tabindex="-1" aria-label={`Final record: ${wins} wins and ${losses} losses`}>
					<span><span use:countUp={{ to: wins, duration: 900, delay: 60 }}>{wins}</span><small>W</small></span>
					<i aria-hidden="true">–</i>
					<span><span use:countUp={{ to: losses, duration: 900, delay: 60 }}>{losses}</span><small>L</small></span>
				</h2>
			</span>
		</div>
		{@render record?.()}
	</div>
	<div class="score-actions" aria-busy={busy}>{@render actions()}</div>
</header>

<style>
	.scoreboard {
		display: grid;
		gap: var(--space-5);
		padding: var(--space-5) var(--space-6);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 14px;
	}
	/* The score and its headline share the first line; the grades and the season's facts follow on one line when they fit. */
	.record-block { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4) var(--space-6); min-width: 0; }
	.record-block > :global(.clipping) { flex: 1 1 16rem; }
	.score-hero {
		min-width: 0;
		padding: var(--space-3) var(--space-5);
		border: 1px solid var(--border);
		border-radius: 12px;
		background: color-mix(in oklch, var(--background) 85%, black);
	}
	.score-mask { display: block; overflow: hidden; padding-bottom: 2px; }
	h2 {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin: 0;
		font-size: var(--text-score);
		font-weight: 850;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		letter-spacing: -.05em;
		animation: score-uncover 560ms cubic-bezier(.16, .9, .2, 1) both;
	}
	@keyframes score-uncover { from { transform: translateY(88%); opacity: 0; } to { transform: none; opacity: 1; } }
	@keyframes ledger-draw { from { transform: scaleX(0); } to { transform: scaleX(1); } }
	:global([data-motion='off']) h2, :global([data-motion='off']) .record-block :global(.season-ledger > div::before) { animation: none; }
	@media (prefers-reduced-motion: reduce) {
		h2, .record-block :global(.season-ledger > div::before) { animation: none; }
	}
	h2 > span { display: inline-flex; align-items: baseline; gap: var(--space-2); }
	h2 small {
		color: var(--muted);
		font-size: var(--text-sm);
		font-weight: 650;
		letter-spacing: 0;
	}
	h2 i {
		color: var(--muted);
		font-size: var(--text-2xl);
		font-style: normal;
		font-weight: 500;
	}
	/* One compact line under the record: label and value pairs, separated by thin rules. */
	.record-block :global(.season-ledger) { display: flex; flex-wrap: wrap; gap: var(--space-1) 0; margin: 0; }
	/* Each label sits over its value, so the three facts fit beside the grades on wide screens. */
	.record-block :global(.season-ledger > div) { display: grid; gap: 2px; padding-inline: var(--space-4); border-left: 1px solid var(--border); }
	.record-block :global(.season-ledger > div:first-child) { padding-left: 0; border-left: 0; }
	.record-block :global(.season-ledger dt) { color: var(--muted); font-size: var(--text-xs); }
	.record-block :global(.season-ledger dd) { margin: 0; font-size: var(--text-base); font-weight: 750; font-variant-numeric: tabular-nums; }
	.record-block :global(.season-ledger dd.perfect) { color: var(--success); }
	.record-block :global(.run-difference) { color: var(--muted); font-size: var(--text-sm); }
	.record-block :global(.run-difference.up) { color: var(--success); }
	.record-block :global(.run-difference.down) { color: var(--error); }
	/* Two equal columns: the share pair at full size, then the smaller head-to-head / new-draft pair. */
	.score-actions { display: grid; align-content: center; gap: var(--space-2); width: min(100%, 24rem); }
	.score-actions :global(.more-actions) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); }
	.score-actions :global(:is(button, .button)) { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); white-space: nowrap; }
	.score-actions :global(svg) { flex: none; width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
	.score-actions :global(.more-actions :is(.button, button)) { min-height: 2.75rem; padding-inline: var(--space-3); border-color: var(--border); background: transparent; color: var(--muted); font-size: var(--text-sm); }
	.score-actions :global(.more-actions :is(.button, button):hover) { color: var(--text); background: var(--surface-raised); }
	@media (min-width: 48rem) {
		.scoreboard {
			grid-template-columns: minmax(15rem, 1fr) auto;
			align-items: center;
			gap: var(--space-6) var(--space-8);
		}
		/* The actions shrink to a compact stack so the record, grades and facts keep the width. */
		.score-actions { justify-self: end; width: auto; }
		.score-actions :global(.more-actions :is(.button, button)) { min-height: 2.25rem; padding-inline: var(--space-2); font-size: var(--text-xs); }
		.record-block :global(.season-ledger > div) { padding-inline: var(--space-3); }
	}
	@media (max-width: 40rem) {
		.scoreboard {
			gap: var(--space-3);
			padding: 0;
			background: transparent;
			border: 0;
			border-radius: 0;
		}
		.record-block {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-3);
		}
		.score-hero {
			padding: var(--space-5) var(--space-4) var(--space-4);
			border-radius: 14px;
			border: 1px solid var(--border);
			background: color-mix(in oklch, var(--background) 85%, black);
		}
		h2 { font-size: clamp(3rem, 15vw, 4.25rem); letter-spacing: -.04em; }
		.record-block > :global(.clipping) {
			padding: var(--space-4);
			border-radius: 12px;
			border: 1px solid var(--border);
			background: var(--surface);
		}
		/* Phones show three equal top-ruled ledger cells matching the mobile broadcast card rhythm. */
		.record-block :global(.season-ledger) {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: var(--space-3);
			width: 100%;
		}
		.record-block :global(.season-ledger dd) { overflow-wrap: anywhere; font-size: var(--text-sm); }
		.record-block :global(.season-ledger > div) {
			position: relative;
			display: grid;
			gap: 3px;
			padding: var(--space-2) 0 0;
			border-left: 0;
		}
		.record-block :global(.season-ledger > div::before) {
			content: '';
			position: absolute;
			inset: 0 0 auto;
			height: 1px;
			background: var(--border);
			transform-origin: left;
			animation: ledger-draw 400ms 220ms cubic-bezier(.2, .8, .2, 1) both;
		}
		.record-block :global(.season-ledger > div:nth-child(2)::before) { animation-delay: 290ms; }
		.record-block :global(.season-ledger > div:nth-child(3)::before) { animation-delay: 360ms; }
		.score-actions { width: 100%; }
		.score-actions :global(.more-actions) { display: none; }
		.score-actions :global(:is(button, .button)) { white-space: normal; text-align: center; line-height: 1.15; }
	}
</style>
