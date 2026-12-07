<script lang="ts">
	import { dailyLabel } from '../game/daily.ts';
	import { MONTH_BEST, MONTHLY_BOARD_SIZE, monthLabel, standingLines, type MonthlyRun, type MonthlyView } from '../game/monthly.ts';
	import type { MediaManifest } from '../media/types.ts';
	import TeamBadge from './TeamBadge.svelte';
	import { countUp } from './count-up.ts';

	/**
	 * A month's Ball Knower board: a collectible 10-slot stamp card showing this device's best
	 * `MONTH_BEST` dailies (lit chartreuse pills for counted runs, pulsing dashed slots for checking,
	 * recessed empty slots to fill, and muted chips for runs outside the top 10), paired with the
	 * ranked monthly leaderboard and Top 10 share-plate cutoff.
	 */
	let { view, today, media = null }: { view: MonthlyView; today: string; media?: MediaManifest | null } = $props();
	const me = $derived(view.me);
	const lines = $derived(me ? standingLines(me, view.month, today) : null);
	const counted = $derived(me?.runs.filter(run => run.best) ?? []);
	const checking = $derived(me?.runs.filter(run => !run.best && run.state === 'checking') ?? []);
	const dropped = $derived(me?.runs.filter(run => !run.best && run.state !== 'checking') ?? []);
	const signed = (value: number) => value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '±0';

	const SHARE_PLATE_CUTOFF = 10;
	let board = $state<HTMLOListElement>();
	let myRowVisible = $state(true);
	const myRow = $derived(me?.entry ? view.board.find(row => row.entry === me.entry) ?? null : null);
	const onBoard = $derived(myRow !== null);
	const totalRunDiff = $derived(me ? me.runsFor - me.runsAgainst : 0);
	const playedToday = $derived(me?.runs.some(run => run.date === today) ?? false);
	const nextOpenSlot = $derived.by(() => {
		if (playedToday || view.final) return -1;
		const used = counted.length + checking.length;
		return used < MONTH_BEST ? used + 1 : -1;
	});

	type SlotEntry =
		| { index: number; kind: 'filled'; run: MonthlyRun }
		| { index: number; kind: 'checking'; run: MonthlyRun }
		| { index: number; kind: 'empty' };

	/** Always renders `MONTH_BEST` (10) tactile slots so the player sees their card fill up. */
	const cardSlots = $derived.by<SlotEntry[]>(() => {
		const slots: SlotEntry[] = [];
		for (const run of counted) {
			if (slots.length < MONTH_BEST) slots.push({ index: slots.length + 1, kind: 'filled', run });
		}
		for (const run of checking) {
			if (slots.length < MONTH_BEST) slots.push({ index: slots.length + 1, kind: 'checking', run });
		}
		while (slots.length < MONTH_BEST) {
			slots.push({ index: slots.length + 1, kind: 'empty' });
		}
		return slots;
	});

	/** First row below the top-10 share plate cutoff, when rows sit on both sides of the line. */
	const cutoffIndex = $derived.by(() => {
		const index = view.board.findIndex(row => row.place > SHARE_PLATE_CUTOFF);
		return index > 0 ? index : -1;
	});

	/** Scrolls this device's row to the middle of the screen. */
	function jumpToMe(): void {
		const row = board?.querySelector<HTMLElement>('li.mine');
		if (!row) return;
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		row.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
	}

	$effect(() => {
		if (!board || !myRow) {
			myRowVisible = true;
			return;
		}
		const row = board.querySelector<HTMLElement>('li.mine');
		if (!row || typeof IntersectionObserver === 'undefined') {
			myRowVisible = true;
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => { myRowVisible = entries[0]?.isIntersecting ?? true; },
			{ threshold: 0.1 }
		);
		observer.observe(row);
		return () => observer.disconnect();
	});

	const NOTES = { counted: `Outside best ${MONTH_BEST}`, checking: 'Being checked', unchecked: 'Not checked' } as const;
	const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));
