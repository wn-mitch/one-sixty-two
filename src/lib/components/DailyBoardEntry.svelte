<script lang="ts">
	import { MONTH_BEST, monthLabel, monthOf } from '../game/monthly.ts';
	import { BOARD_SIZE, type DailyStandingsView, type NameRefusal } from '../game/standings.ts';
	import { placeLabel } from '../game/win-distribution.ts';
	import WinChart from './WinChart.svelte';

	/**
	 * Ballpark ticket-stub standing card for a daily run: Today's Field (rank, percentile, inline
	 * spark curve) above a perforated rule, and the Month's Ball Knower stamp card + provisional or
	 * official rank below.
	 */
	let { standings, onName }: { standings: DailyStandingsView; onName: (name: string) => Promise<void> } = $props();
	let draft = $state('');
	let busy = $state(false);
	let error = $state('');

	const count = (value: number) => value.toLocaleString('en-US');
	const place = $derived(standings.entry ? standings.board.findIndex(row => row.entry === standings.entry) + 1 : 0);
	const waiting = $derived(!place && !standings.final && standings.standing.rank <= BOARD_SIZE);
	const percentile = $derived(standings.standing.total > 1 ? placeLabel(standings.standing) : 'First run');
	const month = $derived(monthOf(standings.date));

	const monthCard = $derived.by(() => {
		const m = standings.month;
		if (!m) return null;
		const counted = m.runs.filter(r => r.best);
		const checking = m.runs.filter(r => !r.best && r.state === 'checking');
		const todayRun = m.runs.find(r => r.date === standings.date) ?? null;
		let todayRank: number | null = null;
		let todayPending = false;
		if (todayRun) {
			todayPending = todayRun.state === 'checking';
			const pool = todayRun.best ? counted : [...counted, todayRun];
			const sorted = [...pool].sort((a, b) => b.wins - a.wins || b.runDiff - a.runDiff);
			const idx = sorted.findIndex(r => r.date === standings.date);
			if (idx >= 0) todayRank = idx + 1;
		}
		const filled = Math.min(counted.length, MONTH_BEST);
		const remaining = Math.max(0, MONTH_BEST - filled);
		const todaySlotIndex = todayRun?.best && todayRank !== null && todayRank <= MONTH_BEST ? todayRank - 1 : -1;
		const pips: ('on' | 'today' | 'chk' | 'empty')[] = [];
		for (let i = 0; i < MONTH_BEST; i++) {
			if (i === todaySlotIndex) pips.push('today');
			else if (i < filled) pips.push('on');
			else if (i < filled + checking.length) pips.push('chk');
			else pips.push('empty');
		}

		// Provisional, pace-projected, or official standing badge + compact gap readout.
		let rankBadge: { label: string; kind: 'official' | 'provisional' | 'pace' } | null = null;
		let detail = '';
		if (m.ranked && m.place !== null) {
			rankBadge = { label: `#${m.place}`, kind: 'official' };
			if (!m.ahead) detail = `${count(m.wins)} W · Leading`;
			else {
				const diff = m.ahead.wins - m.wins;
				detail = diff === 0 ? `${count(m.wins)} W · Tied #${m.ahead.place}` : `${count(m.wins)} W · ${diff} W off #${m.ahead.place}`;
			}
		} else if (m.place !== null) {
			rankBadge = m.preliminary
				? { label: `Prov #${m.place}`, kind: 'provisional' }
				: { label: `Pace #${m.place}`, kind: 'pace' };
			if (m.preliminary) {
				if (!m.ahead) detail = `${filled}/${MONTH_BEST} · Leading · ${remaining} to rank`;
				else {
					const diff = m.ahead.wins - m.wins;
					detail = `${filled}/${MONTH_BEST} · ${diff === 0 ? `Tied #${m.ahead.place}` : `${diff} W off #${m.ahead.place}`} · ${remaining} left`;
				}
			} else {
				detail = `${filled}/${MONTH_BEST} · ${remaining} more to rank`;
			}
		} else {
			detail = `${filled}/${MONTH_BEST} · ${remaining} more to rank`;
		}

		return { pips, filled, remaining, checkingCount: checking.length, todayRank, todayPending, rankBadge, detail };
	});

	const REFUSALS: Record<NameRefusal, string> = {
		length: 'Names are 3 to 20 characters.',
		characters: 'Use letters, numbers, spaces and . \' _ - only.',
		link: 'Names cannot look like a link or an email address.',
		blocked: 'It matches a filtered word or the game’s or studio’s name.'
	};

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (busy || !draft.trim()) return;
		busy = true;
		error = '';
		try { await onName(draft); }
		catch { error = 'The name could not be sent. Please retry.'; }
		finally { busy = false; }
	}
</script>

