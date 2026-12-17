<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import type { ComponentProps } from 'svelte';
	import ResultsWorkshop from './ResultsWorkshop.svelte';

	type Args = ComponentProps<typeof ResultsWorkshop>;

	const { Story } = defineMeta({
		title: 'Results/Season',
		component: ResultsWorkshop,
		args: { initial: 'complete' }
	});
</script>

{#snippet template(args: Args)}
	<ResultsWorkshop {...args} />
{/snippet}

<Story name="Complete" exportName="Complete" {template} />
<Story name="Daily still to play" exportName="DailyNext" args={{ next: 'daily' }} {template} />
<Story name="Event still to play" exportName="EventNext" args={{ next: 'event' }} {template} />
<Story name="First season reward" exportName="FirstSeasonReward" args={{ initial: 'firstSeasonReward' }} {template} />

<Story
	name="Share link"
	exportName="ShareLink"
	args={{ initial: 'shareLink' }}
	{template}
/>

<Story
	name="Share unavailable"
	exportName="ShareUnavailable"
	args={{ initial: 'shareUnavailable' }}
	{template}
/>
