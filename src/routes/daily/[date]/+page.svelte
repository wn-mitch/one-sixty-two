<script lang="ts">
	import { page } from '$app/state';
	import MonthlyBoard from '#lib/components/MonthlyBoard.svelte';
	import TeamBadge from '#lib/components/TeamBadge.svelte';
	import WinChart from '#lib/components/WinChart.svelte';
	import { dailyDate, dailyLabel } from '#lib/game/daily.ts';
	import { loadMonthly, monthLabel, monthOf, type MonthlyView } from '#lib/game/monthly.ts';
	import { dailyEntry, deviceToken, loadDailyBoard, reportDailyName, type DailyBoardView } from '#lib/game/standings.ts';
	import { loadMedia } from '#lib/media/client.ts';
	import type { MediaManifest } from '#lib/media/types.ts';
	import { deviceDb } from '#lib/storage/db.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const label = $derived(dailyLabel(data.date));
	/** `?board=month` shows the date's month on the Ball Knower board. */
	const monthly = $derived(page.url.searchParams.get('board') === 'month');
	/** `?kind=event` shows the day's themed event board instead of the classic daily's. */
	const kind = $derived(!monthly && page.url.searchParams.get('kind') === 'event' ? 'event' as const : 'classic' as const);
	const month = $derived(monthOf(data.date));
	const title = $derived(monthly ? `${monthLabel(month)} Ball Knower board | 162-0` : kind === 'event' ? `Event ${label} board | 162-0` : `Daily ${label} board | 162-0`);
	const description = $derived(`The best verified runs of the ${label} daily on 162-0, and how every run that day finished.`);
	const canonical = $derived(`https://162-0.dev/daily/${data.date}`);

	let view = $state<DailyBoardView | null>(null);
	let error = $state('');
	/** This device's own entry that day; only a device with a counted run may report names. */
	let mine = $state<string | null>(null);
	let reported = $state(new Set<string>());
	let reportError = $state('');
	let request = 0;
	let monthView = $state<MonthlyView | null>(null);
	let monthError = $state('');
	let monthRequest = 0;
	let media = $state<MediaManifest | null>(null);
	let dailyBoardEl = $state<HTMLOListElement>();
	let myDailyRowVisible = $state(true);
	/** `/daily` reopens today's finished run, so only today's board links back to its results. */
	const backToResults = $derived(mine !== null && data.date === dailyDate());
	const myDailyIndex = $derived(mine && view ? view.board.findIndex(row => row.entry === mine) : -1);
	const myDailyRow = $derived(myDailyIndex >= 0 && view ? view.board[myDailyIndex] : null);
	const count = (value: number) => value.toLocaleString('en-US');
	const signed = (value: number) => value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '±0';

	function jumpToMyDaily(): void {
		const row = dailyBoardEl?.querySelector<HTMLElement>('li.mine');
		if (!row) return;
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		row.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
	}

	$effect(() => {
		if (monthly || !dailyBoardEl || !myDailyRow) {
			myDailyRowVisible = true;
			return;
		}
		const row = dailyBoardEl.querySelector<HTMLElement>('li.mine');
		if (!row || typeof IntersectionObserver === 'undefined') {
			myDailyRowVisible = true;
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => { myDailyRowVisible = entries[0]?.isIntersecting ?? true; },
			{ threshold: 0.1 }
		);
		observer.observe(row);
		return () => observer.disconnect();
	});

	async function load(date: string, which: 'classic' | 'event'): Promise<void> {
		const current = ++request;
		error = '';
		const [boardResult, entryResult] = await Promise.allSettled([
			loadDailyBoard(date, location.origin, fetch, which),
			deviceDb().then(({ db }) => dailyEntry(db, date, which))
		]);
		if (current !== request) return;
		mine = entryResult.status === 'fulfilled' ? entryResult.value : null;
		if (boardResult.status === 'fulfilled') {
			view = boardResult.value;
		} else {
			view = null;
			const caught = boardResult.reason;
			error = caught instanceof Error ? caught.message : 'The board could not be loaded.';
		}
	}

	async function report(entry: string): Promise<void> {
		reportError = '';
		try {
			await reportDailyName((await deviceDb()).db, data.date, entry, location.origin);
			reported = new Set([...reported, entry]);
		} catch (caught) {
			reportError = caught instanceof Error ? caught.message : 'The report could not be sent. Please retry.';
		}
	}

	async function loadMonth(value: string): Promise<void> {
		const current = ++monthRequest;
		monthError = '';
		try {
			// A device with no daily that month gets the board alone.
			const token = await deviceDb().then(({ db }) => deviceToken(db)).catch(() => null);
			const view = await loadMonthly(value, location.origin, token);
			if (current === monthRequest) monthView = view;
		} catch (caught) {
			if (current !== monthRequest) return;
			monthView = null;
			monthError = caught instanceof Error ? caught.message : 'The board could not be loaded.';
		}
	}

	$effect(() => {
		let disposed = false;
		void loadMedia().then(value => { if (!disposed) media = value; }).catch(() => {});
		return () => { disposed = true; };
	});

	$effect(() => {
		const date = data.date;
		const which = kind;
		if (monthly) return;
		view = null;
		void load(date, which);
		return () => { request++; };
	});

	$effect(() => {
		const value = month;
		if (!monthly) return;
		if (monthView?.month !== value) monthView = null;
		void loadMonth(value);
		return () => { monthRequest++; };
	});
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={canonical} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={canonical} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
</svelte:head>

