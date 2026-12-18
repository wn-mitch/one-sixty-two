<script lang="ts">
	import { page } from '$app/state';
	import MonthlyBoard from '#lib/components/MonthlyBoard.svelte';
	import TeamBadge from '#lib/components/TeamBadge.svelte';
	import WinChart from '#lib/components/WinChart.svelte';
	import { dailyDate, dailyLabel } from '#lib/game/daily.ts';
	import { loadMonthly, MONTH_BEST, monthLabel, monthOf, type MonthlyView } from '#lib/game/monthly.ts';
	import { dailyEntry, deviceToken, loadDailyBoard, reportDailyName, type DailyBoardView } from '#lib/game/standings.ts';
	import { loadMedia, selectPhoto } from '#lib/media/client.ts';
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
	const mode = $derived(kind === 'event' ? 'Event' : 'Daily');
	const heading = $derived(monthly ? 'Ball Knower' : `${mode} leaderboard`);
	const period = $derived(monthly ? monthLabel(month) : `${label}, ${data.date.slice(0, 4)}`);
	const title = $derived(`${heading} · ${period} | 162-0`);
	const description = $derived(monthly
		? `Monthly standings for ${period}. Total wins from your best ${MONTH_BEST} verified Daily runs.`
		: `See the ${period} ${mode} standings and replay verified seasons.`);
	const canonical = $derived(`https://162-0.dev/daily/${data.date}${monthly ? '?board=month' : kind === 'event' ? '?kind=event' : ''}`);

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
	let boardPage: HTMLElement;
	let currentRow = $state<HTMLElement>();
	let rowVisible = $state(true);
	/** `/daily` reopens today's finished run, so only today's board links back to its results. */
	const backToResults = $derived(!monthly && mine !== null && data.date === dailyDate());
	const playHref = $derived(kind === 'event'
		? backToResults ? '/daily?kind=event' : '/daily?kind=event&play=1'
		: backToResults ? '/daily' : '/daily?play=1');
	const myDailyIndex = $derived(mine && view ? view.board.findIndex(row => row.entry === mine) : -1);
	const myDailyRow = $derived(myDailyIndex >= 0 && view ? view.board[myDailyIndex] : null);
	const count = (value: number) => value.toLocaleString('en-US');
	const signed = (value: number) => value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '±0';

	function jumpToMe(): void {
		if (!currentRow) return;
		const target = currentRow.querySelector('summary') ?? currentRow;
		if (target === currentRow) target.tabIndex = -1;
		target.focus({ preventScroll: true });
		currentRow.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
	}

	$effect(() => {
		const entry = monthly ? monthView?.me?.entry : myDailyRow?.entry;
		const row = entry ? boardPage.querySelector<HTMLElement>('li[aria-current="true"]') : null;
		currentRow = row ?? undefined;
		rowVisible = true;
		if (!row) return;
		const observer = new IntersectionObserver(([item]) => { rowVisible = item.isIntersecting; }, {
			rootMargin: '0px 0px -72px 0px'
		});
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
		mine = null;
		reportError = '';
		void load(date, which);
		return () => { request++; };
	});

	$effect(() => {
		const value = month;
		if (!monthly) return;
		monthView = null;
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

<main class="board-page" class:monthly-wide={monthly} bind:this={boardPage}>
	<header>
		<a class="back desktop-back" href={playHref}>{#if backToResults}<span aria-hidden="true">‹</span> Back to results{:else}Today’s {mode}{/if}</a>
		<p class="period">{period}</p>
		<h1>{heading}</h1>
		<nav class="tabs" aria-label="Board">
			<a href={`/daily/${data.date}`} aria-current={monthly || kind === 'event' ? undefined : 'page'}>Daily</a>
			<a href={`/daily/${data.date}?kind=event`} aria-current={kind === 'event' ? 'page' : undefined}>Event</a>
			<a href={`/daily/${data.date}?board=month`} aria-current={monthly ? 'page' : undefined}>Ball Knower</a>
		</nav>
		{#if monthly}
			<p class="lede">Monthly standings count wins from your best {MONTH_BEST} verified Daily runs. Event runs don’t count.</p>
		{:else if view?.board.length}
			<p class="lede">{count(view.total)} {view.total === 1 ? 'run' : 'runs'}{view.final ? ' · Final' : ' so far'}. Only verified runs appear below.</p>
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
				<WinChart distribution={view.distribution} wins={myDailyRow?.wins ?? null} subject={`${mode} runs`} />
			</section>
		{/if}
		{#if view.board.length}
			<ol class="board" aria-label={`${mode} ${label} board`}>
				{#each view.board as row, index (row.entry)}
					<li class:mine={row.entry === mine} aria-current={row.entry === mine ? 'true' : undefined}>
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
								{#if row.runsFor != null && row.runsAgainst != null}
									<dl class="run-totals">
										<div><dt>Runs scored</dt><dd>{row.runsFor.toLocaleString('en-US')}</dd></div>
										<div><dt>Runs allowed</dt><dd>{row.runsAgainst.toLocaleString('en-US')}</dd></div>
									</dl>
								{/if}
								{#if row.topWar?.length}
									<p class="war-heading">Top cards · estimated season WAR</p>
									<ol class="war-leaders" aria-label="Top cards by estimated season WAR">
										{#each row.topWar as card (card.seasonId)}
											{@const photo = selectPhoto(media, card.playerId, card.year, card.franchiseId)}
												<li>
													{#if photo}<img src={photo.url} alt="" width="28" height="34" loading="lazy" />{/if}
													<span><strong>{card.name}</strong><small>{card.year} · {card.slot}</small></span>
													<b>{card.war.toFixed(2)}</b>
												</li>
										{/each}
									</ol>
								{/if}
								<div class="row-actions">
									{#if row.replayId}
										<a class="replay-btn" href={`/r/${row.replayId}`} aria-label={`Replay ${row.name ?? 'Anonymous'}’s season`}>
											<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><polygon points="4 2.5 13 8 4 13.5 4 2.5"></polygon></svg>
											<span>Replay season</span>
										</a>
									{:else}
										<span class="muted">Replay unavailable for this version.</span>
									{/if}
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
			<p class="muted" role="status">
				{#if view.final}No verified {mode} runs on {label}.
				{:else if view.total}Checking {view.total === 1 ? 'the first run' : 'the top runs'}. Verified scores will appear here.
				{:else}No {mode} runs yet.{/if}
			</p>
		{/if}
		<p class="rules muted">Names follow the <a href="/conduct">board name rules</a>.</p>
	{/if}

	<nav class="mobile-dock" class:show-jump={currentRow && !rowVisible} aria-label="Leaderboard quick actions">
		<a class="dock-btn play" href={playHref}>{backToResults ? 'Back to results' : `Today’s ${mode}`}</a>
		{#if currentRow && !rowVisible}
			<button type="button" class="dock-btn primary" onclick={jumpToMe}>Jump to me{#if !monthly} · #{myDailyIndex + 1}{:else if monthView?.me?.ranked} · #{monthView.me.place}{/if}</button>
		{:else if monthly}
			<a class="dock-btn primary" href={`/daily/${data.date}`}>Daily · {label}</a>
		{:else}
			<a class="dock-btn primary" href={`/daily/${data.date}?board=month`}>Ball Knower</a>
		{/if}
	</nav>
</main>

<style>
	.board-page { width: min(100%, 44rem); margin-inline: auto; padding: var(--space-6) 0 var(--space-16); display: grid; gap: var(--space-5); }
	.board-page.monthly-wide { width: min(100%, 68rem); }
	.back { display: inline-flex; align-items: center; gap: var(--space-1); min-height: 2.75rem; margin-bottom: var(--space-2); font-weight: 700; }
	h1 { margin: 0; font-size: clamp(var(--text-2xl), 7vw, var(--text-3xl)); }
	.period { margin: 0; color: var(--accent); font-weight: 700; }
	.board-page :global(:is(a, button, summary, li[aria-current])) { scroll-margin-block: 5rem; }
	.lede { margin: var(--space-2) 0 0; color: var(--muted); font-size: var(--text-sm); }
	.tabs { display: grid; grid-template-columns: 1fr 1fr auto; gap: 0; margin-top: var(--space-3); border-bottom: 1px solid var(--border); }
	.tabs a { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0 var(--space-2); color: var(--muted); font-size: var(--text-sm); font-weight: 650; text-decoration: none; border-bottom: 2px solid transparent; margin-bottom: -1px; text-align: center; white-space: nowrap; }
	.tabs a[aria-current='page'] { color: var(--text); border-bottom-color: var(--accent); }

	.stand-card { display: grid; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
	.stand-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
	.stand-rank { font-size: var(--text-sm); font-weight: 600; color: var(--text); }
	.stand-rank em { font-style: normal; color: var(--accent); font-weight: 800; }

	.board { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
	.board > li {
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		scroll-margin-block: 5rem;
	}
	.board > li.mine {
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

	.run-totals { display: flex; gap: var(--space-5); margin: 0 0 var(--space-3); }
	.run-totals dt, .war-leaders small { color: var(--muted); font-size: var(--text-xs); }
	.run-totals dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
	.war-heading { margin: 0 0 var(--space-2); color: var(--muted); font-size: var(--text-xs); }
	.war-leaders { list-style: none; padding: 0; margin: 0 0 var(--space-3); }
	.war-leaders li { display: flex; align-items: center; gap: var(--space-2); padding-block: 4px; border-top: 1px solid var(--border); font-size: var(--text-sm); }
	.war-leaders img { flex: none; object-fit: cover; border-radius: 3px; }
	.war-leaders span { flex: 1; }
	.war-leaders small { display: block; }
	.war-leaders b { font-variant-numeric: tabular-nums; }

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

	.mobile-dock { display: none; }

	@media (min-width: 40.0625rem) {
		.tabs { display: flex; gap: var(--space-1); }
		.tabs a { justify-content: flex-start; }
		.mobile-dock.show-jump { display: flex; position: sticky; bottom: var(--space-4); justify-self: end; }
		.mobile-dock .play { display: none; }
	}
	@media (max-width: 40rem) {
		.board-page { padding-block: var(--space-4) 0; }
		.desktop-back { display: none; }
		:global(body:has(agentation-toolbar)) .mobile-dock { padding-right: 3.5rem; }
		.mobile-dock {
			position: sticky;
			z-index: 30;
			bottom: 0;
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-2);
			padding: var(--space-2) 0 calc(var(--space-2) + env(safe-area-inset-bottom));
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
			padding: 0 var(--space-1);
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
