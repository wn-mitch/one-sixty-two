<script lang="ts">
	import ActionDialog from './ActionDialog.svelte';

	let { open, onKeep, onConfirm, retire = false }: {
		open: boolean;
		onKeep: () => void;
		onConfirm: () => void;
		retire?: boolean;
	} = $props();
	const consequence = $derived(retire
		? 'This roster moves to My teams. You can view it there, but you can’t resume the draft.'
		: 'Starting a new draft erases your current picks. You can’t get them back.');
</script>

<ActionDialog
	confirmation
	title={retire ? 'Retire this roster?' : 'Discard your current draft?'}
	message={open ? consequence : ''}
	dismissLabel="Keep draft"
	onDismiss={onKeep}
>
	{#snippet actions()}
		<button type="button" class="primary" onclick={onConfirm}>{retire ? 'Retire and start new' : 'Discard and start new'}</button>
	{/snippet}
</ActionDialog>