<main class="board-page" class:monthly-wide={monthly}>
	<header>
		{#if backToResults}<a class="back desktop-back" href={kind === 'event' ? '/daily?kind=event' : '/daily'}><span aria-hidden="true">‹</span> Back to results</a>{/if}
		<h1>{monthly ? 'Ball Knower' : kind === 'event' ? 'Event leaderboard' : 'Daily leaderboard'}</h1>
		<nav class="tabs" aria-label="Board">
			<a href={`/daily/${data.date}`} aria-current={monthly || kind === 'event' ? undefined : 'page'}>{label}</a>
			<a href={`/daily/${data.date}?kind=event`} aria-current={kind === 'event' ? 'page' : undefined}>Event</a>
			<a href={`/daily/${data.date}?board=month`} aria-current={monthly ? 'page' : undefined}>{monthLabel(month, true)} · Ball Knower</a>
		</nav>
		{#if monthly}
			{#if monthView}<p class="lede">{monthView.total === 0 ? 'No one has played yet.' : monthView.preliminary ? `${count(monthView.total)} ${monthView.total === 1 ? 'player' : 'players'} so far.` : `${count(monthView.total)} ranked${monthView.final ? '' : ' so far'}.`}</p>{/if}
		{:else if view}
			<p class="lede">{view.total === 0 ? 'No runs yet.' : `${count(view.total)} ${kind === 'event' ? 'event' : 'daily'} ${view.total === 1 ? 'run' : 'runs'}${view.final ? '' : ' so far'}.`} Entries appear once verified automatically.</p>
		{/if}
	</header>

	{#if monthly}
		{#if monthError}
			<p class="error" role="alert">{monthError}</p>
			<button class="secondary" type="button" onclick={() => void loadMonth(month)}>Retry</button>
		{:else if !monthView}
			<p class="muted" role="status">Loading the board…</p>
		{:else}
			<MonthlyBoard view={monthView} today={dailyDate()} {media} />
		{/if}
	{:else if error}
		<p class="error" role="alert">{error}</p>
		<button class="secondary" type="button" onclick={() => void load(data.date, kind)}>Retry</button>
	{:else if !view}
		<p class="muted" role="status">Loading the board…</p>
	{:else}
		{#if view.total > 1}
			<section class="stand-card" aria-label="How every run finished">
				{#if myDailyRow}
					<div class="stand-head"><span class="stand-rank">You: <em>#{myDailyIndex + 1}</em> · {myDailyRow.wins}–{myDailyRow.losses}</span></div>
				{/if}
				<WinChart distribution={view.distribution} wins={myDailyRow?.wins ?? null} subject="Daily runs" />
			</section>
		{/if}
		{#if view.board.length}
			<ol class="board" bind:this={dailyBoardEl} aria-label={`Daily ${label} board`}>
				{#each view.board as row, index (row.entry)}
					<li class:mine={row.entry === mine}>
						<details class="row-disclosure">
							<summary class="row-main">
								<span class="place" class:p1={index === 0} class:p2={index === 1} class:p3={index === 2}>#{index + 1}</span>
								<span class="who">
									<span class="name-line">
										<TeamBadge team={row.team} {media} /><span class="name" class:anonymous={!row.name}>{row.name ?? 'Anonymous'}</span>{#if row.entry === mine}<span class="you">You</span>{/if}
									</span>
								</span>
								<span class="record" aria-label={`${row.wins} wins, ${row.losses} losses, run difference ${signed(row.runDiff)}${index > 0 && view.board[0].wins > row.wins ? `, ${view.board[0].wins - row.wins} games behind` : ''}`}>
									<b>{row.wins}–{row.losses}</b>
									<small><span class:pos={row.runDiff > 0} class:neg={row.runDiff < 0}>{signed(row.runDiff)}</span>{#if view.board[0].wins > row.wins}<span class="gb">· {view.board[0].wins - row.wins} GB</span>{/if}</small>
								</span>
								<span class="row-chev" aria-hidden="true">›</span>
							</summary>
							<div class="row-drawer">
								<div class="row-actions">
									<a class="replay-btn" href={`/r/${row.replayId}`} aria-label={`Replay ${row.name ?? 'Anonymous'}’s season`}>
										<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><polygon points="4 2.5 13 8 4 13.5 4 2.5"></polygon></svg>
										<span>Replay season</span>
									</a>
									{#if row.name && mine && row.entry !== mine && !view.final}
										{#if reported.has(row.entry)}<span class="muted reported-tag">Reported</span>
										{:else}<button class="report" type="button" aria-label={`Report the name ${row.name}`} onclick={() => void report(row.entry)}>Report name</button>{/if}
									{/if}
								</div>
							</div>
						</details>
					</li>
				{/each}
			</ol>
			{#if reportError}<p class="error" role="alert">{reportError}</p>{/if}
		{:else}
			<p class="muted">{view.total ? 'Checking today’s top runs.' : kind === 'event' ? 'Nobody has finished this event yet.' : 'Nobody has finished this daily yet.'}</p>
		{/if}
		<p class="rules muted">Names follow the <a href="/conduct">board name rules</a>.</p>
	{/if}

	{#if !monthly && myDailyRow && !myDailyRowVisible}
		<div class="sticky-you" role="region" aria-label="Your standing">
			<div class="sy-info">
				<span class="sy-rank">Your standing · #{myDailyIndex + 1}</span>
				<span class="sy-rec">{myDailyRow.wins}–{myDailyRow.losses} ({signed(myDailyRow.runDiff)})</span>
			</div>
			<button type="button" class="sy-jump" onclick={jumpToMyDaily}>Jump to me</button>
		</div>
	{/if}

	<nav class="mobile-dock" aria-label="Leaderboard quick actions">
		{#if backToResults}
			<a class="dock-btn" href={kind === 'event' ? '/daily?kind=event' : '/daily'}><span aria-hidden="true">‹</span><span>Back to results</span></a>
		{:else}
			<a class="dock-btn" href={kind === 'event' ? '/daily?kind=event' : '/daily'}><span aria-hidden="true">‹</span><span>{kind === 'event' ? 'Today’s event' : 'Today’s daily'}</span></a>
		{/if}
		{#if !monthly && myDailyRow}
			<button type="button" class="dock-btn primary" onclick={jumpToMyDaily}><span>Jump to You</span><span aria-hidden="true">↓</span></button>
		{:else if monthly}
			<a class="dock-btn primary" href={`/daily/${data.date}`}><span>Daily · {label}</span><span aria-hidden="true">›</span></a>
		{:else}
			<a class="dock-btn primary" href={`/daily/${data.date}?board=month`}><span>Ball Knower</span><span aria-hidden="true">›</span></a>
		{/if}
	</nav>
</main>

<style>
	.board-page { width: min(100%, 44rem); margin-inline: auto; padding: var(--space-6) 0 var(--space-16); display: grid; gap: var(--space-5); }
	.board-page.monthly-wide { width: min(100%, 68rem); }
	.back { display: inline-flex; align-items: center; gap: var(--space-1); min-height: 2.75rem; margin-bottom: var(--space-2); font-weight: 700; }
	h1 { margin: 0; font-size: clamp(var(--text-2xl), 7vw, var(--text-3xl)); }
	.lede { margin: var(--space-2) 0 0; color: var(--muted); font-size: var(--text-sm); }
	.tabs { display: grid; grid-template-columns: 1fr 1fr auto; gap: 0; margin-top: var(--space-3); border-bottom: 1px solid var(--border); }
	.tabs a { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0 var(--space-2); color: var(--muted); font-size: var(--text-sm); font-weight: 650; text-decoration: none; border-bottom: 2px solid transparent; margin-bottom: -1px; text-align: center; white-space: nowrap; }
	.tabs a[aria-current='page'] { color: var(--text); border-bottom-color: var(--accent); }

	.stand-card { display: grid; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
	.stand-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
	.stand-rank { font-size: var(--text-sm); font-weight: 600; color: var(--text); }
	.stand-rank em { font-style: normal; color: var(--accent); font-weight: 800; }

	.board { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
	.board li {
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		scroll-margin-block: 5rem;
	}
	.board li.mine {
		background: color-mix(in oklch, var(--accent) 8%, var(--surface));
		border-color: color-mix(in oklch, var(--accent) 42%, var(--border));
	}
	.row-disclosure { display: grid; }
	.row-main {
		list-style: none;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		gap: 10px;
		align-items: center;
		min-height: 3.25rem;
		padding: 10px 14px;
		cursor: pointer;
	}
	.row-main::-webkit-details-marker { display: none; }
	.row-chev { color: var(--muted); font-size: var(--text-lg); line-height: 1; transition: rotate 150ms; }
	.row-disclosure[open] .row-chev { rotate: 90deg; }
	.row-drawer {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-2) 14px 12px;
		border-top: 1px solid var(--border);
	}
	.place {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 7px;
		background: var(--surface-raised);
		font-size: var(--text-xs);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.place.p1 { background: oklch(78% .12 85 / .16); color: oklch(82% .13 85); border: 1px solid oklch(78% .12 85 / .38); }
	.place.p2 { background: oklch(82% .01 255 / .14); color: oklch(86% .01 255); border: 1px solid oklch(82% .01 255 / .32); }
	.place.p3 { background: oklch(70% .10 55 / .16); color: oklch(76% .11 55); border: 1px solid oklch(70% .10 55 / .38); }
	.board li.mine .place { background: var(--accent); color: var(--background); border-color: transparent; }

	.who { display: grid; gap: 2px; min-width: 0; }
	.name-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
	.name { font-weight: 700; overflow-wrap: anywhere; }
	.name.anonymous { color: var(--muted); font-weight: 500; }
	.you { padding: 2px 6px; border-radius: 4px; background: var(--accent); color: var(--background); font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; line-height: 1.2; }

	.record { display: grid; justify-items: end; gap: 1px; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.record b { font-weight: 800; font-size: var(--text-base); line-height: 1.2; }
	.record small { color: var(--muted); font-size: var(--text-xs); font-weight: 650; }
	.record small .pos { color: var(--success); }
	.record small .neg { color: var(--error); }
	.record .gb { margin-left: 0.35em; }

	.row-actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		font-size: var(--text-xs);
	}
	.replay-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 2.25rem;
		padding: 0 12px;
		border-radius: 6px;
		background: var(--surface-raised);
		color: var(--text);
		font-weight: 650;
		text-decoration: none;
	}
	.replay-btn:hover { background: var(--surface-hover); }
	.replay-btn svg { width: 12px; height: 12px; fill: currentColor; }
	.report { display: inline-flex; align-items: center; min-height: 2.25rem; padding: 0 6px; border: 0; background: none; color: var(--muted); text-decoration: underline; font: inherit; cursor: pointer; }
	.reported-tag { font-size: var(--text-xs); }

	.rules { margin: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); font-size: var(--text-xs); }
	.error { color: var(--error); }

	.sticky-you {
		position: fixed;
		z-index: 25;
		left: var(--space-3);
		right: var(--space-3);
		bottom: calc(4.75rem + env(safe-area-inset-bottom));
		max-width: 44rem;
		margin-inline: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: 10px 14px;
		border: 1px solid color-mix(in oklch, var(--accent) 50%, var(--border));
		border-radius: 10px;
		background: color-mix(in oklch, var(--background) 94%, black);
		box-shadow: 0 8px 24px oklch(5% .01 255 / .65);
		backdrop-filter: blur(.5rem);
	}
	.sy-info { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; min-width: 0; }
	.sy-rank { font-size: var(--text-xs); font-weight: 800; color: var(--accent); }
	.sy-rec { font-size: var(--text-sm); font-weight: 700; font-variant-numeric: tabular-nums; }
	.sy-jump {
		flex: none;
		min-height: 2.25rem;
		padding: 0 12px;
		border: 0;
		border-radius: 6px;
		background: var(--accent);
		color: var(--background);
		font-size: var(--text-xs);
		font-weight: 800;
	}

	.mobile-dock { display: none; }

	@media (min-width: 40.0625rem) {
		.tabs { display: flex; gap: var(--space-1); }
		.tabs a { justify-content: flex-start; }
		.sticky-you { bottom: var(--space-4); }
	}
	@media (max-width: 40rem) {
		.board-page { padding-top: var(--space-4); padding-bottom: calc(6.5rem + env(safe-area-inset-bottom)); }
		.desktop-back { display: none; }
		.mobile-dock {
			position: fixed;
			z-index: 30;
			inset-inline: 0;
			bottom: 0;
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-2);
			padding: var(--space-2) var(--space-3) calc(var(--space-2) + env(safe-area-inset-bottom));
			background: color-mix(in oklch, var(--background) 96%, transparent);
			border-top: 1px solid var(--border);
			backdrop-filter: blur(.65rem);
		}
		.dock-btn {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			min-height: 2.75rem;
			padding: 0 var(--space-3);
			border: 1px solid var(--border);
			border-radius: 7px;
			background: var(--surface-raised);
			color: var(--text);
			font-family: var(--font-control);
			font-size: var(--text-sm);
			font-weight: 650;
			text-decoration: none;
		}
		.dock-btn.primary {
			border-color: color-mix(in oklch, var(--accent) 45%, var(--border));
			color: var(--accent);
		}
	}
</style>
