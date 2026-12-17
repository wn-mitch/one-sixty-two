<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { acceptChallenge, claimChallenge } from '#lib/game/challenge.ts';
	import { dailyDate, dailySeed } from '#lib/game/daily.ts';
	import { loadManifest } from '#lib/game/data.ts';
	import { restoreDraft } from '#lib/game/persistence.ts';
	import { deviceDb } from '#lib/storage/db.ts';
	import { draftProgress } from '#lib/game/format.ts';
	import ConfirmNewDraft from '#lib/components/ConfirmNewDraft.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let notice = $state('');
	let checking = $state(true);
	let confirmNew = $state(false);
	/** The unfinished draft on this device, which can answer the challenge instead of a fresh one. */
	let inProgress = $state<{ seed: number; label: string } | null>(null);

	onMount(() => {
		// A daily challenge is answered with today's daily, never with a Classic draft in progress.
		if (data.daily || !data.record) return;
		let live = true;
		void loadManifest().then(async manifest => {
			const saved = await restoreDraft((await deviceDb()).db, manifest);
			if (!live) return;
			if (saved.kind === 'unavailable') notice = saved.message;
			if (saved.kind === 'valid') {
				if (saved.phase === 'results') notice = 'Your last season still needs saving. Return to Play to recover it first.';
				else inProgress = { seed: saved.draft.seed, label: draftProgress(saved.draft) };
			}
		}).catch(() => {
			if (live) notice = 'Couldn’t check this device for a saved draft. Reload to try again.';
		}).finally(() => { if (live) checking = false; });
		return () => { live = false; };
	});

	/**
	 * Accepting stores the challenge, then either resumes the draft in progress for it or opens a fresh stadium deck.
	 * A daily challenge binds to today's daily, whose seed the date fixes, and starts, resumes or reopens that run.
	 */
	async function accept(useCurrent: boolean): Promise<void> {
		if (!data.record) return;
		if (!acceptChallenge({ replayId: data.replayId, ...data.record })) {
			notice = 'This browser blocked storage, so the series offer will not appear after your season. You can still draft and use their replay link in My teams.';
			return;
		}
		if (data.daily) {
			claimChallenge(dailySeed(dailyDate(), data.daily));
			await goto(data.daily === 'event' ? '/daily?kind=event&play=1' : '/daily?play=1');
		} else if (useCurrent && inProgress) {
			claimChallenge(inProgress.seed);
			await goto('/classic?resume=1');
		} else {
			await goto('/classic?new=1');
		}
	}
</script>

<svelte:head>
	<title>{data.title}</title>
	<meta name="description" content={data.description} />
	<link rel="canonical" href={data.canonical} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={data.canonical} />
	<meta property="og:title" content={data.title} />
	<meta property="og:description" content={data.description} />
	<meta name="twitter:card" content={data.image ? 'summary_large_image' : 'summary'} />
	<meta name="twitter:title" content={data.title} />
	<meta name="twitter:description" content={data.description} />
	{#if data.image}
		<meta property="og:image" content={data.image.url} />
		<meta property="og:image:width" content={String(data.image.width)} />
		<meta property="og:image:height" content={String(data.image.height)} />
		<meta property="og:image:type" content={data.image.type} />
		<meta property="og:image:alt" content={data.image.alt} />
		<meta name="twitter:image" content={data.image.url} />
		<meta name="twitter:image:alt" content={data.image.alt} />
	{/if}
</svelte:head>

<main class="challenge">
	{#if data.record}
		<p class="eyebrow">You’ve been challenged</p>
		<h1>Beat {data.record.wins}–{data.record.losses}</h1>
		<p class="lede muted">{data.daily ? `Use today’s ${data.daily === 'event' ? 'event' : 'daily'} attempt to answer this challenge.` : 'Draft a team to beat this record.'} Then play a best-of-five against their team.</p>
		{#if data.poster}<img src={data.poster.url} width={data.poster.width} height={data.poster.height} alt={data.poster.alt} />{/if}
		<div class="actions">
			{#if data.daily}
				<button class="primary" type="button" onclick={() => void accept(false)}>{data.daily === 'event' ? 'Open event' : 'Open daily'}</button>
			{:else if checking}
				<p class="muted" role="status">Checking for a saved draft…</p>
			{:else if notice}
				<a class="button primary" href="/">Go to Play</a>
			{:else if inProgress}
				<p class="in-progress" id="draft-progress">Classic · {inProgress.label}</p>
				<button class="primary" type="button" aria-describedby="draft-progress" onclick={() => void accept(true)}>Resume draft</button>
				<button class="secondary" type="button" onclick={() => confirmNew = true}>New draft</button>
				<ConfirmNewDraft open={confirmNew} onKeep={() => confirmNew = false} onConfirm={() => { confirmNew = false; void accept(false); }} />
			{:else}
				<button class="primary" type="button" onclick={() => void accept(false)}>Start draft</button>
			{/if}
			<a class="see-season" href="/r/{data.replayId}">Watch season replay</a>
		</div>
		{#if notice}<p class="notice" role="status">{notice}</p>{/if}
	{:else}
		<h1>Challenge not found</h1>
		<p class="lede muted">This challenge link has expired or was made with an older version of the game.</p>
		<div class="actions"><a class="button primary" href="/">Go to Play</a></div>
	{/if}
</main>

<style>
	.challenge { display: grid; justify-items: center; gap: var(--space-4); width: min(100%, 30rem); margin-inline: auto; padding-block: var(--space-8); text-align: center; }
	.eyebrow { margin: 0; color: var(--accent); font-size: var(--text-xs); font-weight: 750; letter-spacing: .08em; text-transform: uppercase; }
	/* The record leads: 800 with even digit widths and a little tracking keeps "141–21" from running together. */
	h1 { margin: 0; font: italic 800 clamp(2.75rem, 12vw, 4.5rem) / .95 'Barlow Condensed', sans-serif; font-variant-numeric: tabular-nums; letter-spacing: .02em; text-transform: uppercase; }
	.lede { margin: 0; max-width: 34ch; }
	img { width: 100%; height: auto; border-radius: var(--radius-lg); }
	.actions { display: grid; justify-items: center; gap: var(--space-3); width: 100%; }
	.actions .primary { width: 100%; min-height: 3.25rem; font-size: var(--text-lg); }
	.actions .secondary { width: 100%; min-height: 2.75rem; }
	.in-progress { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	.see-season { display: inline-flex; align-items: center; min-height: 44px; color: var(--muted); font-weight: 650; }
	.notice { margin: 0; font-size: var(--text-sm); }
</style>