</script>

<div class="bk-layout">
	<!-- LEFT COLUMN: GAMIFIED 10-DAY BALL KNOWER STAMP CARD -->
	<section class="stamp-card" aria-label="Your Ball Knower 10-day card">
		<div class="card-head">
			<div class="card-title-wrap">
				<span class="kicker">Your best {MONTH_BEST} total</span>
				<div class="card-wins">
					<span class="big" use:countUp={{ to: me?.wins ?? 0, duration: 850, delay: 60 }}>{(me?.wins ?? 0).toLocaleString('en-US')}</span>
					<span class="unit">W</span>
					{#if me && me.days > 0}
						<span class="rd" class:neg={totalRunDiff < 0}>{signed(totalRunDiff)} RD</span>
					{/if}
				</div>
			</div>
			<div class="card-status">
				{#if me?.ranked}
					<span class="status-pill ranked"><span class="dot"></span>Ranked #{me.place}</span>
				{:else if me && (counted.length > 0 || checking.length > 0)}
					<span class="status-pill"><span class="dot"></span>In progress</span>
				{:else}
					<span class="status-pill idle">Unstarted</span>
				{/if}
				{#if onBoard}
					<button type="button" class="jump-pill" onclick={jumpToMe}>Jump to me <span aria-hidden="true">↓</span></button>
				{/if}
			</div>
		</div>

		{#if lines}
			<p class="status-line"><strong>{lines.status}</strong>{#if lines.gap}{' · '}<span>{lines.gap}</span>{/if}</p>
		{:else}
			<p class="status-line"><strong>0 of {MONTH_BEST} days</strong> · <span>Play today’s daily to stamp Slot 01</span></p>
		{/if}

		{#if view.final && me?.ranked && me.place! <= MONTHLY_BOARD_SIZE}
			<p class="honour">You finished #{me.place}. <a href="/shop">Print it on your share images</a></p>
		{/if}

		<!-- 10-pip progress meter -->
		<div class="meter">
			<div class="meter-top">
				<span class="l">{counted.length} of {MONTH_BEST} stamped</span>
				{#if checking.length}
					<span class="r">{checking.length} being checked</span>
				{:else if counted.length < MONTH_BEST}
					<span class="r">{MONTH_BEST - counted.length} open {MONTH_BEST - counted.length === 1 ? 'slot' : 'slots'}</span>
				{:else}
					<span class="r">Card complete</span>
				{/if}
			</div>
			<div class="pips" role="img" aria-label={`${counted.length} of ${MONTH_BEST} slots filled${checking.length ? `, ${checking.length} being checked` : ''}`}>
				{#each cardSlots as slot (slot.index)}
					<span class="pip" class:on={slot.kind === 'filled'} class:chk={slot.kind === 'checking'}></span>
				{/each}
			</div>
		</div>

		<!-- 10 tactile stamp slots -->
		<ol class="slots" aria-label={`Your ${MONTH_BEST} Ball Knower slots`}>
			{#each cardSlots as slot, idx (slot.index)}
				{#if slot.kind === 'filled'}
					<li class="slot filled" style:--i={idx}>
						<div class="s-top">
							<span class="s-meta"><span class="s-num">{pad2(slot.index)}</span><span class="s-date">{dailyLabel(slot.run.date)}</span></span>
							<span class="s-stamp" aria-label="Verified"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7" /></svg></span>
						</div>
						<div class="s-bot">
							<span class="s-rec">{slot.run.wins}<span class="l">–{slot.run.losses}</span></span>
							<span class="s-diff" class:neg={slot.run.runDiff < 0}>{signed(slot.run.runDiff)}</span>
						</div>
					</li>
				{:else if slot.kind === 'checking'}
					<li class="slot checking" style:--i={idx}>
						<div class="s-top">
							<span class="s-meta"><span class="s-num">{pad2(slot.index)}</span><span class="s-date">{dailyLabel(slot.run.date)}</span></span>
							<span class="chk-badge"><i></i>Checking</span>
						</div>
						<div class="s-bot">
							<span class="s-rec">{slot.run.wins}<span class="l">–{slot.run.losses}</span></span>
							<span class="s-sub">Being checked</span>
						</div>
					</li>
				{:else if slot.index === nextOpenSlot}
					<li class="slot empty next">
						<div class="s-top">
							<span class="s-meta"><span class="s-num">{pad2(slot.index)}</span><span class="s-date">Today</span></span>
						</div>
						<div class="s-bot">
							<a class="s-play-now" href="/daily?play=1">Play today’s daily <span aria-hidden="true">→</span></a>
						</div>
					</li>
				{:else}
					<li class="slot empty">
						<div class="s-top">
							<span class="s-meta"><span class="s-num">{pad2(slot.index)}</span></span>
						</div>
						<div class="s-bot">
							<span class="s-rec">—</span>
						</div>
					</li>
				{/if}
			{/each}
		</ol>

		<!-- Runs outside your best 10 -->
		{#if dropped.length}
			<div class="dropped">
				<div class="dropped-head">
					<b>Outside your best {MONTH_BEST}</b>
					<span>{dropped.length} {dropped.length === 1 ? 'run' : 'runs'} not counted</span>
				</div>
				<ul class="dropped-chips" aria-label="Your other dailies">
					{#each dropped as run (run.date)}
						<li class="dchip">
							<span>{dailyLabel(run.date)}</span>
							<strong>{run.wins}–{run.losses}</strong>
							<span>{signed(run.runDiff)}</span>
							<span class="tag">{NOTES[run.state]}</span>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</section>

	<!-- RIGHT COLUMN: MONTHLY LEADERBOARD -->
	<div class="lb-col">
		{#if view.board.length}
			{#if view.preliminary}
				<p class="preliminary"><strong>Preliminary</strong> Nobody has {MONTH_BEST} checked dailies yet, so this ranks everyone by their wins so far.{#if view.final} No one ranked, so no honours this month.{/if}</p>
			{/if}
			<ol class="board" bind:this={board} aria-label={`${monthLabel(view.month)} Ball Knower board${view.preliminary ? ', preliminary' : ''}`}>
				{#each view.board as row, index (row.entry)}
					{#if index === cutoffIndex}
						<li class="cutoff" role="separator" aria-label="Top 10 share plate cutoff">
							<span><i></i>Top {SHARE_PLATE_CUTOFF} · Share plate cutoff<i></i></span>
						</li>
					{/if}
					<li class:mine={row.entry === me?.entry} aria-current={row.entry === me?.entry ? 'true' : undefined}>
						<span class="place" class:p1={row.place === 1} class:p2={row.place === 2} class:p3={row.place === 3}>#{row.place}</span>
						<span class="who">
							<span class="name-line">
								<TeamBadge team={row.team} {media} /><span class="name" class:anonymous={!row.name}>{row.name ?? 'Anonymous'}</span>{#if row.entry === me?.entry}<span class="you">You</span>{/if}
							</span>
						</span>
						<span class="score" aria-label={`${row.wins} wins, ${row.runsFor} runs scored, ${row.runsAgainst} allowed, ${row.days} ${view.preliminary ? `of ${MONTH_BEST} ` : ''}days played`}>
							<b class="sc-wins">{row.wins.toLocaleString('en-US')} <small>W</small></b>
							<small class="sc-runs">{row.runsFor.toLocaleString('en-US')} R · {row.runsAgainst.toLocaleString('en-US')} RA</small>
							<small class="sc-days">{view.preliminary ? `${row.days}/${MONTH_BEST}` : row.days} {row.days === 1 && !view.preliminary ? 'day' : 'days'}</small>
						</span>
					</li>
				{/each}
			</ol>
		{:else}
			<p class="muted">Nobody has a checked daily this month yet.</p>
		{/if}
		<p class="rules muted">Total wins over your best {MONTH_BEST} dailies of the month; ties go to most runs scored, then fewest allowed. You rank once you have {MONTH_BEST}. A daily counts once it is checked, which happens while its day is live.</p>
	</div>
</div>

{#if myRow && !myRowVisible}
	<div class="sticky-you" role="region" aria-label="Your standing">
		<div class="sy-info">
			<span class="sy-rank">Your standing · #{myRow.place}</span>
			<span class="sy-rec">{myRow.wins.toLocaleString('en-US')} W · {myRow.days} {myRow.days === 1 ? 'day' : 'days'}</span>
		</div>
		<button type="button" class="sy-jump" onclick={jumpToMe}>Jump to me</button>
	</div>
{/if}

<style>
	p { margin: 0; }
	.bk-layout { display: grid; gap: var(--space-5); align-items: start; }
	.lb-col { display: grid; gap: var(--space-3); min-width: 0; }

	/* COLLECTIBLE 10-DAY STAMP CARD */
	.stamp-card {
		position: relative;
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	.stamp-card::before {
		content: '';
		position: absolute;
		inset: 0 0 auto;
		height: 2px;
		background: linear-gradient(90deg, var(--accent) 0%, color-mix(in oklch, var(--accent) 20%, transparent) 72%, transparent 100%);
	}
	.card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
	.card-title-wrap { display: grid; gap: 2px; }
	.kicker { font-size: var(--text-xs); font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); }
	.card-wins { display: flex; align-items: baseline; gap: 8px; font-variant-numeric: tabular-nums; }
	.card-wins .big { font-size: clamp(2.5rem, 11vw, 3.25rem); font-weight: 800; line-height: 1; letter-spacing: -.04em; color: var(--text); }
	.card-wins .unit { font-size: var(--text-sm); font-weight: 650; color: var(--muted); }
	.card-wins .rd {
		padding: 2px 6px;
		border-radius: 4px;
		border: 1px solid color-mix(in oklch, var(--accent) 30%, transparent);
		background: color-mix(in oklch, var(--accent) 12%, transparent);
		color: var(--accent);
		font-size: var(--text-xs);
		font-weight: 700;
	}
	.card-wins .rd.neg {
		border-color: color-mix(in oklch, var(--error) 35%, transparent);
		background: color-mix(in oklch, var(--error) 12%, transparent);
		color: var(--error);
	}
	.card-status { display: grid; justify-items: end; gap: 6px; }
	.status-pill {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 4px 9px;
		border-radius: 99px;
		border: 1px solid color-mix(in oklch, var(--accent) 36%, transparent);
		background: color-mix(in oklch, var(--accent) 14%, transparent);
		color: var(--text);
		font-size: var(--text-xs);
		font-weight: 700;
		white-space: nowrap;
	}
	.status-pill.ranked { background: var(--accent); color: var(--background); border-color: var(--accent); }
	.status-pill.idle { background: var(--surface-raised); border-color: var(--border); color: var(--muted); }
	.status-pill .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 6px var(--accent); }
	.status-pill.ranked .dot { background: var(--background); box-shadow: none; }
	.jump-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 2rem;
		padding: 0 10px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface-raised);
		color: var(--accent);
		font-size: var(--text-xs);
		font-weight: 700;
	}
	.status-line { font-size: var(--text-sm); color: var(--muted); }
	.status-line strong { color: var(--text); font-weight: 750; }
	.honour { font-size: var(--text-sm); font-weight: 700; color: var(--accent); }

	/* 10-PIP PROGRESS METER */
	.meter { display: grid; gap: 7px; }
	.meter-top { display: flex; justify-content: space-between; align-items: center; font-size: var(--text-xs); }
	.meter-top .l { color: var(--text); font-weight: 650; }
	.meter-top .r { color: var(--muted); }
	.pips { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; }
	.pip {
		height: 7px;
		border-radius: 2px;
		background: var(--background);
		box-shadow: inset 0 0 0 1px var(--border);
		transition: background 280ms, box-shadow 280ms;
	}
	.pip.on {
		background: var(--accent);
		box-shadow: 0 0 8px color-mix(in oklch, var(--accent) 45%, transparent);
	}
	.pip.chk {
		background: repeating-linear-gradient(-45deg, color-mix(in oklch, var(--accent) 65%, transparent) 0 3px, color-mix(in oklch, var(--accent) 18%, transparent) 3px 6px);
		box-shadow: 0 0 0 1px color-mix(in oklch, var(--accent) 50%, transparent);
	}

	/* 10 TACTILE STAMP SLOTS */
	.slots {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	.slot {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 8px;
		min-height: 4.5rem;
		padding: 10px 12px;
		border-radius: 10px;
		font-variant-numeric: tabular-nums;
	}
	.slot.filled {
		background: linear-gradient(155deg, color-mix(in oklch, var(--accent) 14%, var(--surface-raised)) 0%, var(--surface-raised) 64%);
		border: 1px solid color-mix(in oklch, var(--accent) 45%, var(--border));
		box-shadow: inset 0 1px 0 oklch(100% 0 0 / .08);
		animation: stamp-in 360ms cubic-bezier(.2, .8, .2, 1) calc(var(--i, 0) * 40ms) both;
	}
	.slot.checking {
		background: linear-gradient(155deg, color-mix(in oklch, var(--accent) 8%, var(--surface-raised)) 0%, var(--surface-raised) 70%);
		border: 1px dashed color-mix(in oklch, var(--accent) 60%, var(--border));
		animation: pulse-slot 2.2s ease-in-out infinite;
	}
	.slot.empty {
		background: color-mix(in oklch, var(--background) 85%, black);
		border: 1px dashed var(--border);
		box-shadow: inset 0 2px 6px oklch(5% .01 255 / .5);
	}
	.slot.empty.next {
		border-color: color-mix(in oklch, var(--accent) 48%, var(--border));
		background: color-mix(in oklch, var(--accent) 5%, var(--background));
	}
	.slot.empty.next .s-num, .slot.empty.next .s-date { color: var(--accent); font-weight: 700; }
	.s-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
	.s-meta { display: flex; align-items: center; gap: 6px; min-width: 0; }
	.s-num { font-size: 10px; font-weight: 800; letter-spacing: .04em; color: var(--muted); }
	.slot.filled .s-num { color: var(--accent); }
	.s-date { font-size: var(--text-xs); font-weight: 700; color: var(--text); white-space: nowrap; }
	.slot.empty .s-date { color: var(--muted); font-weight: 500; }
	.s-stamp {
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: var(--accent);
		color: var(--background);
		box-shadow: 0 0 8px color-mix(in oklch, var(--accent) 45%, transparent);
		flex: none;
	}
	.s-stamp svg { width: 10px; height: 10px; stroke-width: 2.8; }
	.chk-badge {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 6px;
		border-radius: 4px;
		background: color-mix(in oklch, var(--accent) 16%, transparent);
		color: var(--text);
		font-size: 10px;
		font-weight: 700;
	}
	.chk-badge i { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); animation: blink-dot 1.2s ease-in-out infinite; }
	.s-bot { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
	.s-rec { font-size: var(--text-lg); font-weight: 800; line-height: 1.1; color: var(--text); }
	.s-rec .l { color: var(--muted); font-weight: 500; }
	.slot.empty .s-rec { font-size: var(--text-base); color: var(--muted); font-weight: 500; }
	.s-diff { font-size: var(--text-xs); font-weight: 700; color: var(--success); }
	.s-diff.neg { color: var(--error); }
	.s-sub { font-size: 11px; color: var(--muted); font-style: italic; }
	.s-play-now { font-size: var(--text-xs); font-weight: 750; color: var(--accent); text-decoration: none; }
	.s-play-now:hover { text-decoration: underline; }

	/* DROPPED / OUTSIDE TOP 10 */
	.dropped { display: grid; gap: 8px; padding-top: var(--space-3); border-top: 1px solid var(--border); }
	.dropped-head { display: flex; justify-content: space-between; align-items: center; font-size: var(--text-xs); color: var(--muted); }
	.dropped-head b { font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
	.dropped-chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
	.dchip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 8px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--background);
		font-size: var(--text-xs);
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.dchip strong { color: var(--text); font-weight: 700; }
	.dchip .tag { padding: 1px 5px; border-radius: 3px; background: var(--surface-raised); font-size: 10px; }

	/* LEADERBOARD ROWS */
	.board { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
	.board li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
		min-height: 3.5rem;
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		scroll-margin-block: 5rem;
	}
	.board li.mine {
		background: color-mix(in oklch, var(--accent) 8%, var(--surface));
		border-color: color-mix(in oklch, var(--accent) 42%, var(--border));
	}
	.board li.cutoff {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 0;
		padding: var(--space-1) 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--accent);
		font-size: var(--text-xs);
		font-weight: 750;
		letter-spacing: .06em;
		text-transform: uppercase;
	}
	.board li.cutoff::before,
	.board li.cutoff::after {
		content: '';
		flex: 1 1 auto;
		height: 0;
		border-top: 1px dashed color-mix(in oklch, var(--accent) 55%, var(--border));
	}
	.board li.cutoff span { flex: none; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
	.board li.cutoff i { width: 5px; height: 5px; background: var(--accent); transform: rotate(45deg); display: inline-block; }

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

	.who { display: grid; min-width: 0; }
	.name-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
	.name { font-weight: 700; overflow-wrap: break-word; min-width: 0; }
	.name.anonymous { color: var(--muted); font-weight: 500; }
	.you { padding: 2px 6px; border-radius: 4px; background: var(--accent); color: var(--background); font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; line-height: 1.2; }
	.score { display: grid; justify-items: end; gap: 2px; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.score b { font-weight: 800; }
	.score small { color: var(--muted); font-weight: 600; font-size: var(--text-xs); }
	.rules { padding: 12px 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); font-size: var(--text-xs); line-height: 1.5; }
	.preliminary { padding: 10px 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); font-size: var(--text-xs); line-height: 1.45; color: var(--muted); }
	.preliminary strong { margin-right: var(--space-2); padding: .15rem .45rem; border-radius: var(--radius); background: color-mix(in oklch, var(--accent) 16%, transparent); color: var(--accent); font-size: var(--text-xs); font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }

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

	@keyframes stamp-in { from { opacity: 0; transform: scale(.94) translateY(6px); } to { opacity: 1; transform: none; } }
	@keyframes pulse-slot { 0%, 100% { border-color: color-mix(in oklch, var(--accent) 35%, var(--border)); } 50% { border-color: var(--accent); } }
	@keyframes blink-dot { 0%, 100% { opacity: 1; } 50% { opacity: .25; } }
	:global([data-motion='off']) .slot.filled,
	:global([data-motion='off']) .slot.checking,
	:global([data-motion='off']) .chk-badge i { animation: none; }
	@media (prefers-reduced-motion: reduce) {
		.slot.filled, .slot.checking, .chk-badge i { animation: none; }
	}
	@media (min-width: 56rem) {
		.bk-layout { grid-template-columns: 27rem minmax(0, 1fr); gap: var(--space-6); }
		.stamp-card { position: sticky; top: var(--space-4); }
		.board li { min-height: 3rem; padding: 10px 14px; }
		.score {
			display: flex;
			align-items: baseline;
			gap: var(--space-4);
		}
		.sc-wins { min-width: 4.75rem; text-align: right; }
		.sc-runs { min-width: 9.5rem; text-align: right; }
		.sc-days { min-width: 4.5rem; text-align: right; }
		.sticky-you { display: none; }
	}
	@media (min-width: 40.0625rem) {
		.sticky-you { bottom: var(--space-4); }
	}
</style>
