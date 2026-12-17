<script module lang="ts">
	import type { LibraryView } from '#lib/game/library.ts';
	export interface SeriesWorkshopProps {
		initial?: 'setup' | 'saved-replay' | 'errors' | 'running' | 'results';
		selected?: readonly LibraryView[];
		onBack?: () => void;
	}
</script>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import SeriesResults from '#lib/components/SeriesResults.svelte';
	import SeriesSetup from '#lib/components/SeriesSetup.svelte';
	import SeriesProgress from '#lib/components/h2h/SeriesProgress.svelte';
	import type { SeriesClub, SeriesClubStatus } from '#lib/game/series-session.svelte.ts';
	import type { SeriesField } from '#lib/game/replay-link.ts';
	import type { SeriesTeamId } from '#lib/sim/series-types.ts';
	import { getExampleSeries, type ExampleSeries } from './series-fixtures.ts';
	import StoryFrame from './StoryFrame.svelte';

	let { initial = 'setup', selected, onBack }: SeriesWorkshopProps = $props();
	const EXAMPLE_LINK = 'https://example.invalid/r/';
	const blank = (): Record<SeriesTeamId, SeriesField> => ({ 'team-a': { link: '', name: '' }, 'team-b': { link: '', name: '' } });

	let series = $state.raw<ExampleSeries | null>(null);
	let loadError = $state('');
	let screen = $state<'setup' | 'results'>('setup');
	let fields = $state(blank());
	let fieldErrors = $state<Record<SeriesTeamId, string>>({ 'team-a': '', 'team-b': '' });
	let clubs = $state.raw<Record<SeriesTeamId, SeriesClub | null>>({ 'team-a': null, 'team-b': null });
	let clubStatus = $state<Record<SeriesTeamId, SeriesClubStatus>>({ 'team-a': 'empty', 'team-b': 'empty' });
	let running = $state(false);
	let stage = $state('');
	let progress = $state<Record<SeriesTeamId | 'series', number>>({ 'team-a': 0, 'team-b': 0, series: 0 });
	let copyStatus = $state('');

	function reset(): void {
		screen = initial === 'results' ? 'results' : 'setup';
		fields = blank();
		clubs = { 'team-a': null, 'team-b': null };
		clubStatus = { 'team-a': 'empty', 'team-b': 'empty' };
		fieldErrors = initial === 'errors'
			? { 'team-a': 'Paste a replay link.', 'team-b': 'Replay links must come from this site.' }
			: { 'team-a': '', 'team-b': '' };
		if (initial === 'errors') fields['team-b'].link = 'https://example.invalid/not-a-replay';
		running = initial === 'running';
		stage = running ? 'Replaying both regular seasons for seeding…' : '';
		progress = running ? { 'team-a': 118, 'team-b': 96, series: 0 } : { 'team-a': 0, 'team-b': 0, series: 0 };
		copyStatus = '';
		if (series) loadInitialClubs(series);
	}

	function choose(id: SeriesTeamId, entry: LibraryView): void {
		fields[id] = { link: `${EXAMPLE_LINK}${entry.key}`, name: entry.nickname ?? '' };
		fieldErrors[id] = '';
		if (!series) return;
		clubs = {
			...clubs,
			[id]: {
				source: 'saved',
				entry,
				draft: series.drafts[id],
				profiles: series.profiles[id],
				canonical: `${EXAMPLE_LINK}${entry.key}`,
				stadiumName: entry.stadium?.name ?? 'Home park unavailable'
			}
		};
		clubStatus[id] = 'ready';
	}

	function loadInitialClubs(value: ExampleSeries): void {
		const entries = value.library.filter(entry => entry.status === 'playable').slice(0, 2);
		if (selected) {
			// Each side must match the draft in the precomputed series.
			for (const [i, id] of (['team-a', 'team-b'] as const).entries()) {
				const saved = selected.find(entry => entry.key === entries[i].key);
				if (saved) choose(id, saved);
				else fields[id].link = `${EXAMPLE_LINK}${entries[i].key}`;
			}
			return;
		}
		if ((initial === 'saved-replay' || running) && entries[0]) choose('team-a', entries[0]);
		if (running && entries[1]) choose('team-b', entries[1]);
		else if (initial === 'saved-replay' && entries[1]) fields['team-b'].link = `${EXAMPLE_LINK}${entries[1].key}`;
	}

	function validateReplay(id: SeriesTeamId): void {
		const entry = series?.library.filter(entry => entry.status === 'playable')[id === 'team-a' ? 0 : 1];
		if (!series || !entry || fields[id].link !== `${EXAMPLE_LINK}${entry.key}`) {
			fieldErrors[id] = 'Use this side’s example replay link. Storybook does not fetch external replays.';
			clubStatus[id] = 'error';
			return;
		}
		fieldErrors[id] = '';
		clubs = {
			...clubs,
			[id]: { source: 'replay', entry: null, draft: series.drafts[id], profiles: series.profiles[id], canonical: fields[id].link, stadiumName: entry.stadium?.name ?? 'Home park unavailable' }
		};
		clubStatus[id] = 'ready';
	}

	function changeTeam(id: SeriesTeamId): void {
		clubs = { ...clubs, [id]: null };
		clubStatus[id] = 'empty';
	}

	/** Checks for a link in each field, then shows the precomputed example series; nothing is fetched. */
	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		fieldErrors = {
			'team-a': fields['team-a'].link.trim() ? '' : 'Paste a replay link.',
			'team-b': fields['team-b'].link.trim() ? '' : 'Paste a replay link.'
		};
		for (const id of ['team-a', 'team-b'] as const) if (!fieldErrors[id] && !clubs[id]) validateReplay(id);
		const invalid = (['team-a', 'team-b'] as const).find(id => fieldErrors[id]);
		if (invalid) {
			await tick();
			document.getElementById(`${invalid}-link`)?.focus();
			return;
		}
		if (!clubs['team-a'] || !clubs['team-b']) return;
		screen = 'results';
		await tick();
		document.getElementById('series-heading')?.focus();
	}

	function focusSetup(heading: HTMLHeadingElement) {
		if (onBack || series) heading.focus();
	}

	onMount(() => {
		reset();
		void getExampleSeries()
			.then(value => {
				series = value;
				loadInitialClubs(value);
			})
			.catch((reason: unknown) => { loadError = reason instanceof Error ? reason.message : 'Unable to prepare the example series.'; });
	});
