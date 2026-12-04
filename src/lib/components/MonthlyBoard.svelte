<script lang="ts">
	import { dailyLabel } from '../game/daily.ts';
	import { MONTH_BEST, MONTHLY_BOARD_SIZE, monthLabel, perDay, standingLines, type MonthlyView } from '../game/monthly.ts';

	/**
	 * A month's Ball Knower board: this device's month (place or days still needed, gap to the device ahead, and its
	 * best dailies), then the ranked devices in wins a day over their best `MONTH_BEST` dailies. Until anyone has
	 * that many, a preliminary board lists every device by its pace over its best days so far.
	 */
	let { view, today }: { view: MonthlyView; today: string } = $props();
	const me = $derived(view.me);
	const lines = $derived(me ? standingLines(me, view.month, today) : null);
	const counted = $derived(me?.runs.filter(run => run.best) ?? []);
	const other = $derived(me?.runs.filter(run => !run.best) ?? []);
	const signed = (value: number) => value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '±0';
	const NOTES = { counted: `Outside your best ${MONTH_BEST}`, checking: 'Being checked', unchecked: 'Not checked in time' } as const;
</script>

{#if me && lines}
	<section class="mine" aria-label="Your month">
		<p class="status"><strong>{lines.status}</strong></p>
		{#if lines.gap}<p class="gap">{lines.gap}</p>{/if}
		{#if view.final && me.ranked && me.place! <= MONTHLY_BOARD_SIZE}
			<p class="honour">You finished #{me.place}. <a href="/shop">Print it on your share images</a></p>
		{/if}
		{#if counted.length}
			<h2>Your best {counted.length === 1 ? 'daily' : `${counted.length} dailies`}</h2>
			<ol class="runs">
				{#each counted as run (run.date)}
					<li><span>{dailyLabel(run.date)}</span><b>{run.wins}–{run.losses}</b><small>{signed(run.runDiff)}</small></li>
				{/each}
			</ol>
		{/if}
		{#if other.length}
			<ul class="runs other" aria-label="Your other dailies">
				{#each other as run (run.date)}
					<li><span>{dailyLabel(run.date)}</span><b>{run.wins}–{run.losses}</b><small>{NOTES[run.state]}</small></li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

{#if view.board.length}
	{#if view.preliminary}
		<p class="preliminary"><strong>Preliminary</strong> Nobody has {MONTH_BEST} checked dailies yet, so this ranks everyone by their pace so far.{#if view.final} No one ranked, so no honours this month.{/if}</p>
	{/if}
	<ol class="board" aria-label={`${monthLabel(view.month)} Ball Knower board${view.preliminary ? ', preliminary' : ''}`}>
		{#each view.board as row (row.entry)}
			{@const bestDays = Math.min(row.days, MONTH_BEST)}
			<li class:mine={row.entry === me?.entry}>
				<span class="place">{row.place}</span>
				<span class="who"><span class="name" class:anonymous={!row.name}>{row.name ?? 'Anonymous'}</span>{#if row.entry === me?.entry}<span class="you">You</span>{/if}</span>
				<span class="score" aria-label={`${perDay(row.wins, bestDays)} wins a day, run difference ${signed(row.runDiff)}, ${row.days} ${view.preliminary ? `of ${MONTH_BEST} ` : ''}days played`}>
					<b>{perDay(row.wins, bestDays)} <small>W/day</small></b><small>{signed(row.runDiff)} · {view.preliminary ? `${row.days} of ${MONTH_BEST}` : row.days} {row.days === 1 && !view.preliminary ? 'day' : 'days'}</small>
				</span>
			</li>
		{/each}
	</ol>
{:else}
	<p class="muted">Nobody has a checked daily this month yet.</p>
{/if}
<p class="rules muted">Your best {MONTH_BEST} dailies of the month, in wins a day; ties go to run differential. You rank once you have {MONTH_BEST}. A daily counts once it is checked, which happens while its day is live.</p>

<style>
	p { margin: 0; }
	.mine { display: grid; gap: var(--space-2); padding: var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-lg); background: color-mix(in oklch, var(--accent) 6%, transparent); }
	.status strong { font-weight: 800; }
	.gap { color: var(--muted); font-size: var(--text-sm); }
	.honour { font-weight: 700; }
	h2 { margin: var(--space-2) 0 0; font-size: var(--text-sm); text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
	.runs { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(5rem, 1fr)); gap: var(--space-1); font-size: var(--text-sm); }
	.runs li { display: grid; gap: 1px; padding: var(--space-1) var(--space-2); border: 1px solid var(--border); border-radius: var(--radius-md, .5rem); font-variant-numeric: tabular-nums; }
	.runs span, .runs small { color: var(--muted); font-size: var(--text-xs); }
	.runs b { font-weight: 800; }
	.other li { opacity: .7; border-style: dashed; }
	.board { list-style: none; margin: 0; padding: 0; display: grid; border-top: 1px solid var(--border); }
	.board li { display: grid; grid-template-columns: 2rem minmax(0, 1fr) auto; gap: var(--space-3); align-items: center; min-height: 2.75rem; padding: var(--space-2); border-bottom: 1px solid var(--border); }
	.board li.mine { background: color-mix(in oklch, var(--accent) 10%, transparent); }
	.place { font-weight: 800; font-variant-numeric: tabular-nums; color: var(--muted); }
	.who { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-2); min-width: 0; }
	.name { font-weight: 700; overflow-wrap: anywhere; }
	.name.anonymous { color: var(--muted); font-weight: 500; }
	.you { font-size: var(--text-xs); font-weight: 750; color: var(--accent); text-transform: uppercase; letter-spacing: .06em; }
	.score { display: grid; justify-items: end; gap: 2px; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.score b { font-weight: 800; }
	.score small { color: var(--muted); font-weight: 600; font-size: var(--text-xs); }
	.rules { font-size: var(--text-sm); }
	.preliminary { font-size: var(--text-sm); color: var(--muted); }
	.preliminary strong { margin-right: var(--space-2); padding: .1rem .45rem; border-radius: var(--radius); background: color-mix(in oklch, var(--accent) 16%, transparent); color: var(--accent); font-size: var(--text-xs); font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }
</style>
