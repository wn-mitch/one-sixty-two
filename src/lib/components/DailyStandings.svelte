<script lang="ts">
	import type { DailyStandingsView } from '../game/standings.ts';
	import { placeLabel } from '../game/win-distribution.ts';
	import WinChart from './WinChart.svelte';

	/**
	 * Where this device's daily run stands: its percentile among the day's runs and the day's records
	 * drawn as a curve with the run's own bin marked. `compact` drops the curve.
	 */
	let { standings, compact = false, kind = 'classic' }: { standings: DailyStandingsView; compact?: boolean; kind?: 'classic' | 'event' } = $props();
	const count = (value: number) => value.toLocaleString('en-US');
	const noun = $derived(kind === 'event' ? 'event' : 'daily');
	const summary = $derived.by(() => {
		const { standing, final } = standings;
		if (standing.total <= 1) return final ? `The only ${noun} run that day` : `First ${noun} run of the day so far`;
		return `${placeLabel(standing)} of ${count(standing.total)} ${noun} runs${final ? '' : ' so far'}`;
	});
</script>

<section class="standings" aria-label={`Today’s ${noun} standings`}>
	<p class="summary"><strong>{summary}</strong></p>
	{#if !compact && standings.total > 1}<WinChart distribution={standings.distribution} wins={standings.wins} subject={kind === 'event' ? 'Event runs' : 'Daily runs'} />{/if}
</section>

<style>
	.standings { display: grid; gap: var(--space-3); min-width: 0; }
	.summary { margin: 0; font-size: var(--text-sm); }
	.summary strong { font-weight: 750; }
</style>
