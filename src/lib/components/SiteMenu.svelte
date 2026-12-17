<script lang="ts">
 import { onMount, tick } from 'svelte';
 import { afterNavigate } from '$app/navigation';
 import Settings from './Settings.svelte';
 import BaseballGuide from './BaseballGuide.svelte';
 import UpdatesDialog from './UpdatesDialog.svelte';
 import { draftModeEnabled } from '#lib/app/features.ts';

 let { onNew, navigation = [] }: { onNew?: () => void; navigation?: { href: string; label: string; current: boolean }[] } = $props();
 let open = $state(false);
 let help = $state(false);
 let helpTrigger = $state<HTMLButtonElement>();
 let back = $state<HTMLButtonElement>();
 let developerDraft = $state(false);
 let settings = $state<ReturnType<typeof Settings>>();
 let guideDialog = $state<ReturnType<typeof BaseballGuide>>();
 let updates = $state<ReturnType<typeof UpdatesDialog>>();
 let trigger = $state<HTMLButtonElement>();
 let panel = $state<HTMLElement>();
 const uid = $props.id();
 const panelId = `${uid}-menu`;
 let initialNavigation = true;

	onMount(() => { developerDraft = draftModeEnabled(); });
	afterNavigate(() => {
		if (initialNavigation) {
			initialNavigation = false;
			return;
		}
		open = false;
	});

	async function toggle(): Promise<void> {
		open = !open;
		if (open) {
			help = false;
			await tick();
			panel?.querySelector<HTMLElement>('.destinations a')?.focus();
			if (!panel?.contains(document.activeElement)) panel?.querySelector<HTMLElement>(':scope > button, :scope > a')?.focus();
		}
	}
	async function showHelp(next: boolean): Promise<void> {
		help = next;
		await tick();
		(next ? back : helpTrigger)?.focus();
	}
	function close(returnFocus = true): void {
		if (!open) return;
		open = false;
		if (returnFocus) trigger?.focus({ preventScroll: true });
	}
	function openSettings(): void {
		open = false;
		settings?.open(trigger);
	}
	function openGuide(): void {
		open = false;
		guideDialog?.open(trigger);
	}
	function openUpdates(): void {
		open = false;
		updates?.open(trigger);
	}
	function onWindowClick(event: MouseEvent): void {
		if (!open) return;
		const path = event.composedPath();
		if (panel && trigger && !path.includes(panel) && !path.includes(trigger)) close(false);
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={event => {
	if (!open || event.key !== 'Escape') return;
	if (help) void showHelp(false);
	else close();
}} />

<div class="site-menu">
	<button bind:this={trigger} type="button" class="menu-trigger" aria-expanded={open} aria-controls={panelId} onclick={() => void toggle()}>
		<svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18"><path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" /></svg>
		Menu
	</button>
	<nav bind:this={panel} id={panelId} class="menu-panel" aria-label="More" hidden={!open}>
		{#if help}
			<button type="button" class="back" bind:this={back} onclick={() => void showHelp(false)}>
				<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="m10 4-4 4 4 4" /></svg>
				Back
			</button>
			<a href="/how-to-play">How to play</a>
			<button type="button" onclick={openGuide}>Baseball guide</button>
			<a href="/about#simulation">Rules &amp; model</a>
			<a href="/credits">Data &amp; image credits</a>
			<button type="button" onclick={openUpdates}>What's new</button>
		{:else}
			{#if navigation.length}
				<div class="destinations">
					{#each navigation as destination (destination.href)}
						<a href={destination.href} aria-current={destination.current ? 'page' : undefined}>{destination.label}</a>
					{/each}
				</div>
			{/if}
			{#if onNew}<button type="button" onclick={() => { close(); onNew?.(); }}>New draft</button>{/if}
			<a href="/factory">Card factory</a>
			<button type="button" onclick={openSettings}>Settings</button>
			<button type="button" bind:this={helpTrigger} onclick={() => void showHelp(true)}>
				Help &amp; info
				<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="m6 4 4 4-4 4" /></svg>
			</button>
			{#if developerDraft}<a class="developer" href="/draft">Draft Mode <span>developer</span></a>{/if}
		{/if}
	</nav>
	<Settings bind:this={settings} showTrigger={false} />
	<BaseballGuide bind:this={guideDialog} showTrigger={false} showLineupStats />
	<UpdatesDialog bind:this={updates} />
</div>

<style>
	.site-menu { position: relative; }
	.menu-trigger { display: inline-flex; min-height: 2.75rem; align-items: center; gap: var(--space-2); padding-inline: var(--space-3); border-color: transparent; background: transparent; color: var(--muted); font-size: var(--text-sm); }
	.menu-trigger:hover:not(:disabled), .menu-trigger[aria-expanded='true'] { color: var(--text); background: var(--surface); }
	.menu-panel {
		position: absolute;
		z-index: 20;
		top: calc(100% + var(--space-1));
		right: 0;
		display: grid;
		min-width: 14rem;
		max-height: calc(100dvh - 5rem);
		overflow-y: auto;
		padding: var(--space-1);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--surface-raised);
		box-shadow: 0 1rem 2.5rem oklch(0% 0 0 / .4);
	}
	.menu-panel[hidden] { display: none; }
	.destinations {
		display: none;
		align-items: center;
		justify-content: space-between;
		border-bottom: 1px solid var(--border);
		margin-bottom: var(--space-1);
		padding-bottom: var(--space-1);
	}
	.menu-panel .destinations a { justify-content: center; padding-inline: var(--space-2); min-width: 2.75rem; }
	.menu-panel .back { justify-content: flex-start; color: var(--muted); }
	.menu-panel svg { stroke: currentColor; fill: none; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
	.menu-panel a, .menu-panel button {
		display: flex;
		min-height: 2.75rem;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--text);
		font: 600 var(--text-sm)/1.2 var(--font-control);
		letter-spacing: normal;
		text-align: left;
		text-decoration: none;
	}
	.menu-panel a:hover, .menu-panel button:hover:not(:disabled) { background: var(--surface-hover); }
	.menu-panel a[aria-current='page'] { color: var(--accent); }
	.developer span { color: var(--muted); font-size: var(--text-xs); }
</style>
