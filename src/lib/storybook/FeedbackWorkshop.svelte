<script lang="ts">
	import { untrack } from 'svelte';
	import ConfirmNewDraft from '#lib/components/ConfirmNewDraft.svelte';
	import { toasts } from '#lib/toast.svelte.ts';
	import StoryFrame from './StoryFrame.svelte';

	let { initial }: { initial: 'discard' | 'retire' | 'outcomes' } = $props();
	let open = $state(untrack(() => initial !== 'outcomes'));
	let finished = $state(false);
	function reset() {
		finished = false;
		open = initial !== 'outcomes';
		for (const item of toasts.items) toasts.dismiss(item.key);
	}
</script>

<StoryFrame onReset={reset} fixtureNotice="Examples only. No drafts, clipboard contents or device saves change.">
	{#if initial === 'outcomes'}
		<h1>Action feedback</h1>
		<p>Each outcome replaces the previous message for that action. The link stays until you dismiss it or copy again.</p>
		<div class="examples">
			<button onclick={() => toasts.show('Challenge link copied.', { id: 'share' })}>Copy succeeds</button>
			<button onclick={() => toasts.manualCopy('share', 'Challenge link', 'https://example.invalid/r/example')}>Clipboard blocked</button>
			<button onclick={() => toasts.show('Storage is blocked. You can keep playing, but this draft won’t be saved.', { id: 'storage', tone: 'error' })}>Storage blocked</button>
		</div>
	{:else}
		<h1>{finished ? 'New draft' : 'Draft in progress'}</h1>
		{#if !finished}<button onclick={() => open = true}>New draft</button>{/if}
		<ConfirmNewDraft {open} retire={initial === 'retire'} onKeep={() => open = false} onConfirm={() => { open = false; finished = true; }} />
	{/if}
</StoryFrame>

<style>
	.examples { display: flex; flex-wrap: wrap; gap: var(--space-2); }
</style>
