<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import FeedbackWorkshop from './FeedbackWorkshop.svelte';
	const { Story } = defineMeta({ title: 'Patterns/Feedback', component: FeedbackWorkshop });
</script>

<Story name="Discard draft" exportName="DiscardDraft" args={{ initial: 'discard' }} />
<Story name="Retire roster" exportName="RetireRoster" args={{ initial: 'retire' }} />
<Story name="Action outcomes" exportName="ActionOutcomes" args={{ initial: 'outcomes' }} />
