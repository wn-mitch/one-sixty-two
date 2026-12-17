<script module lang="ts">
	export interface SeasonsWorkshopProps {
		initial?: 'leaders' | 'club' | 'compare' | 'empty' | 'blocked';
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import SeasonLibrary from '#lib/components/SeasonLibrary.svelte';
	import Page from '#lib/components/Page.svelte';
	import type { LibraryView } from '#lib/game/library.ts';
	import { READ_SAVES_NOTICE } from '#lib/storage/db.ts';
	import { setGameOrigin } from '#lib/components/game-link.ts';
	import { SITE_ORIGIN } from '#lib/share/site-preview.ts';
	import SeriesWorkshop from './SeriesWorkshop.svelte';
	import type { SeriesRecord } from '#lib/game/series-history.ts';
	import type { Manifest, Profile } from '#lib/game/types.ts';
	import { getExampleSeries } from './series-fixtures.ts';
	import StoryFrame from './StoryFrame.svelte';

	let { initial = 'leaders' }: SeasonsWorkshopProps = $props();
	setGameOrigin(SITE_ORIGIN);
	let replay = $state.raw<readonly LibraryView[] | null>(null);
	let returnedSelection = $state.raw<string[] | null>(null);
	let notice = $state<string | null>(null);
	let saved: LibraryView[] = [];
	let entries = $state.raw<LibraryView[]>([]);
	let history = $state.raw<SeriesRecord[]>([]);
	let profiles = $state.raw<ReadonlyMap<string, readonly Profile[]>>(new Map());
	let manifest = $state.raw<Manifest | null>(null);
	let instance = $state(0);
	const selection = $derived(initial === 'club' ? saved.slice(0, 1).map(entry => entry.key) : initial === 'compare' ? saved.slice(0, 2).map(entry => entry.key) : []);
	let status = $state('');
	let loading = $state(true);
	let error = $state('');

	function reset(): void {
		entries = initial === 'empty' || initial === 'blocked' ? [] : saved;
		status = '';
		notice = initial === 'blocked' ? READ_SAVES_NOTICE : null;
		replay = null;
		returnedSelection = null;
		instance += 1;
	}

	function rename(entry: LibraryView, nickname: string): void {
		const trimmed = nickname.trim();
		entries = entries.map(item => {
			if (item.key !== entry.key) return item;
			const { nickname: _previous, ...rest } = item;
			return trimmed ? { ...rest, nickname: trimmed } : rest;
		});
		status = trimmed ? `Renamed to ${trimmed}.` : 'Nickname cleared.';
	}

	function remove(entry: LibraryView): void {
		entries = entries.filter(item => item.key !== entry.key);
		status = 'Season deleted.';
	}

	onMount(() => {
		void getExampleSeries()
			.then(value => {
				saved = value.library;
				history = value.history;
				profiles = value.libraryProfiles;
				manifest = value.manifest;
				reset();
			})
			.catch((reason: unknown) => { error = reason instanceof Error ? reason.message : 'Unable to prepare the example seasons.'; })
			.finally(() => { loading = false; });
	});
</script>

{#if replay}
	<SeriesWorkshop selected={replay} onBack={() => {
		returnedSelection = replay!.map(entry => entry.key);
		replay = null;
	}} />
{:else}
<StoryFrame onReset={reset} wide fixtureNotice="Sample teams and replay links. Reload page restores sample saves. Game links open a new tab.">
	<Page title="My teams">
		{#if loading}
			<p class="muted" role="status">Loading your seasons…</p>
		{:else if error}
			<p class="error" role="alert">{error}</p>
		{:else}
			{#key instance}
				<SeasonLibrary {entries} {history} {profiles} {manifest} {status} {notice} initialSelection={returnedSelection ?? selection} returnToReplay={returnedSelection !== null}
					onReload={() => { notice = null; entries = saved; }} onReplay={clubs => replay = clubs}
					onCopy={entry => status = `Example only: no replay link copied for ${entry.nickname ?? 'this season'}.`} onRename={rename} onDelete={remove} />
			{/key}
		{/if}
	</Page>
</StoryFrame>
{/if}