<section class="ticket" aria-label="Today’s daily board">
	<a class="stub stub-top" href={`/daily/${standings.date}`}>
		<div class="rank-col">
			<span class="kicker">{standings.final ? 'Final field' : 'Today’s field'}</span>
			<div class="rank-line">
				{#if place}
					<span class="rank">#{place}</span>
					<span class="badge">{percentile}</span>
				{:else if waiting}
					<span class="rank">~#{standings.standing.rank}</span>
					<span class="badge badge-wait">Verifying</span>
				{:else if standings.standing.total > 1}
					<span class="rank rank-pct">{percentile}</span>
				{:else}
					<span class="rank">#1</span>
					<span class="badge">First run</span>
				{/if}
			</div>
			<span class="meta">
				{count(standings.standing.total)} {standings.standing.total === 1 ? 'run' : 'runs'}{#if standings.name} · {standings.name}{/if}
			</span>
		</div>
		<div class="spark-col">
			{#if standings.total > 1}
				<div class="spark-box" aria-hidden="true">
					<WinChart distribution={standings.distribution} wins={standings.wins} subject="Daily runs" spark />
					<span class="wins-tag">{standings.wins} W</span>
				</div>
			{/if}
			<span class="cta">Leaderboard <span aria-hidden="true">›</span></span>
		</div>
	</a>

	{#if monthCard}
		<div class="perf" aria-hidden="true"></div>

		<a class="stub stub-bottom" href={`/daily/${standings.date}?board=month`}>
			<div class="month-head">
				<span class="kicker kicker-accent">{monthLabel(month, true)} Ball Knower</span>
				{#if monthCard.todayRank !== null}
					{#if monthCard.todayRank <= MONTH_BEST}
						<span class="today-tag">★ #{monthCard.todayRank} of best {MONTH_BEST}{#if monthCard.todayPending} · checking{/if}</span>
					{:else}
						<span class="today-tag outside">Outside best {MONTH_BEST}</span>
					{/if}
				{/if}
			</div>

			<div class="stamps" role="img" aria-label={`${monthCard.filled} of ${MONTH_BEST} Ball Knower slots filled${monthCard.checkingCount ? `, ${monthCard.checkingCount} being checked` : ''}`}>
				{#each monthCard.pips as state, i (i)}
					<span class="stamp" class:on={state === 'on'} class:today={state === 'today'} class:chk={state === 'chk'}>
						{#if state === 'today'}
							<span class="stamp-val">#{monthCard.todayRank}</span>
						{:else if state === 'on'}
							<span class="stamp-check" aria-hidden="true">✓</span>
						{:else if state === 'chk'}
							<span class="stamp-chk" aria-hidden="true">·</span>
						{:else}
							<span class="stamp-idx">{i + 1}</span>
						{/if}
					</span>
				{/each}
			</div>

			<div class="month-foot">
				{#if monthCard.rankBadge}
					<span class="prov-pill" class:official={monthCard.rankBadge.kind === 'official'} class:provisional={monthCard.rankBadge.kind !== 'official'}>
						{monthCard.rankBadge.label}
					</span>
				{/if}
				<span class="month-detail">{monthCard.detail}</span>
				<span class="cta">Card <span aria-hidden="true">›</span></span>
			</div>
		</a>
	{/if}

	{#if !standings.name && !standings.final}
		<form class="name-claim" onsubmit={submit}>
			<div class="name-row">
				<input
					id="board-name"
					aria-label="Board name (optional)"
					maxlength="20"
					autocomplete="nickname"
					spellcheck="false"
					placeholder="Add board name (optional)…"
					bind:value={draft}
					disabled={busy}
					aria-invalid={standings.nameRefusal ? 'true' : undefined}
					aria-describedby={standings.nameRefusal || error ? 'board-name-note' : undefined}
				/>
				<button type="submit" disabled={busy || !draft.trim()}>{busy ? 'Sending…' : 'Add name'}</button>
			</div>
			{#if error}
				<p id="board-name-note" class="field-error" role="alert">{error}</p>
			{:else if standings.nameRefusal}
				<p id="board-name-note" class="field-error" role="alert">That name was not accepted: {REFUSALS[standings.nameRefusal]} Your run is listed as Anonymous until another is. <a href="/conduct">Name rules</a></p>
			{/if}
		</form>
	{/if}
</section>

<style>
	.ticket {
		display: grid;
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		overflow: hidden;
	}
	.stub {
		display: grid;
		padding: 12px 14px;
		color: var(--text);
		text-decoration: none;
		transition: background 120ms;
	}
	.stub:hover { background: color-mix(in oklch, var(--text) 4%, var(--surface)); }
	.stub:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }

	.stub-top { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; }
	.rank-col { display: grid; gap: 4px; min-width: 0; }
	.kicker {
		color: var(--muted);
		font-size: 10px;
		font-weight: 800;
		letter-spacing: .08em;
		text-transform: uppercase;
	}
	.kicker-accent { color: var(--accent); }
	.rank-line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.rank {
		font-size: 1.85rem;
		font-weight: 850;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		letter-spacing: -.03em;
	}
	.rank-pct { font-size: 1.4rem; }
	.badge {
		padding: 3px 8px;
		border-radius: 999px;
		background: var(--accent);
		color: var(--background);
		font-size: 11px;
		font-weight: 800;
		line-height: 1.15;
		text-transform: uppercase;
		letter-spacing: .04em;
		white-space: nowrap;
	}
	.badge-wait {
		background: color-mix(in oklch, var(--accent) 18%, var(--background));
		border: 1px solid color-mix(in oklch, var(--accent) 45%, transparent);
		color: var(--accent);
	}
	.meta {
		color: var(--muted);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.spark-col { display: grid; justify-items: end; gap: 6px; }
	.spark-box {
		display: flex;
		align-items: flex-end;
		gap: 8px;
		padding: 6px 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--background);
	}
	.spark-box :global(.spark) { width: 4.5rem; height: 1.75rem; gap: 2px; }
	.wins-tag {
		color: var(--accent);
		font-size: 11px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		white-space: nowrap;
	}
	.cta {
		color: var(--muted);
		font-size: 11px;
		font-weight: 750;
		white-space: nowrap;
	}

	.perf {
		position: relative;
		height: 1px;
		border-top: 1px dashed color-mix(in oklch, var(--muted) 40%, transparent);
		margin: 0 10px;
	}
	.perf::before, .perf::after {
		content: '';
		position: absolute;
		top: -7px;
		width: 12px;
		height: 12px;
		border-radius: 999px;
		background: var(--background);
		border: 1px solid var(--border);
	}
	.perf::before { left: -17px; }
	.perf::after { right: -17px; }

	.stub-bottom { gap: 9px; }
	.month-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; }
	.today-tag { color: var(--accent); font-size: 11px; font-weight: 800; font-variant-numeric: tabular-nums; }
	.today-tag.outside { color: var(--muted); font-weight: 650; }

	.stamps { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; }
	.stamp {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		border-radius: 6px;
		border: 1px dashed var(--border);
		background: var(--background);
		font-size: 10px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
	.stamp-idx { color: color-mix(in oklch, var(--muted) 55%, transparent); }
	.stamp.on {
		border-style: solid;
		border-color: color-mix(in oklch, var(--accent) 40%, transparent);
		background: color-mix(in oklch, var(--accent) 16%, var(--background));
		color: var(--accent);
	}
	.stamp.today {
		border-style: solid;
		border-color: var(--accent);
		background: var(--accent);
		color: var(--background);
		box-shadow: 0 0 10px color-mix(in oklch, var(--accent) 55%, transparent);
	}
	.stamp.chk {
		border-style: solid;
		border-color: color-mix(in oklch, var(--accent) 50%, transparent);
		background: repeating-linear-gradient(-45deg, color-mix(in oklch, var(--accent) 28%, var(--background)) 0 3px, var(--background) 3px 6px);
		color: var(--accent);
	}

	.month-foot {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}
	.prov-pill {
		flex: none;
		padding: 2px 7px;
		border-radius: 999px;
		font-size: 10px;
		font-weight: 800;
		letter-spacing: .04em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.prov-pill.provisional {
		border: 1px dashed color-mix(in oklch, var(--accent) 65%, transparent);
		background: color-mix(in oklch, var(--accent) 12%, var(--background));
		color: var(--accent);
	}
	.prov-pill.official {
		background: var(--accent);
		color: var(--background);
	}
	.month-detail {
		flex: 1 1 auto;
		min-width: 0;
		color: var(--muted);
		font-size: 11.5px;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.name-claim {
		display: grid;
		gap: 6px;
		padding: 8px 10px;
		border-top: 1px solid var(--border);
		background: color-mix(in oklch, var(--background) 55%, var(--surface));
	}
	.name-row { display: flex; gap: 6px; min-width: 0; }
	.name-row input {
		flex: 1 1 auto;
		min-width: 0;
		height: 36px;
		padding: 0 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--background);
		color: var(--text);
		font-size: var(--text-xs);
	}
	.name-row button {
		flex: none;
		height: 36px;
		padding: 0 12px;
		border: 0;
		border-radius: 8px;
		background: var(--accent);
		color: var(--background);
		font-size: var(--text-xs);
		font-weight: 750;
		cursor: pointer;
	}
	.name-row button:disabled { opacity: .45; cursor: default; }
	.field-error { margin: 0; color: var(--error); font-size: var(--text-xs); }
	.field-error a { color: inherit; }
</style>
