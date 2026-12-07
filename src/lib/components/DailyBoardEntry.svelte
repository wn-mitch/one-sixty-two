<script lang="ts">
	import { dailyDate } from '../game/daily.ts';
	import { monthLabel, monthOf, standingLines } from '../game/monthly.ts';
	import { BOARD_SIZE, type DailyStandingsView, type NameRefusal } from '../game/standings.ts';

	/**
	 * This device's run on the day's named board: its place once verified, a note while a top run waits for its
	 * check, the optional board name, and the link to the board. A name can be added while the day is live and
	 * the run has none accepted yet.
	 */
	let { standings, onName }: { standings: DailyStandingsView; onName: (name: string) => Promise<void> } = $props();
	let draft = $state('');
	let busy = $state(false);
	let error = $state('');
	const place = $derived(standings.entry ? standings.board.findIndex(row => row.entry === standings.entry) + 1 : 0);
	const waiting = $derived(!place && !standings.final && standings.standing.rank <= BOARD_SIZE);
	const month = $derived(monthOf(standings.date));
	const monthly = $derived(standings.month ? standingLines(standings.month, month, dailyDate()) : null);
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

<section class="board-entry" aria-label="Today’s daily board">
	<!-- The board link shares the placement line on wide screens and becomes a full-width thumb row on phones. -->
	<p class="placement">
		{#if place}<span><strong>#{place} on the {standings.final ? '' : 'day’s '}leaderboard</strong>{#if standings.name}{' '}as {standings.name}{/if}</span>
		{:else if waiting}<span>In today’s top {BOARD_SIZE} — verifying your run for the leaderboard.</span>{/if}
		<a class="board-link primary-row" href={`/daily/${standings.date}`}><span>See the {standings.final ? '' : 'day’s '}leaderboard</span><span class="chev" aria-hidden="true">›</span></a>
	</p>
	{#if monthly}
		<div class="monthly">
			<p><span class="kicker">{monthLabel(month, true)} Ball Knower</span> <strong>{monthly.status}</strong></p>
			{#if monthly.gap}<p class="muted">{monthly.gap}</p>{/if}
			<a class="board-link primary-row" href={`/daily/${standings.date}?board=month`}><span>See your month</span><span class="chev" aria-hidden="true">›</span></a>
		</div>
	{/if}
	{#if standings.name}
		{#if !place}<p class="muted">Board name: {standings.name}</p>{/if}
	{:else if !standings.final}
		<form class="name-form" onsubmit={submit}>
			<label for="board-name">Board name <span class="muted">(optional)</span></label>
			<div class="name-row">
				<input id="board-name" maxlength="20" autocomplete="nickname" spellcheck="false" placeholder="Anonymous" bind:value={draft} disabled={busy}
					aria-invalid={standings.nameRefusal ? 'true' : undefined} aria-describedby={standings.nameRefusal || error ? 'board-name-note' : undefined} />
				<button class="secondary" type="submit" disabled={busy || !draft.trim()}>{busy ? 'Sending…' : 'Add name'}</button>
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
	.board-entry { display: grid; gap: var(--space-2); min-width: 0; font-size: var(--text-sm); }
	p { margin: 0; }
	strong { font-weight: 750; }
	.name-form { display: grid; gap: var(--space-1); min-width: 0; }
	.name-row { display: flex; gap: var(--space-2); min-width: 0; }
	.name-row input { flex: 1 1 auto; min-width: 0; }
	.name-row button { flex: none; }
	.field-error { color: var(--error); }
	.placement { display: flex; flex-wrap: wrap; align-items: center; column-gap: var(--space-4); }
	.monthly { display: grid; gap: var(--space-1); padding-top: var(--space-2); border-top: 1px solid var(--border); }
	.monthly .board-link { justify-self: start; }
	.kicker { display: block; color: var(--accent); font-size: var(--text-xs); font-weight: 750; text-transform: uppercase; letter-spacing: .06em; }
	.board-link { display: inline-flex; min-height: 2.75rem; align-items: center; gap: var(--space-2); color: var(--text); font-weight: 650; }
	.chev { display: none; color: var(--muted); font-size: var(--text-lg); line-height: 1; }
	@media (max-width: 40rem) {
		.placement { display: grid; gap: var(--space-2); }
		.board-link.primary-row {
			display: flex;
			justify-content: space-between;
			width: 100%;
			padding-top: var(--space-2);
			border-top: 1px solid var(--border);
			text-decoration: none;
		}
		.monthly .board-link.primary-row { justify-self: stretch; }
		.chev { display: inline; }
	}
</style>
