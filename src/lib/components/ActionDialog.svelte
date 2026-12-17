<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, message, onDismiss, actions, dismissLabel = 'Dismiss', confirmation = false }: {
		title: string;
		message: string;
		onDismiss: () => void;
		actions?: Snippet;
		dismissLabel?: string;
		confirmation?: boolean;
	} = $props();
	let dialog = $state<HTMLDialogElement>();
	const id = $props.id();

	$effect(() => {
		if (!dialog) return;
		if (message && !dialog.open) dialog.showModal();
		else if (!message && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class:error-dialog={!confirmation}
	role={confirmation ? 'dialog' : 'alertdialog'}
	aria-labelledby="{id}-title"
	aria-describedby="{id}-message"
	onclose={() => { if (message && !dialog?.open) onDismiss(); }}
	onclick={event => { if (event.target === dialog) dialog?.close(); }}
>
	<div class="panel">
		<h2 id="{id}-title" tabindex="-1">{title}</h2>
		<p id="{id}-message">{message}</p>
		<div class="actions">
			<button type="button" class="secondary" onclick={() => dialog?.close()}>{dismissLabel}</button>
			{@render actions?.()}
		</div>
	</div>
</dialog>

<style>
	dialog {
		width: min(28rem, calc(100vw - 2rem));
		margin: auto;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 1.5rem 4rem color-mix(in oklch, var(--background) 72%, transparent);
	}
	.error-dialog { border-color: var(--error); }
	dialog[open] { animation: rise 220ms var(--ease-out) both; }
	dialog::backdrop { background: color-mix(in oklch, var(--background) 72%, transparent); }
	.panel { display: grid; gap: var(--space-3); padding: var(--space-6); }
	h2 { margin: 0; font-size: var(--text-xl); text-wrap: balance; }
	p { margin: 0; color: var(--muted); overflow-wrap: anywhere; }
	.actions { display: flex; justify-content: flex-end; gap: var(--space-2); margin-top: var(--space-2); }
	.actions :global(button) { min-height: 44px; }
	.actions :global(button:focus-visible) { outline: 2px solid var(--text); outline-offset: 2px; }
	@media (max-width: 26rem) {
		.panel { padding: var(--space-4); }
		.actions { flex-direction: column; }
	}
	@keyframes rise { from { opacity: 0; transform: translateY(.5rem) scale(.98); } to { opacity: 1; transform: none; } }
	@media (prefers-reduced-motion: reduce) { dialog[open] { animation: none; } }
</style>
