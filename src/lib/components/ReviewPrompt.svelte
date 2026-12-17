<script lang="ts">
	import { REVIEW_URL, reviewPrompt } from '#lib/app/review.svelte.ts';
	import ActionDialog from './ActionDialog.svelte';

	const message = $derived(reviewPrompt.moment === 'ball-knower'
		? 'You’re on the Ball Knower board. A rating on the App Store helps other fans find the game.'
		: reviewPrompt.moment === 'seasons'
			? 'You’ve put a few seasons in the books. A rating on the App Store helps other fans find the game.'
			: '');
</script>

<ActionDialog confirmation title="Enjoying 162-0?" {message} dismissLabel="Not now" onDismiss={() => reviewPrompt.later()}>
	{#snippet actions()}
		<button type="button" class="secondary" onclick={() => reviewPrompt.reviewed()}>I already reviewed it</button>
		<!-- A real link: the iOS app hands activated external links to the App Store. -->
		<a class="button primary" href={REVIEW_URL} onclick={() => reviewPrompt.reviewed()}>Rate 162-0</a>
	{/snippet}
</ActionDialog>
