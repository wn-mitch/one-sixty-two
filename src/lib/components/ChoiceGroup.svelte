<script lang="ts" generics="Value extends string">
	let { label, options, value, disabled = false, descending, onChoose }: {
		label: string;
		options: readonly { value: Value; label?: string }[];
		value: Value;
		disabled?: boolean;
		descending?: boolean;
		onChoose: (value: Value) => void;
	} = $props();
</script>

<div class="choices" role="group" aria-label={label}>
	{#each options as option (option.value)}
		{@const active = option.value === value}
		{@const text = option.label ?? option.value}
		{@const reversible = active && descending !== undefined}
		<button type="button" {disabled} aria-pressed={active}
			aria-label={reversible ? `${text}, ${descending ? 'high to low' : 'low to high'}` : undefined}
			onclick={() => { if (!active || reversible) onChoose(option.value); }}>
			<span class="label">{text}{#if reversible}<span aria-hidden="true"> {descending ? '↓' : '↑'}</span>{/if}</span>
		</button>
	{/each}
</div>

<style>
	.choices { display: flex; flex-wrap: wrap; column-gap: 2px; max-width: 100%; }
	.choices button {
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--muted);
		font-size: var(--choice-size, var(--text-sm));
	}
	.label {
		display: grid;
		grid-auto-flow: column;
		place-content: center;
		gap: var(--space-1);
		min-height: 28px;
		padding: var(--space-1) var(--choice-padding, var(--space-2));
		border-radius: var(--radius);
		overflow-wrap: anywhere;
	}
	button:hover:not(:disabled) .label { background: var(--surface-hover); color: var(--text); }
	.choices button[aria-pressed='true'] .label { background: var(--text); color: var(--background); }
	button:focus-visible { outline-offset: -2px; }
</style>