</script>

<StoryFrame onReset={reset} wide fixtureNotice="Two synthetic clubs played through a real best-of-five. Links are examples; nothing is fetched, copied, or uploaded.">
	{#if onBack}<button type="button" class="secondary" onclick={onBack}>Back to My teams</button>{/if}
	{#if screen === 'results'}
		{#if series}
			<SeriesResults
				result={series.result}
				manifest={series.manifest}
				profiles={series.profiles}
				drafts={series.drafts}
				{copyStatus}
				onCopy={() => copyStatus = 'Example only: no series link copied.'}
				onAgain={() => { screen = 'setup'; copyStatus = ''; }}
			/>
		{:else if loadError}
			<p class="error" role="alert">{loadError}</p>
		{:else}
			<p class="muted" role="status">Playing the example best-of-five…</p>
		{/if}
	{:else if running}
		<div class="page">
			<h1>Best-of-five</h1>
			<SeriesProgress {stage} {progress} onCancel={() => { running = false; stage = 'Series cancelled.'; }} />
		</div>
	{:else}
		<div class="page">
			<h1 tabindex="-1" use:focusSetup>Head-to-head</h1>
			{#if stage}<p role="status">{stage}</p>{/if}
			<SeriesSetup
				{fields}
				{fieldErrors}
				{clubs}
				{clubStatus}
				manifest={series?.manifest ?? null}
				loading={!series}
				error={loadError}
				onValidate={validateReplay}
				onChange={changeTeam}
				onSubmit={submit}
			/>
		</div>
	{/if}
</StoryFrame>

<style>
	.page { display: grid; gap: var(--space-6); width: min(100%, 84rem); }
	h1 { margin: 0; font-size: var(--text-3xl); letter-spacing: -.03em; }
	.error { margin: 0; color: var(--error); }
</style>
